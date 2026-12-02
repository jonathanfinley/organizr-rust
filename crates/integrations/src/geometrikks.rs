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
    /// The install answered 401.
    KeyRefused,
    /// The install answered 403.
    NotAllowed,
    /// The install answered with another status that is no success.
    Status(u16),
    /// The answer is no answer of `GeoMetrikks`.
    NotGeoMetrikks,
}

impl fmt::Display for Failure {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Unreachable(error) => write!(f, "GeoMetrikks cannot be reached: {error}"),
            Self::KeyRefused => {
                f.write_str("GeoMetrikks refused the API key (wrong, revoked or expired)")
            }
            Self::NotAllowed => f.write_str("GeoMetrikks did not allow the request (status 403)"),
            Self::Status(code) => write!(f, "GeoMetrikks answered with status {code}"),
            Self::NotGeoMetrikks => f.write_str("The address does not answer as GeoMetrikks"),
        }
    }
}

impl Install<'_> {
    /// The summary of a window: `currentPeriod` and `percentChanges` (`null` when the
    /// install has no previous period).
    pub async fn summary(&self, http: &Outbound, window: &str) -> Result<Value, Failure> {
        let path = format!(
            "summary?window={}&comparePrevious=true",
            self::window(window)
        );
        summary_of(&self.get(http, &path).await?)
    }

    /// The origin of the traffic of a window: the total, the top ASN and the hits of the
    /// categories of ASNs.
    pub async fn origin(&self, http: &Outbound, window: &str) -> Result<Value, Failure> {
        let path = format!("top-asns?window={}&limit=1", self::window(window));
        origin_of(&self.get(http, &path).await?)
    }

    /// The JSON body of an analytics route.
    async fn get(&self, http: &Outbound, path: &str) -> Result<Value, Failure> {
        let url = format!(
            "{}/api/v1/analytics/{path}",
            self.url.trim().trim_end_matches('/')
        );
        let response = http
            .keyed_client(&url, self.never_check_certificate)
            .get(&url)
            .bearer_auth(self.key.trim())
            .timeout(TIME_LIMIT)
            .send()
            .await
            .map_err(|error| Failure::Unreachable(without_address(error)))?;
        match response.status().as_u16() {
            401 => return Err(Failure::KeyRefused),
            403 => return Err(Failure::NotAllowed),
            code if !(200..300).contains(&code) => return Err(Failure::Status(code)),
            _ => {}
        }
        response.json().await.map_err(|_| Failure::NotGeoMetrikks)
    }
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

    use super::{Failure, origin_of, summary_of, window};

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
        assert_eq!(
            Failure::KeyRefused.to_string(),
            "GeoMetrikks refused the API key (wrong, revoked or expired)"
        );
        assert_eq!(
            Failure::NotAllowed.to_string(),
            "GeoMetrikks did not allow the request (status 403)"
        );
        assert_eq!(
            Failure::Status(500).to_string(),
            "GeoMetrikks answered with status 500"
        );
        assert_eq!(
            Failure::Unreachable("the server did not answer in time".into()).to_string(),
            "GeoMetrikks cannot be reached: the server did not answer in time"
        );
    }
}
