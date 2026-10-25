use backend::embedded::EmbeddedBroker;
use futures_util::StreamExt;
use tokio_tungstenite::connect_async;

#[tokio::test]
async fn private_broker_has_owned_lifecycle_and_independent_room_state() {
    let first = EmbeddedBroker::start().await.unwrap();
    let second = EmbeddedBroker::start().await.unwrap();
    assert!(first.address().ip().is_loopback());
    assert_ne!(first.address(), second.address());
    let address = first.address();
    let state = first.state();
    let (mut socket, _) = connect_async(format!(
        "ws://{address}/ws/native-test?intent=create&nickname=Native"
    ))
    .await
    .unwrap();
    let welcome = socket.next().await.unwrap().unwrap().into_text().unwrap();
    assert!(welcome.contains("ROOM_WELCOME"));
    first.shutdown().await;
    tokio::time::timeout(std::time::Duration::from_secs(3), async {
        while !state.rooms.is_empty() {
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("Shutdown must drop upgraded WebSocket peer leases and rooms");
    assert!(tokio::net::TcpStream::connect(address).await.is_err());
    let (mut other, _) = connect_async(format!(
        "ws://{}/ws/native-test?intent=create&nickname=Other",
        second.address()
    ))
    .await
    .unwrap();
    let welcome: serde_json::Value =
        serde_json::from_str(&other.next().await.unwrap().unwrap().into_text().unwrap()).unwrap();
    assert_eq!(welcome["peers"].as_array().unwrap().len(), 0);
    second.shutdown().await;
}
