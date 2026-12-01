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
        not_empty: vec!["geoMetrikksURL".to_owned(), "geoMetrikksApiKey".to_owned()],
    }
}

/// A failure of `GeoMetrikks` as a refusal. Its text names no address and no key.
fn refusal(failure: &Failure) -> Refusal {
    tracing::warn!(%failure, "GeoMetrikks gave no answer");
    Refusal::Request(StatusCode::INTERNAL_SERVER_ERROR, failure.to_string())
}

/// `GET /homepage/geometrikks/data`: the summary and the origin of the traffic of the
/// window of the settings. A section that is off is not asked for.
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

    let summary = if traffic || status || performance {
        install
            .summary(http, window)
            .await
            .map_err(|f| refusal(&f))?
    } else {
        Value::Null
    };
    let origin_data = if origin {
        install
            .origin(http, window)
            .await
            .map_err(|f| refusal(&f))?
    } else {
        Value::Null
    };
    Ok(Envelope::success(json!({
        "options": {
            "title": settings.homepage_geo_metrikks_header,
            "titleToggle": settings.homepage_geo_metrikks_header_toggle,
            "window": window,
            "sections": {
                "traffic": traffic, "status": status,
                "performance": performance, "origin": origin,
            },
        },
        "summary": summary,
        "origin": origin_data,
    })))
}
