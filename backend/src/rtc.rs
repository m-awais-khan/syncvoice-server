//! Operator-supplied ICE credentials, delivered only to a joined client.
//! Provider API keys are not ICE credentials and must never be put here.
use serde::{Deserialize, Serialize};
use std::io;

#[derive(Clone, Deserialize, Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct IceServer {
    pub urls: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub username: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub credential: Option<String>,
}

#[derive(Clone, Serialize, Deserialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RtcConfig {
    pub ice_servers: Vec<IceServer>,
    pub ice_transport_policy: String,
}

impl RtcConfig {
    pub fn from_env() -> io::Result<Option<Self>> {
        Self::parse(
            std::env::var("SYNCVOICE_ICE_SERVERS_JSON").ok().as_deref(),
            &std::env::var("SYNCVOICE_ICE_POLICY").unwrap_or_else(|_| "all".into()),
        )
    }
    pub fn parse(json: Option<&str>, policy: &str) -> io::Result<Option<Self>> {
        let invalid = || {
            io::Error::new(io::ErrorKind::InvalidInput, "Invalid ICE configuration: use up to 8 servers, urls arrays of stun/turn/turns addresses, TURN username/credential, and policy all or relay. Never use a provider API key.")
        };
        if !["all", "relay"].contains(&policy) {
            return Err(invalid());
        }
        let Some(json) = json.filter(|s| !s.trim().is_empty()) else {
            return if policy == "relay" {
                Err(invalid())
            } else {
                Ok(None)
            };
        };
        if json.len() > 16 * 1024 {
            return Err(invalid());
        }
        // Parse errors deliberately omit the supplied JSON, which contains credentials.
        let servers: Vec<IceServer> = serde_json::from_str(json).map_err(|_| invalid())?;
        if servers.is_empty() || servers.len() > 8 {
            return Err(invalid());
        }
        let mut has_turn = false;
        for server in &servers {
            if server.urls.is_empty() || server.urls.len() > 8 {
                return Err(invalid());
            }
            for url in &server.urls {
                if url.len() > 512
                    || url
                        .bytes()
                        .any(|b| b.is_ascii_whitespace() || b.is_ascii_control())
                {
                    return Err(invalid());
                }
                let Some((scheme, address)) = url.split_once(':') else {
                    return Err(invalid());
                };
                if !["stun", "stuns", "turn", "turns"].contains(&scheme)
                    || address.is_empty()
                    || address.contains(['@', '/', '#'])
                {
                    return Err(invalid());
                }
                let (host, query) = address
                    .split_once('?')
                    .map_or((address, None), |(h, q)| (h, Some(q)));
                if let Some(query) = query {
                    if !["transport=udp", "transport=tcp"].contains(&query) {
                        return Err(invalid());
                    }
                }
                let authority =
                    reqwest::Url::parse(&format!("http://{host}")).map_err(|_| invalid())?;
                if authority.host_str().is_none()
                    || authority.port() == Some(0)
                    || authority.path() != "/"
                {
                    return Err(invalid());
                }
                if scheme.starts_with("turn") {
                    has_turn = true;
                    for value in [&server.username, &server.credential] {
                        if value.as_ref().is_none_or(|s| {
                            s.is_empty() || s.len() > 2048 || s.chars().any(char::is_control)
                        }) {
                            return Err(invalid());
                        }
                    }
                }
            }
        }
        if policy == "relay" && !has_turn {
            return Err(invalid());
        }
        Ok(Some(Self {
            ice_servers: servers,
            ice_transport_policy: policy.into(),
        }))
    }
}
