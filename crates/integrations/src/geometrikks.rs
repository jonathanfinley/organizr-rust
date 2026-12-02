//! `GeoMetrikks`: the traffic summary and the origin of the traffic of a `GeoMetrikks`
//! install.
//!
//! `GeoMetrikks` wants an API key with the right to read, sent as a bearer token. The
//! key and the address of the install never appear in an error.

use std::fmt;
use std::time::Duration;

use serde_json::{Value, json};

use crate::http::{Outbound, without_address};

/// How long `GeoMetrikks` has to answer.
const TIME_LIMIT: Duration = Duration::from_secs(15);

/// The time windows that `GeoMetrikks` knows, with the first one for a text that is none of
/// them.
pub const WINDOWS: [&str; 4] = ["24h", "1h", "7d", "30d"];

/// The window of the settings, or 24 hours for a text that is no window.
pub fn window(setting: &str) -> &'static str {
    WINDOWS
        .into_iter()
        .find(|window| *window == setting.trim())
        .unwrap_or(WINDOWS[0])
}

/// An install of `GeoMetrikks` with the key to read its analytics.
pub struct Install<'a> {
    pub url: &'a str,
    pub key: &'a str,
    pub never_check_certificate: bool,
}

/// Why `GeoMetrikks` gave no answer. The texts name no address and no key.
#[derive(Debug, PartialEq, Eq)]
pub enum Failure {
    /// The install cannot be reached. Holds the error without the address.
    Unreachable(String),
    /// No API key is set. No request is sent.
    NoKey,
    /// The install answered 401 with `api_key_expired`.
    KeyExpired,
    /// The install answered 401 with `api_key_invalid` or another code.
    KeyRefused,
    /// The install answered 503 with `api_keys_unavailable`.
    KeysUnavailable,
    /// The install answered 403.
    NotAllowed,
    /// The install has no summary route (before `GeoMetrikks` 0.24).
    TooOld,
    /// The install answered with another status that is no success.
    Status(u16),
    /// The answer is no answer of `GeoMetrikks`.
    NotGeoMetrikks,
}

impl fmt::Display for Failure {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Unreachable(error) => write!(f, "GeoMetrikks cannot be reached: {error}"),
            Self::NoKey => f.write_str("No API key is set"),
            Self::KeyExpired => f.write_str("GeoMetrikks says the API key has expired"),
            Self::KeyRefused => f.write_str("GeoMetrikks refused the API key (wrong or revoked)"),
            Self::KeysUnavailable => f.write_str("GeoMetrikks cannot check API keys right now"),
            Self::NotAllowed => f.write_str("GeoMetrikks did not allow the request (status 403)"),
            Self::TooOld => f.write_str("Needs GeoMetrikks 0.24 or later"),
            Self::Status(code) => write!(f, "GeoMetrikks answered with status {code}"),
            Self::NotGeoMetrikks => f.write_str("The address does not answer as GeoMetrikks"),
        }
    }
}

/// What `GeoMetrikks` says about the key it was given.
#[derive(Debug, PartialEq, Eq)]
pub struct Connection {
    pub app_version: String,
    /// How `GeoMetrikks` checks keys: `apiKey`, `session` or `disabled` (or a new mode).
    pub mode: String,
    /// The scope of the key. `None` unless the mode is `apiKey`.
    pub scope: Option<String>,
    /// The name of the key. `None` unless the mode is `apiKey`.
    pub name: Option<String>,
    /// When the key expires, as `GeoMetrikks` writes it. `None` for a key that never does.
    pub expires_at: Option<String>,
}

/// The text of a successful test: the version and, for an API key, its scope, name and the
/// day it expires. With authentication off in `GeoMetrikks`, the key was not checked.
pub fn connected_text(connection: &Connection) -> String {
    let version = &connection.app_version;
    match (
        connection.mode.as_str(),
        &connection.name,
        &connection.scope,
    ) {
        ("apiKey", Some(name), Some(scope)) => {
            let scope = match scope.as_str() {
                "read" => "read",
                "read_write" => "read and write",
                other => other,
            };
            let mut text =
                format!("Connected to GeoMetrikks {version} with the {scope} key \"{name}\"");
            if let Some(expires) = &connection.expires_at {
                let day: String = expires.chars().take(10).collect();
                text = format!("{text} (expires {day})");
            }
            text
        }
        ("disabled", _, _) => format!(
            "Connected to GeoMetrikks {version} (authentication is turned off in GeoMetrikks, so the key was not checked)"
        ),
        _ => format!("Connected to GeoMetrikks {version}"),
    }
}

/// The failure for an answer that is no success. The 401 and 503 answers carry a `code` that
/// tells more; only the summary route is missing in an older `GeoMetrikks`.
fn failure_of(status: u16, body: &Value, summary_route: bool) -> Failure {
    let code = body.get("code").and_then(Value::as_str);
    match status {
        401 if code == Some("api_key_expired") => Failure::KeyExpired,
        401 => Failure::KeyRefused,
        403 => Failure::NotAllowed,
        404 if summary_route => Failure::TooOld,
        503 if code == Some("api_keys_unavailable") => Failure::KeysUnavailable,
        other => Failure::Status(other),
    }
}

impl Install<'_> {
    /// What `GeoMetrikks` says about the key: its version and mode, and for an API key its
    /// scope, name and expiry.
    pub async fn connection(&self, http: &Outbound) -> Result<Connection, Failure> {
        let body = self.get(http, "auth/connection").await?;
        let text = |name: &str| body.get(name).and_then(Value::as_str).map(str::to_owned);
        Ok(Connection {
            app_version: text("appVersion").ok_or(Failure::NotGeoMetrikks)?,
            mode: text("mode").unwrap_or_default(),
            scope: text("scope"),
            name: text("name"),
            expires_at: text("expiresAt"),
        })
    }

    /// The health of the install: the instances, the log ingestion and `CrowdSec`, each as
    /// `{available, reason, data}` with the fields the card shows.
    pub async fn dashboard(&self, http: &Outbound, window: &str) -> Result<Value, Failure> {
        let path = format!("integration/summary?window={}", self::window(window));
        dashboard_of(&self.get(http, &path).await?)
    }

    /// The summary of a window: `currentPeriod` and `percentChanges` (`null` when the
    /// install has no previous period).
    pub async fn summary(&self, http: &Outbound, window: &str) -> Result<Value, Failure> {
        let path = format!(
            "analytics/summary?window={}&comparePrevious=true",
            self::window(window)
        );
        summary_of(&self.get(http, &path).await?)
    }

    /// The origin of the traffic of a window: the total, the top ASN and the hits of the
    /// categories of ASNs.
    pub async fn origin(&self, http: &Outbound, window: &str) -> Result<Value, Failure> {
        let path = format!("analytics/top-asns?window={}&limit=1", self::window(window));
        origin_of(&self.get(http, &path).await?)
    }

    /// The JSON body of a route below `/api/v1/`.
    async fn get(&self, http: &Outbound, path: &str) -> Result<Value, Failure> {
        let key = self.key.trim();
        if key.is_empty() {
            return Err(Failure::NoKey);
        }
        let url = format!("{}/api/v1/{path}", self.url.trim().trim_end_matches('/'));
        let response = http
            .keyed_client(&url, self.never_check_certificate)
            .get(&url)
            .bearer_auth(key)
            .timeout(TIME_LIMIT)
            .send()
            .await
            .map_err(|error| Failure::Unreachable(without_address(error)))?;
        let status = response.status().as_u16();
        if !(200..300).contains(&status) {
            let body: Value = response.json().await.unwrap_or(Value::Null);
            return Err(failure_of(
                status,
                &body,
                path.starts_with("integration/summary"),
            ));
        }
        response.json().await.map_err(|_| Failure::NotGeoMetrikks)
    }
}

/// A part of the dashboard: `available`, the `reason` when it is not, and the kept `data`.
fn part_of(body: &Value, name: &str, keep: impl Fn(&Value) -> Value) -> Value {
    let Some(part) = body.get(name).filter(|part| part.is_object()) else {
        return json!({"available": false, "reason": null, "data": null});
    };
    let available = part.get("available").and_then(Value::as_bool) == Some(true);
    let data = part
        .get("data")
        .filter(|data| data.is_object())
        .map_or(Value::Null, keep);
    json!({
        "available": available,
        "reason": part.get("reason").cloned().unwrap_or(Value::Null),
        "data": data,
    })
}

/// The fields of `data` that the card uses, with a `null` for each one that is missing.
fn pick(data: &Value, names: &[&str]) -> serde_json::Map<String, Value> {
    let mut kept = serde_json::Map::new();
    for name in names {
        kept.insert(
            (*name).to_owned(),
            data.get(*name).cloned().unwrap_or(Value::Null),
        );
    }
    kept
}

/// The number of entries of a list, or `null` for no list.
fn count(data: &Value, name: &str) -> Value {
    data.get(name)
        .and_then(Value::as_array)
        .map_or(Value::Null, |list| json!(list.len()))
}

/// The health of the answer of the integration summary route.
fn dashboard_of(body: &Value) -> Result<Value, Failure> {
    if !body.is_object() {
        return Err(Failure::NotGeoMetrikks);
    }
    let instances = |data: &Value| {
        let mut kept = pick(data, &["total", "checkingIn", "warning", "critical"]);
        let items: Vec<Value> = data
            .get("items")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .map(|item| Value::Object(pick(item, &["instanceName", "status", "checkingIn"])))
            .collect();
        kept.insert("items".into(), Value::Array(items));
        Value::Object(kept)
    };
    let ingestion = |data: &Value| {
        let mut kept = pick(
            data,
            &[
                "running",
                "status",
                "pendingRecords",
                "lastRecordAt",
                "failedBatches",
                "failedRecords",
            ],
        );
        // `GeoMetrikks` builds `missingFiles` from the same sources, so there is one count.
        // Older versions send only `missingFiles`.
        let unavailable = count(data, "unavailableSources");
        let sources = if unavailable.as_u64().is_some_and(|n| n > 0) {
            unavailable
        } else {
            count(data, "missingFiles")
        };
        kept.insert("unavailableSources".into(), sources);
        Value::Object(kept)
    };
    let crowdsec = |data: &Value| Value::Object(pick(data, &["activeDecisions"]));
    Ok(json!({
        "instances": part_of(body, "instances", instances),
        "ingestion": part_of(body, "ingestion", ingestion),
        "crowdsec": part_of(body, "crowdsec", crowdsec),
    }))
}

/// The summary of the answer of the summary route.
fn summary_of(body: &Value) -> Result<Value, Failure> {
    let current = body
        .get("currentPeriod")
        .filter(|period| period.is_object())
        .ok_or(Failure::NotGeoMetrikks)?;
    let changes = body
        .get("percentChanges")
        .filter(|changes| changes.is_object())
        .cloned()
        .unwrap_or(Value::Null);
    Ok(json!({"currentPeriod": current, "percentChanges": changes}))
}

/// The origin of the answer of the top-ASNs route. `drop` is `null` when the answer has no
/// `drop` category (the DROP lists are not loaded), and `top` is `null` for no ASN.
fn origin_of(body: &Value) -> Result<Value, Failure> {
    let total = body
        .get("totalRequests")
        .filter(|total| total.is_number())
        .ok_or(Failure::NotGeoMetrikks)?;
    let categories = body.get("categories").and_then(Value::as_array);
    let hits = |name: &str| {
        categories
            .into_iter()
            .flatten()
            .find(|category| category.get("category").and_then(Value::as_str) == Some(name))
            .map(|category| category.get("hits").cloned().unwrap_or_else(|| json!(0)))
    };
    let top = body
        .get("items")
        .and_then(Value::as_array)
        .and_then(|items| items.first())
        .map_or(Value::Null, |item| {
            json!({
                "asn": item.get("asn").cloned().unwrap_or(Value::Null),
                "organization": item.get("organization").cloned().unwrap_or(Value::Null),
                "hits": item.get("hits").cloned().unwrap_or_else(|| json!(0)),
            })
        });
    Ok(json!({
        "totalRequests": total,
        "top": top,
        "drop": hits("drop").unwrap_or(Value::Null),
        "hosting": hits("hosting").unwrap_or_else(|| json!(0)),
        "other": hits("other").unwrap_or_else(|| json!(0)),
        "dropAsnCount": body.get("dropAsnCount").cloned().unwrap_or_else(|| json!(0)),
    }))
}

#[cfg(test)]
mod tests {
    use serde_json::{Value, json};

    use super::{
        Connection, Failure, connected_text, dashboard_of, failure_of, origin_of, summary_of,
        window,
    };

    #[test]
    fn window_is_one_that_geometrikks_knows() {
        for known in ["24h", "1h", "7d", "30d"] {
            assert_eq!(window(known), known);
        }
        assert_eq!(window(" 7d "), "7d");
        assert_eq!(window(""), "24h");
        assert_eq!(window("1h&limit=5"), "24h");
    }

    fn top_asns() -> Value {
        json!({
            "startDate": "2026-11-30T00:00:00Z", "endDate": "2026-12-01T00:00:00Z",
            "totalRequests": 4286, "totalBytes": 50_123_712,
            "items": [{"asn": 4213, "organization": "Krypt Technologies",
                       "hits": 2150, "totalBytes": 17_573_958, "category": "other"}],
            "categories": [
                {"category": "drop", "hits": 0, "totalBytes": 0},
                {"category": "hosting", "hits": 9, "totalBytes": 132_228},
                {"category": "other", "hits": 4277, "totalBytes": 49_991_484},
            ],
            "dropAsnCount": 0,
        })
    }

    #[test]
    fn origin_has_the_top_asn_and_the_hits_of_the_categories() {
        assert_eq!(
            origin_of(&top_asns()).unwrap(),
            json!({
                "totalRequests": 4286,
                "top": {"asn": 4213, "organization": "Krypt Technologies", "hits": 2150},
                "drop": 0, "hosting": 9, "other": 4277, "dropAsnCount": 0,
            })
        );
    }

    #[test]
    fn origin_without_drop_category_has_null_drop() {
        let mut body = top_asns();
        body["categories"] = json!([{"category": "other", "hits": 5, "totalBytes": 1}]);
        let origin = origin_of(&body).unwrap();
        assert_eq!(origin["drop"], Value::Null);
        assert_eq!(origin["hosting"], 0);
        assert_eq!(origin["other"], 5);
    }

    #[test]
    fn origin_without_asns_has_null_top() {
        let mut body = top_asns();
        body["items"] = json!([]);
        assert_eq!(origin_of(&body).unwrap()["top"], Value::Null);
    }

    #[test]
    fn answer_without_the_expected_fields_is_no_geometrikks() {
        assert_eq!(
            origin_of(&json!({"hello": 1})).unwrap_err(),
            Failure::NotGeoMetrikks
        );
        assert_eq!(
            summary_of(&json!({"currentPeriod": null})).unwrap_err(),
            Failure::NotGeoMetrikks
        );
    }

    #[test]
    fn summary_has_the_period_and_null_changes_for_no_previous_period() {
        let body = json!({
            "currentPeriod": {"totalRequests": 4271, "timedRequests": 4271},
            "previousPeriod": null, "percentChanges": null,
        });
        assert_eq!(
            summary_of(&body).unwrap(),
            json!({
                "currentPeriod": {"totalRequests": 4271, "timedRequests": 4271},
                "percentChanges": null,
            })
        );
        let with = json!({"currentPeriod": {"a": 1}, "percentChanges": {"a": 2.5}});
        assert_eq!(
            summary_of(&with).unwrap()["percentChanges"],
            json!({"a": 2.5})
        );
    }

    #[test]
    fn failure_texts_name_no_key_and_no_address() {
        let texts = [
            (Failure::NoKey, "No API key is set"),
            (
                Failure::KeyExpired,
                "GeoMetrikks says the API key has expired",
            ),
            (
                Failure::KeyRefused,
                "GeoMetrikks refused the API key (wrong or revoked)",
            ),
            (
                Failure::KeysUnavailable,
                "GeoMetrikks cannot check API keys right now",
            ),
            (
                Failure::NotAllowed,
                "GeoMetrikks did not allow the request (status 403)",
            ),
            (Failure::TooOld, "Needs GeoMetrikks 0.24 or later"),
            (Failure::Status(500), "GeoMetrikks answered with status 500"),
            (
                Failure::Unreachable("the server did not answer in time".into()),
                "GeoMetrikks cannot be reached: the server did not answer in time",
            ),
        ];
        for (failure, text) in texts {
            assert_eq!(failure.to_string(), text);
        }
    }

    #[test]
    fn status_and_code_map_to_a_failure() {
        let code = |code: &str| json!({"status_code": 401, "detail": "x", "code": code});
        assert_eq!(
            failure_of(401, &code("api_key_expired"), false),
            Failure::KeyExpired
        );
        assert_eq!(
            failure_of(401, &code("api_key_invalid"), false),
            Failure::KeyRefused
        );
        assert_eq!(failure_of(401, &Value::Null, false), Failure::KeyRefused);
        assert_eq!(
            failure_of(503, &code("api_keys_unavailable"), true),
            Failure::KeysUnavailable
        );
        assert_eq!(failure_of(503, &Value::Null, true), Failure::Status(503));
        assert_eq!(failure_of(403, &Value::Null, true), Failure::NotAllowed);
        assert_eq!(failure_of(404, &Value::Null, true), Failure::TooOld);
        assert_eq!(failure_of(404, &Value::Null, false), Failure::Status(404));
        assert_eq!(failure_of(500, &Value::Null, true), Failure::Status(500));
    }

    #[test]
    fn connected_text_names_the_key_and_its_expiry() {
        let mut connection = Connection {
            app_version: "0.27.0".into(),
            mode: "apiKey".into(),
            scope: Some("read".into()),
            name: Some("Read-Only".into()),
            expires_at: None,
        };
        assert_eq!(
            connected_text(&connection),
            "Connected to GeoMetrikks 0.27.0 with the read key \"Read-Only\""
        );
        connection.expires_at = Some("2027-03-04T10:00:00Z".into());
        assert_eq!(
            connected_text(&connection),
            "Connected to GeoMetrikks 0.27.0 with the read key \"Read-Only\" (expires 2027-03-04)"
        );
    }

    #[test]
    fn connected_text_for_read_write_disabled_and_session() {
        let mut connection = Connection {
            app_version: "0.27.0".into(),
            mode: "apiKey".into(),
            scope: Some("read_write".into()),
            name: Some("Admin".into()),
            expires_at: None,
        };
        assert_eq!(
            connected_text(&connection),
            "Connected to GeoMetrikks 0.27.0 with the read and write key \"Admin\""
        );
        connection.scope = Some("other".into());
        assert!(connected_text(&connection).contains("with the other key"));
        let bare = |mode: &str| Connection {
            app_version: "0.27.0".into(),
            mode: mode.into(),
            scope: None,
            name: None,
            expires_at: None,
        };
        assert_eq!(
            connected_text(&bare("disabled")),
            "Connected to GeoMetrikks 0.27.0 (authentication is turned off in GeoMetrikks, so the key was not checked)"
        );
        assert_eq!(
            connected_text(&bare("session")),
            "Connected to GeoMetrikks 0.27.0"
        );
    }

    #[test]
    fn dashboard_counts_unavailable_sources_once() {
        let counted = |data: Value| {
            let mut body = integration_summary();
            body["ingestion"]["data"] = data;
            dashboard_of(&body).unwrap()["ingestion"]["data"].clone()
        };
        let both = counted(json!({"missingFiles": ["a", "b", "c"], "unavailableSources": ["a"]}));
        assert_eq!(both["unavailableSources"], 1);
        assert!(both.get("missingFiles").is_none());
        let old = counted(json!({"missingFiles": ["a", "b"]}));
        assert_eq!(old["unavailableSources"], 2);
        let none = counted(json!({"missingFiles": [], "unavailableSources": []}));
        assert_eq!(none["unavailableSources"], 0);
    }

    #[tokio::test]
    async fn empty_key_sends_no_request() {
        let http = crate::http::Outbound::new().unwrap();
        let install = super::Install {
            url: "http://127.0.0.1:9",
            key: "  ",
            never_check_certificate: false,
        };
        assert_eq!(install.connection(&http).await.unwrap_err(), Failure::NoKey);
        assert_eq!(
            install.dashboard(&http, "24h").await.unwrap_err(),
            Failure::NoKey
        );
        assert_eq!(
            install.summary(&http, "24h").await.unwrap_err(),
            Failure::NoKey
        );
    }

    fn integration_summary() -> Value {
        json!({
            "generatedAt": "2026-12-02T11:36:53.196163Z",
            "traffic": {"available": true, "reason": null, "data": {"totals": {}}},
            "instances": {"available": true, "reason": null, "data": {
                "checkedAt": "x", "total": 1, "checkingIn": 1, "warning": 0, "critical": 0,
                "items": [{"instanceName": "head", "mode": "full", "checkingIn": true,
                           "status": "ok", "lastSeen": "x", "lastParsedAt": "y"}]}},
            "ingestion": {"available": true, "reason": null, "data": {
                "running": true, "parsedLines": 124_548, "pendingRecords": 14,
                "missingFiles": [], "lastRecordAt": "2026-12-02T11:36:52.393532+00:00",
                "status": "running", "publishDropped": 0, "failedBatches": 0,
                "failedRecords": 0, "unavailableSources": ["a", "b"]}},
            "crowdsec": {"available": false, "reason": "disabled", "data": null},
        })
    }

    #[test]
    fn dashboard_keeps_only_the_fields_the_card_uses() {
        assert_eq!(
            dashboard_of(&integration_summary()).unwrap(),
            json!({
                "instances": {"available": true, "reason": null, "data": {
                    "total": 1, "checkingIn": 1, "warning": 0, "critical": 0,
                    "items": [{"instanceName": "head", "status": "ok", "checkingIn": true}]}},
                "ingestion": {"available": true, "reason": null, "data": {
                    "running": true, "status": "running", "pendingRecords": 14,
                    "lastRecordAt": "2026-12-02T11:36:52.393532+00:00",
                    "failedBatches": 0, "failedRecords": 0,
                    "unavailableSources": 2}},
                "crowdsec": {"available": false, "reason": "disabled", "data": null},
            })
        );
    }

    #[test]
    fn dashboard_passes_an_unknown_reason_and_marks_a_missing_section() {
        let mut body = integration_summary();
        body["crowdsec"] = json!({"available": false, "reason": "something_new", "data": null});
        body.as_object_mut().unwrap().remove("ingestion");
        let health = dashboard_of(&body).unwrap();
        assert_eq!(health["crowdsec"]["reason"], "something_new");
        assert_eq!(
            health["ingestion"],
            json!({"available": false, "reason": null, "data": null})
        );
        assert_eq!(
            dashboard_of(&json!("nope")).unwrap_err(),
            Failure::NotGeoMetrikks
        );
    }
}
