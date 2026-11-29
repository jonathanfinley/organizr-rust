//! Pi-hole 6: the statistics of one or more installs, for the homepage, and the login
//! that the connection test checks.
//!
//! As in the PHP application 2.1.5000, Organizr logs in to the API of each install with
//! its password (the app password of Pi-hole) and removes the older sessions of
//! Organizr. Then it asks for the live summary, which Pi-hole's own dashboard shows, and
//! the 5 most blocked domains. The `api.php` of Pi-hole 5 is not asked any more, as in
//! PHP.

use std::time::Duration;

use reqwest::{RequestBuilder, StatusCode};
use serde_json::{Map, Value, json};

use crate::http::{Outbound, without_address};
use crate::probe::host_of;

/// How long an install has to answer each request.
const TIME_LIMIT: Duration = Duration::from_secs(10);

/// The `User-Agent` of each request. PHP sends it, and removes only the sessions of
/// Pi-hole that have it.
const USER_AGENT: &str = "Organizr";

/// How many of the most blocked domains Pi-hole is asked for.
const DOMAIN_COUNT: u32 = 5;

/// What a refused connection adds: Pi-hole 6 has no web server of its own any more, so
/// the port of Pi-hole 5 often no longer answers.
const PORT_HINT: &str =
    "Pi-hole 6 serves its API on the port of its web interface (often 80, 8080 or 443)";

/// The address of the API of an install: the completed address of the settings without
/// a slash at the end, and without the `/admin` that the addresses of Pi-hole 5 had. The
/// API of Pi-hole 6 is at the root, `/api`.
pub fn api_base(address: &str) -> &str {
    let address = address.trim_end_matches('/');
    let cut = address.len().saturating_sub("/admin".len());
    match address.get(cut..) {
        Some(end) if end.eq_ignore_ascii_case("/admin") => {
            address.get(..cut).unwrap_or(address).trim_end_matches('/')
        }
        _ => address,
    }
}

/// The installs of the settings: each address with its token. The addresses and the
/// tokens come with commas between them, and belong together by their place. An
/// address without a token at its place is left out, as in the PHP application: so
/// the first address always counts, and each further one needs a comma in the tokens.
pub fn installs<'a>(addresses: &'a str, tokens: &'a str) -> Vec<(&'a str, &'a str)> {
    addresses.split(',').zip(tokens.split(',')).collect()
}

/// The error when Pi-hole answers the login with 429: all its sessions are in use.
pub const NO_FREE_SESSIONS: &str = "Pi-hole has no free login sessions. They end 30 minutes after their last use, or delete them in Pi-hole under Settings › Web interface / API";

/// The answer of Pi-hole to a request, or `None` when it refused the request. Fails
/// when the install cannot be reached; the text names no address.
async fn send(request: RequestBuilder) -> Result<Option<Value>, String> {
    Ok(answer(request).await?.ok())
}

/// The answer of Pi-hole to a request, or the status with which it refused the request.
/// Fails when the install cannot be reached; the text names no address.
async fn answer(request: RequestBuilder) -> Result<Result<Value, StatusCode>, String> {
    let response = request
        .header(reqwest::header::USER_AGENT, USER_AGENT)
        .timeout(TIME_LIMIT)
        .send()
        .await
        .map_err(|error| {
            let refused = error.is_connect();
            let text = without_address(error);
            if refused && text.contains("refused the connection") {
                format!("{text}. {PORT_HINT}")
            } else {
                text
            }
        })?;
    if !response.status().is_success() {
        tracing::warn!(status = %response.status(), "Pi-hole refused the request");
        return Ok(Err(response.status()));
    }
    Ok(Ok(response.json().await.unwrap_or(Value::Null)))
}

/// Logs in to the install at `base` with its password, and removes the older sessions
/// of Organizr, as PHP does. The id of the new session, or `None` when Pi-hole refused
/// the password. Fails with [`NO_FREE_SESSIONS`] when all sessions of Pi-hole are in
/// use. Call [`log_out`] when done, since a session of an app password may not remove
/// other sessions.
pub async fn log_in(http: &Outbound, base: &str, password: &str) -> Result<Option<String>, String> {
    let base = api_base(base);
    let url = format!("{base}/api/auth");
    let request = http
        .keyed_client_for(&url)
        .post(&url)
        .json(&json!({ "password": password }));
    let reply = match answer(request).await? {
        Err(StatusCode::TOO_MANY_REQUESTS) => return Err(NO_FREE_SESSIONS.to_owned()),
        reply => reply.ok(),
    };
    let Some(sid) = reply
        .as_ref()
        .and_then(|reply| reply.pointer("/session/sid"))
        .and_then(Value::as_str)
        .filter(|sid| !sid.is_empty())
        .map(str::to_owned)
    else {
        return Ok(None);
    };
    remove_older_sessions(http, base, &sid).await?;
    Ok(Some(sid))
}

/// Ends the session `sid` of the install at `base`. Pi-hole keeps only 16 sessions, and
/// a session of an app password may not remove the others, so Organizr ends each one it
/// opens. A logout that fails is only logged: the session ends by itself later.
pub async fn log_out(http: &Outbound, base: &str, sid: &str) {
    let url = format!("{}/api/auth", api_base(base));
    if let Err(error) = send(http.keyed_client_for(&url).delete(&url).header("sid", sid)).await {
        tracing::warn!(%error, "Pi-hole could not be logged out");
    }
}

/// Removes every session of Organizr but the current one. Pi-hole keeps only a few
/// sessions, and Organizr logs in each time it loads the item.
async fn remove_older_sessions(http: &Outbound, base: &str, sid: &str) -> Result<(), String> {
    let url = format!("{base}/api/auth/sessions");
    let Some(answer) = send(http.keyed_client_for(&url).get(&url).header("sid", sid)).await? else {
        return Ok(());
    };
    let sessions = answer
        .get("sessions")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    for session in sessions {
        let current = matches!(session.get("current_session"), Some(Value::Bool(true)))
            || session.get("current_session").and_then(Value::as_i64) == Some(1);
        if current || session.get("user_agent").and_then(Value::as_str) != Some(USER_AGENT) {
            continue;
        }
        let Some(id) = session.get("id").and_then(Value::as_i64) else {
            continue;
        };
        let url = format!("{base}/api/auth/session/{id}");
        send(http.keyed_client_for(&url).delete(&url).header("sid", sid)).await?;
    }
    Ok(())
}

/// The statistics of each install, by the address of its API (see [`api_base`]): the
/// queries and the blocked queries of the last 24 hours, the share that was blocked, the
/// clients, the number of domains on the blocklists, and the 5 most blocked domains with
/// their counts. An install that refused the password has an empty object.
///
/// Fails when an install has no password, or cannot be reached; the text names the host
/// of an install without a password, and no address otherwise.
pub async fn statistics(
    http: &Outbound,
    installs: &[(String, &str)],
) -> Result<Map<String, Value>, String> {
    let mut all = Map::new();
    for (address, password) in installs {
        let base = api_base(address);
        if password.is_empty() {
            return Err(format!(
                "{}: Missing API Token",
                host_of(base).unwrap_or_default()
            ));
        }
        let Some(sid) = log_in(http, base, password).await? else {
            all.insert(base.to_owned(), json!({}));
            continue;
        };
        let url = format!("{base}/api/stats/summary");
        let summary = send(http.keyed_client_for(&url).get(&url).header("sid", &sid)).await;
        let url = format!("{base}/api/stats/top_domains?blocked=true&count={DOMAIN_COUNT}");
        let top = send(http.keyed_client_for(&url).get(&url).header("sid", &sid)).await;
        log_out(http, base, &sid).await;
        let summary = summary?.unwrap_or(Value::Null);
        let top = top?.unwrap_or(Value::Null);
        all.insert(base.to_owned(), read_statistics(&summary, &top));
    }
    Ok(all)
}

/// The statistics of one install from the live summary and the most blocked domains of
/// Pi-hole 6. A number that Pi-hole did not send is left out.
pub fn read_statistics(summary: &Value, top: &Value) -> Value {
    let mut stats = Map::new();
    for (name, pointer) in [
        ("sum_queries", "/queries/total"),
        ("sum_blocked", "/queries/blocked"),
        ("percent_blocked", "/queries/percent_blocked"),
        ("total_clients", "/clients/total"),
        ("domains_being_blocked", "/gravity/domains_being_blocked"),
    ] {
        if let Some(number) = summary.pointer(pointer).filter(|value| value.is_number()) {
            stats.insert(name.to_owned(), number.clone());
        }
    }
    let domains: Vec<Value> = top
        .get("domains")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|entry| {
            let domain = entry.get("domain").and_then(Value::as_str)?;
            let count = entry.get("count").and_then(Value::as_u64).unwrap_or(0);
            Some(json!({ "domain": domain, "count": count }))
        })
        .collect();
    stats.insert("top_blocked".to_owned(), Value::Array(domains));
    Value::Object(stats)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{api_base, host_of, installs, read_statistics};

    #[test]
    fn the_api_is_at_the_root_also_for_an_address_of_pi_hole_5() {
        assert_eq!(api_base("http://192.0.2.7:8080"), "http://192.0.2.7:8080");
        assert_eq!(api_base("http://192.0.2.7:8080/"), "http://192.0.2.7:8080");
        assert_eq!(api_base("http://192.0.2.7/admin"), "http://192.0.2.7");
        assert_eq!(api_base("http://192.0.2.7/admin/"), "http://192.0.2.7");
        assert_eq!(api_base("http://192.0.2.7/Admin"), "http://192.0.2.7");
        assert_eq!(
            api_base("http://pi.example/dns/admin"),
            "http://pi.example/dns"
        );
        assert_eq!(
            api_base("http://pi.example/administration"),
            "http://pi.example/administration"
        );
    }

    #[test]
    fn statistics_come_from_the_live_summary() {
        let summary = json!({
            "queries": {"total": 281_670, "blocked": 10_908, "percent_blocked": 3.87},
            "clients": {"active": 9, "total": 14},
            "gravity": {"domains_being_blocked": 120_000, "last_update": 1},
        });
        let top = json!({"domains": [{"domain": "ads.example.com", "count": 50}]});
        assert_eq!(
            read_statistics(&summary, &top),
            json!({
                "sum_queries": 281_670,
                "sum_blocked": 10_908,
                "percent_blocked": 3.87,
                "total_clients": 14,
                "domains_being_blocked": 120_000,
                "top_blocked": [{"domain": "ads.example.com", "count": 50}],
            })
        );
        assert_eq!(
            read_statistics(&json!(null), &json!(null)),
            json!({"top_blocked": []})
        );
    }

    #[test]
    fn address_and_token_belong_together_by_their_place() {
        assert_eq!(installs("http://a", ""), [("http://a", "")]);
        assert_eq!(
            installs("http://a,http://b", "one,two"),
            [("http://a", "one"), ("http://b", "two")]
        );
        // An address without a token at its place is left out.
        assert_eq!(installs("http://a,http://b", "one"), [("http://a", "one")]);
        assert_eq!(
            installs("http://a,http://b", ","),
            [("http://a", ""), ("http://b", "")]
        );
    }

    #[test]
    fn host_names_the_install() {
        assert_eq!(
            host_of("http://192.0.2.5:8080/admin").as_deref(),
            Some("192.0.2.5")
        );
        assert_eq!(
            host_of("https://pihole.example.com/admin").as_deref(),
            Some("pihole.example.com")
        );
        assert_eq!(host_of("no address"), None);
    }
}
