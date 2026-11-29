//! The weather and air item: weather, air quality and pollen for one place.

use axum::Extension;
use axum::extract::State;
use axum::http::StatusCode;
use organizr_integrations::http::time_limit;
use organizr_integrations::weather::{self, Place};
use serde_json::{Value, json};

use super::{Permissions, no_requests};
use crate::caller::Caller;
use crate::envelope::Envelope;
use crate::handlers::fields::Refusal;
use crate::state::AppState;

/// What must hold before a caller gets the item.
pub fn permissions() -> Permissions {
    Permissions {
        enabled: vec!["homepageWeatherAndAirEnabled".to_owned()],
        auth: vec!["homepageWeatherAndAirAuth".to_owned()],
        not_empty: vec![
            "homepageWeatherAndAirLatitude".to_owned(),
            "homepageWeatherAndAirLongitude".to_owned(),
        ],
    }
}

/// `GET /homepage/weather/data`: the place, the scale of the air quality index and the
/// kinds of data that are switched on, each as Open-Meteo gives it, or `false`. The air
/// and the pollen are two requests.
pub async fn data(
    State(state): State<AppState>,
    Extension(caller): Extension<Caller>,
) -> Result<Envelope<Value>, Refusal> {
    let settings = state.settings();
    permissions().check(&settings, &caller)?;
    let http = state.outbound().ok_or_else(no_requests)?;
    let place = Place {
        latitude: &settings.homepage_weather_and_air_latitude,
        longitude: &settings.homepage_weather_and_air_longitude,
        units: &settings.homepage_weather_and_air_units,
        timeout: time_limit(&settings.homepage_weather_and_air_refresh.to_string()),
    };
    let (api, cache) = (state.open_meteo(), state.weather_cache());
    let failed = |error: weather::WeatherError| {
        tracing::warn!(%error, "the weather could not be loaded");
        Refusal::Request(StatusCode::INTERNAL_SERVER_ERROR, error.to_string())
    };

    let off = Value::Bool(false);
    let weather = if settings.homepage_weather_and_air_weather_enabled {
        weather::forecast(http, api, cache, place)
            .await
            .map_err(failed)?
    } else {
        off.clone()
    };
    let air = if settings.homepage_weather_and_air_air_quality_enabled {
        weather::air(http, api, cache, place)
            .await
            .map_err(failed)?
    } else {
        off.clone()
    };
    let pollen = if settings.homepage_weather_and_air_pollen_enabled {
        weather::pollen(http, api, cache, place)
            .await
            .map_err(failed)?
    } else {
        off
    };
    Ok(Envelope::success(json!({
        "content": {
            "place": settings.homepage_weather_and_air_place,
            "aqiScale": settings.homepage_weather_and_air_aqi_scale,
            "weather": weather,
            "air": air,
            "pollen": pollen,
        },
    })))
}
