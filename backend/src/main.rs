use backend::{embedded::EmbeddedBroker, runtime::BrokerConfig};
use tokio::io::{AsyncBufReadExt, BufReader};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "info,backend=debug,tower_http=debug".into()),
        )
        .init();

    let broker = EmbeddedBroker::start_with(BrokerConfig::from_env()?).await?;
    // One bounded structured startup line lets the launcher discover the exact
    // owned endpoint. No port scans or untrusted existing services are adopted.
    println!(
        "SYNCVOICE_BROKER_READY {}",
        serde_json::to_string(broker.endpoint())?
    );
    if std::env::var_os("SYNCVOICE_MANAGED_STDIN").is_some() {
        let mut input = BufReader::new(tokio::io::stdin()).lines();
        tokio::select! { result = shutdown_signal() => { result?; }, _ = input.next_line() => {} }
    } else {
        shutdown_signal().await?;
    }
    broker.shutdown().await;
    Ok(())
}

async fn shutdown_signal() -> std::io::Result<()> {
    #[cfg(unix)]
    {
        let mut terminate =
            tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())?;
        tokio::select! { result = tokio::signal::ctrl_c() => result, _ = terminate.recv() => Ok(()) }
    }
    #[cfg(not(unix))]
    tokio::signal::ctrl_c().await
}
