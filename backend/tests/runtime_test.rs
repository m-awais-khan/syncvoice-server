use backend::{embedded::EmbeddedBroker, runtime::BrokerConfig};

#[tokio::test]
async fn public_status_page_and_bundled_assets_do_not_cache_a_health_result() {
    let broker = EmbeddedBroker::start_with(BrokerConfig::default())
        .await
        .unwrap();
    let client = reqwest::Client::new();
    for (path, content_type) in [
        ("/", "text/html"),
        ("/status/check.js", "text/javascript"),
        ("/status/logo.png", "image/png"),
        ("/status/onest.woff2", "font/woff2"),
    ] {
        let response = client
            .get(format!("{}{path}", broker.endpoint().http_url))
            .send()
            .await
            .unwrap();
        assert_eq!(response.status(), 200);
        assert!(response.headers()["content-type"]
            .to_str()
            .unwrap()
            .starts_with(content_type));
        if path == "/" || path.ends_with(".js") {
            assert_eq!(response.headers()["cache-control"], "no-store");
            assert_eq!(response.headers()["x-content-type-options"], "nosniff");
        }
        assert!(!response.bytes().await.unwrap().is_empty());
    }
    broker.shutdown().await;
}

#[tokio::test]
async fn occupied_preference_falls_back_and_identity_is_owned_and_not_cached() {
    let unrelated = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let occupied = unrelated.local_addr().unwrap();
    let broker = EmbeddedBroker::start_with(BrokerConfig {
        port: occupied.port(),
        ..Default::default()
    })
    .await
    .unwrap();
    assert_ne!(broker.address(), occupied);
    assert!(broker.endpoint().port_fallback);
    let response = reqwest::get(format!("{}/api/runtime", broker.endpoint().http_url))
        .await
        .unwrap();
    assert_eq!(response.headers()["cache-control"], "no-store");
    let identity: serde_json::Value =
        serde_json::from_str(&response.text().await.unwrap()).unwrap();
    assert_eq!(identity["service"], "syncvoice-broker");
    assert_eq!(identity["protocolVersion"], 1);
    assert_eq!(identity["instanceId"], broker.endpoint().instance_id);
    broker.shutdown().await;
    assert_eq!(unrelated.local_addr().unwrap(), occupied);
}

#[tokio::test]
async fn lan_binding_is_explicit_and_advertises_the_actual_port() {
    for (mode, port, host) in [
        ("invalid", None, None),
        ("lan", None, None),
        ("private", Some("70000"), None),
        ("lan", None, Some("127.0.0.1")),
        ("lan", None, Some("0.0.0.0")),
    ] {
        assert!(BrokerConfig::parse(mode, port, host).is_err());
    }
    let config = BrokerConfig::parse("lan", Some("0"), Some("192.168.1.10")).unwrap();
    let broker = EmbeddedBroker::start_with(config).await.unwrap();
    assert!(broker.address().ip().is_unspecified());
    assert_eq!(
        broker.endpoint().advertised_http_url.as_deref(),
        Some(format!("http://192.168.1.10:{}", broker.address().port()).as_str())
    );
    broker.shutdown().await;
}

#[tokio::test]
async fn lan_wildcard_does_not_share_an_occupied_loopback_port() {
    let unrelated = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let occupied = unrelated.local_addr().unwrap();
    let broker = EmbeddedBroker::start_with(BrokerConfig {
        mode: "lan".into(),
        port: occupied.port(),
        advertise_host: Some("192.168.1.10".parse().unwrap()),
    })
    .await
    .unwrap();
    assert_ne!(broker.address().port(), occupied.port());
    assert!(broker.endpoint().port_fallback);
    let response = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(2))
        .build()
        .unwrap()
        .get(format!("{}/api/runtime", broker.endpoint().http_url))
        .send()
        .await
        .unwrap();
    assert!(response.status().is_success());
    broker.shutdown().await;
    assert_eq!(unrelated.local_addr().unwrap(), occupied);
}
