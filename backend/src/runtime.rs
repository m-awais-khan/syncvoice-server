//! Explicit listener policy shared by the embedded and standalone broker.
use serde::Serialize;
use std::{
    io,
    net::{IpAddr, Ipv4Addr, SocketAddr},
};

pub const SERVICE: &str = "syncvoice-broker";
pub const PROTOCOL_VERSION: u8 = 1;
#[derive(Clone, Debug)]
pub struct BrokerConfig {
    pub mode: String,
    pub port: u16,
    pub advertise_host: Option<IpAddr>,
}
impl Default for BrokerConfig {
    fn default() -> Self {
        Self {
            mode: "private".into(),
            port: 0,
            advertise_host: None,
        }
    }
}
impl BrokerConfig {
    pub fn from_env() -> io::Result<Self> {
        Self::parse(
            &std::env::var("SYNCVOICE_BROKER_MODE").unwrap_or_else(|_| "private".into()),
            std::env::var("SYNCVOICE_BROKER_PORT")
                .ok()
                .or_else(|| {
                    (std::env::var("SYNCVOICE_BROKER_MODE").as_deref() == Ok("server"))
                        .then(|| std::env::var("PORT").ok())
                        .flatten()
                })
                .as_deref(),
            std::env::var("SYNCVOICE_LAN_HOST").ok().as_deref(),
        )
    }
    pub fn parse(mode: &str, port: Option<&str>, host: Option<&str>) -> io::Result<Self> {
        let invalid = |message: &str| io::Error::new(io::ErrorKind::InvalidInput, message);
        if !["private", "lan", "server"].contains(&mode) {
            return Err(invalid("Broker listener mode must be private, lan or server; remote mode does not start a listener"));
        }
        let port = port
            .unwrap_or(if mode == "server" { "10000" } else { "0" })
            .parse()
            .map_err(|_| invalid("SYNCVOICE_BROKER_PORT must be 0..65535"))?;
        if mode == "server" && port == 0 {
            return Err(invalid("Server mode requires a fixed nonzero port"));
        }
        let advertise_host = if mode == "lan" {
            let ip: IpAddr = host.ok_or_else(|| invalid("LAN mode requires SYNCVOICE_LAN_HOST: the desktop's reachable IPv4 address"))?.parse()
                .map_err(|_| invalid("SYNCVOICE_LAN_HOST must be an IPv4 address"))?;
            if !ip.is_ipv4()
                || ip.is_loopback()
                || ip.is_unspecified()
                || ip.is_multicast()
                || ip == IpAddr::V4(Ipv4Addr::BROADCAST)
            {
                return Err(invalid("LAN host must be a reachable unicast IPv4 address, not a loopback/wildcard address"));
            }
            Some(ip)
        } else {
            None
        };
        Ok(Self {
            mode: mode.into(),
            port,
            advertise_host,
        })
    }
    pub fn bind_address(&self) -> SocketAddr {
        SocketAddr::from((
            if self.mode == "lan" || self.mode == "server" {
                Ipv4Addr::UNSPECIFIED
            } else {
                Ipv4Addr::LOCALHOST
            },
            self.port,
        ))
    }
}
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BrokerIdentity {
    pub service: &'static str,
    pub protocol_version: u8,
    pub room_access_version: u8,
    pub instance_id: String,
    pub version: &'static str,
}
impl BrokerIdentity {
    pub fn new() -> Self {
        Self {
            service: SERVICE,
            protocol_version: PROTOCOL_VERSION,
            room_access_version: 1,
            instance_id: uuid::Uuid::new_v4().to_string(),
            version: env!("CARGO_PKG_VERSION"),
        }
    }
}
impl Default for BrokerIdentity {
    fn default() -> Self {
        Self::new()
    }
}
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BrokerEndpoint {
    pub http_url: String,
    pub ws_url: String,
    pub advertised_http_url: Option<String>,
    pub instance_id: String,
    pub mode: String,
    pub requested_port: u16,
    pub port_fallback: bool,
}
