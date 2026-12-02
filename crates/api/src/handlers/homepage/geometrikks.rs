//! The `GeoMetrikks` item: the traffic, the status codes, the timings and the origin of the
//! traffic of a `GeoMetrikks` install. PHP Organizr has no such item (D-215).

use axum::Extension;
use axum::extract::State;
use axum::http::StatusCode;
use organizr_integrations::geometrikks::{self, Failure, Install};
use serde_json::{Value, json};

use super::{Permissions, no_requests, service_url};
use crate::caller::Caller;
use crate::envelope::Envelope;
use crate::handlers::fields::Refusal;
use crate::state::AppState;

/// What must hold before a caller gets the item.
pub fn permissions() -> Permissions {
    Permissions {
        enabled: vec!["homepageGeoMetrikksEnabled".to_owned()],
        auth: vec!["homepageGeoMetrikksAuth".to_owned()],
        not_empty: vec!["geoMetrikksURL".to_owned()],
    }
}

/// A part of the answer: its value, or `{error}` with the text of the failure. The text names
/// no address and no key.
fn part(result: Result<Value, Failure>, failures: &mut Vec<String>) -> Value {
    match result {
        Ok(value) => value,
        Err(failure) => {
            tracing::warn!(%failure, "GeoMetrikks gave no answer for a part");
            let text = failure.to_string();
            failures.push(text.clone());
            json!({ "error": text })
        }
    }
}

/// `GET /homepage/geometrikks/data`: the summary, the origin of the traffic and the health of
/// the window of the settings. A section that is off is not asked for. Each part answers on
/// its own, as its value or as `{error}`; the route fails only when every part asked for
/// failed, with the text of the first.
pub async fn data(
    State(state): State<AppState>,
    Extension(caller): Extension<Caller>,
) -> Result<Envelope<Value>, Refusal> {
    let settings = state.settings();
    permissions().check(&settings, &caller)?;
    let http = &state
        .outbound_for(settings.geo_metrikks_use_custom_certificate)
        .ok_or_else(no_requests)?;

    let url = service_url(&settings.geo_metrikks_url);
    let install = Install {
        url: &url,
        key: &settings.geo_metrikks_api_key,
        never_check_certificate: settings.geo_metrikks_disable_cert_check,
    };
    let window = geometrikks::window(&settings.homepage_geo_metrikks_window);
    let (traffic, status, performance, origin) = (
        settings.homepage_geo_metrikks_traffic,
        settings.homepage_geo_metrikks_status,
        settings.homepage_geo_metrikks_performance,
        settings.homepage_geo_metrikks_origin,
    );
    let (instances, ingestion, crowdsec) = (
        settings.homepage_geo_metrikks_instances,
        settings.homepage_geo_metrikks_ingestion,
        settings.homepage_geo_metrikks_crowdsec,
    );

    let mut failures = Vec::new();
    let mut asked = 0_usize;
    let summary = if traffic || status || performance {
        asked += 1;
        part(install.summary(http, window).await, &mut failures)
    } else {
        Value::Null
    };
    let origin_data = if origin {
        asked += 1;
        part(install.origin(http, window).await, &mut failures)
    } else {
        Value::Null
    };
    let health = if instances || ingestion || crowdsec {
        asked += 1;
        part(install.dashboard(http, window).await, &mut failures)
    } else {
        Value::Null
    };
    if asked > 0 && failures.len() == asked {
        return Err(Refusal::Request(
            StatusCode::INTERNAL_SERVER_ERROR,
            failures.swap_remove(0),
        ));
    }
    Ok(Envelope::success(json!({
        "options": {
            "title": settings.homepage_geo_metrikks_header,
            "titleToggle": settings.homepage_geo_metrikks_header_toggle,
            "window": window,
            "sections": {
                "traffic": traffic, "status": status,
                "performance": performance, "origin": origin,
                "instances": instances, "ingestion": ingestion, "crowdsec": crowdsec,
            },
        },
        "summary": summary,
        "origin": origin_data,
        "health": health,
    })))
}
