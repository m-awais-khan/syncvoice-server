//! Owned broker: loopback/ephemeral by default, explicitly advertised in LAN mode.
use crate::{create_router, create_state};
use std::{io, net::SocketAddr, time::Duration};
use tokio::{net::TcpListener, sync::oneshot, task::JoinHandle};

pub struct EmbeddedBroker {
    endpoint: crate::runtime::BrokerEndpoint,
    state: crate::state::SharedState,
    address: SocketAddr,
    shutdown: Option<oneshot::Sender<()>>,
    task: Option<JoinHandle<io::Result<()>>>,
}

impl EmbeddedBroker {
    pub async fn start() -> io::Result<Self> {
        Self::start_with(crate::runtime::BrokerConfig::default()).await
    }
    pub async fn start_with(config: crate::runtime::BrokerConfig) -> io::Result<Self> {
        // Revalidate public configuration before opening a listener.
        let config = crate::runtime::BrokerConfig::parse(
            &config.mode,
            Some(&config.port.to_string()),
            config
                .advertise_host
                .as_ref()
                .map(ToString::to_string)
                .as_deref(),
        )?;
        let requested = config.bind_address();
        let listener = match bind_owned(requested).await {
            Ok(listener) => listener,
            Err(error)
                if unavailable_preference(&error)
                    && config.port != 0
                    && config.mode != "server" =>
            {
                tracing::warn!(
                    port = config.port,
                    "Preferred SyncVoice broker port is unavailable; requesting an assigned port"
                );
                bind_owned(SocketAddr::new(requested.ip(), 0)).await?
            }
            Err(error) => return Err(error),
        };
        let address = listener.local_addr()?;
        let (shutdown, receiver) = oneshot::channel();
        let mut state = create_state(std::env::var("GDRIVE_API_KEY").ok());
        let owned = std::sync::Arc::get_mut(&mut state).expect("new unshared broker state");
        owned.rtc_config = crate::rtc::RtcConfig::from_env()?;
        // Public hosting is deliberately local-media-only for the current work.
        owned.drive_enabled = config.mode != "server";
        let http_url = format!("http://127.0.0.1:{}", address.port());
        let endpoint = crate::runtime::BrokerEndpoint {
            ws_url: http_url.replacen("http", "ws", 1),
            http_url,
            advertised_http_url: config
                .advertise_host
                .map(|host| format!("http://{host}:{}", address.port())),
            instance_id: state.identity.instance_id.clone(),
            mode: config.mode,
            requested_port: config.port,
            port_fallback: config.port != 0 && config.port != address.port(),
        };
        let router = create_router(state.clone());
        let task = tokio::spawn(async move {
            axum::serve(listener, router)
                .with_graceful_shutdown(async {
                    let _ = receiver.await;
                })
                .await
        });
        Ok(Self {
            endpoint,
            state,
            address,
            shutdown: Some(shutdown),
            task: Some(task),
        })
    }

    pub fn address(&self) -> SocketAddr {
        self.address
    }
    pub fn endpoint(&self) -> &crate::runtime::BrokerEndpoint {
        &self.endpoint
    }
    pub fn state(&self) -> crate::state::SharedState {
        self.state.clone()
    }

    /// Persistent WebSockets must not keep the application alive.
    pub async fn shutdown(mut self) {
        self.state.shutdown.cancel();
        if let Some(sender) = self.shutdown.take() {
            let _ = sender.send(());
        }
        if let Some(mut task) = self.task.take() {
            if tokio::time::timeout(Duration::from_secs(1), &mut task)
                .await
                .is_err()
            {
                task.abort();
                let _ = task.await;
            }
        }
    }
}

fn unavailable_preference(error: &io::Error) -> bool {
    // Windows can report WSAEACCES for a reserved/exclusively occupied port.
    error.kind() == io::ErrorKind::AddrInUse || cfg!(windows) && error.raw_os_error() == Some(10013)
}

async fn bind_owned(address: SocketAddr) -> io::Result<TcpListener> {
    #[cfg(windows)]
    {
        use std::os::windows::io::AsRawSocket;
        use windows_sys::Win32::Networking::WinSock::{
            setsockopt, WSAGetLastError, SOCKET_ERROR, SOL_SOCKET, SO_EXCLUSIVEADDRUSE,
        };
        let socket = tokio::net::TcpSocket::new_v4()?;
        let enabled: i32 = 1;
        // SAFETY: socket owns a live Winsock handle; the option points to a
        // correctly sized integer for the duration of this synchronous call.
        let result = unsafe {
            setsockopt(
                socket.as_raw_socket() as _,
                SOL_SOCKET,
                SO_EXCLUSIVEADDRUSE,
                (&enabled as *const i32).cast(),
                std::mem::size_of_val(&enabled) as i32,
            )
        };
        if result == SOCKET_ERROR {
            return Err(io::Error::from_raw_os_error(unsafe { WSAGetLastError() }));
        }
        socket.bind(address)?;
        socket.listen(1024)
    }
    #[cfg(not(windows))]
    TcpListener::bind(address).await
}

impl Drop for EmbeddedBroker {
    fn drop(&mut self) {
        self.state.shutdown.cancel();
        if let Some(sender) = self.shutdown.take() {
            let _ = sender.send(());
        }
        if let Some(task) = self.task.take() {
            task.abort();
        }
    }
}
