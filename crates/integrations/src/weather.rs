//! Weather, air quality and pollen from Open-Meteo, which needs no API key.

use std::collections::HashMap;
use std::sync::{Arc, Mutex, PoisonError};
use std::time::{Duration, Instant};

use serde_json::{Value, json};

use crate::http::Outbound;

/// How long the API has to answer when the settings name no time.
const TIME_LIMIT: Duration = Duration::from_secs(30);

/// How long a good answer is kept.
const CACHE_LIFETIME: Duration = Duration::from_secs(600);

/// How many hours the item shows after the current one.
const HOURS_SHOWN: usize = 8;

/// The kinds of pollen, in the order the item lists them.
const POLLEN_KINDS: [&str; 6] = ["alder", "birch", "grass", "mugwort", "olive", "ragweed"];

/// The API cannot be reached, or it did not answer in time. The text names no address.
#[derive(Debug, thiserror::Error)]
#[error("the weather service cannot be reached: {0}")]
pub struct WeatherError(String);

/// The addresses of the three services of Open-Meteo.
#[derive(Debug, Clone)]
pub struct OpenMeteo {
    /// The address of the weather forecast.
    pub forecast: Arc<str>,
    /// The address of the air quality and pollen data.
    pub air: Arc<str>,
    /// The address of the search for places.
    pub geocoding: Arc<str>,
}

impl Default for OpenMeteo {
    fn default() -> Self {
        Self {
            forecast: "https://api.open-meteo.com/v1/forecast".into(),
            air: "https://air-quality-api.open-meteo.com/v1/air-quality".into(),
            geocoding: "https://geocoding-api.open-meteo.com/v1/search".into(),
        }
    }
}

impl OpenMeteo {
    /// All three services at one address, for a stand-in in a test.
    pub fn single(base: &str) -> Self {
        Self {
            forecast: base.into(),
            air: base.into(),
            geocoding: base.into(),
        }
    }
}

/// A place, and how its data is asked for.
#[derive(Debug, Clone, Copy)]
pub struct Place<'a> {
    /// The latitude, as text.
    pub latitude: &'a str,
    /// The longitude, as text.
    pub longitude: &'a str,
    /// `imperial` or `metric`.
    pub units: &'a str,
    /// How long the API has to answer.
    pub timeout: Option<Duration>,
}

/// The good answers of the last ten minutes, by the full address of the request.
#[derive(Debug, Default)]
pub struct Cache(Mutex<HashMap<String, (Instant, Value)>>);

impl Cache {
    /// The answer stored under the key, when it is younger than ten minutes at `now`.
    pub fn get_at(&self, key: &str, now: Instant) -> Option<Value> {
        let entries = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        let (stored, value) = entries.get(key)?;
        (now.saturating_duration_since(*stored) < CACHE_LIFETIME).then(|| value.clone())
    }

    /// Store an answer at `now`, and drop the entries that are too old.
    pub fn put_at(&self, key: String, value: Value, now: Instant) {
        let mut entries = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        entries.retain(|_, (stored, _)| now.saturating_duration_since(*stored) < CACHE_LIFETIME);
        entries.insert(key, (now, value));
    }
}

/// The weather of a place: the current values, the next hours and the next days.
pub async fn forecast(
    http: &Outbound,
    api: &OpenMeteo,
    cache: &Cache,
    place: Place<'_>,
) -> Result<Value, WeatherError> {
    let mut query = vec![
        ("latitude", place.latitude),
        ("longitude", place.longitude),
        (
            "current",
            "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day",
        ),
        (
            "hourly",
            "temperature_2m,weather_code,precipitation_probability,is_day",
        ),
        ("forecast_hours", "10"),
        (
            "daily",
            "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
        ),
        ("forecast_days", "5"),
        ("timezone", "auto"),
    ];
    if place.units == "imperial" {
        query.extend([
            ("temperature_unit", "fahrenheit"),
            ("wind_speed_unit", "mph"),
        ]);
    }
    fetch(
        http,
        cache,
        &api.forecast,
        &query,
        place.timeout,
        read_forecast,
    )
    .await
}

/// The air quality of a place at this moment.
pub async fn air(
    http: &Outbound,
    api: &OpenMeteo,
    cache: &Cache,
    place: Place<'_>,
) -> Result<Value, WeatherError> {
    let query = [
        ("latitude", place.latitude),
        ("longitude", place.longitude),
        (
            "current",
            "us_aqi,european_aqi,pm2_5,pm10,ozone,nitrogen_dioxide",
        ),
        ("timezone", "auto"),
    ];
    fetch(http, cache, &api.air, &query, place.timeout, read_air).await
}

/// The pollen of a place at this moment. `false` where Open-Meteo has no pollen data.
pub async fn pollen(
    http: &Outbound,
    api: &OpenMeteo,
    cache: &Cache,
    place: Place<'_>,
) -> Result<Value, WeatherError> {
    let query = [
        ("latitude", place.latitude),
        ("longitude", place.longitude),
        (
            "current",
            "alder_pollen,birch_pollen,grass_pollen,mugwort_pollen,olive_pollen,ragweed_pollen",
        ),
        ("timezone", "auto"),
    ];
    fetch(http, cache, &api.air, &query, place.timeout, read_pollen).await
}

/// The places whose name matches the text.
pub async fn search(
    http: &Outbound,
    api: &OpenMeteo,
    query: &str,
) -> Result<Vec<Value>, WeatherError> {
    let url = api.geocoding.as_ref();
    let response = http
        .client(url, false)
        .get(url)
        .query(&[
            ("name", query),
            ("count", "10"),
            ("language", "en"),
            ("format", "json"),
        ])
        .timeout(TIME_LIMIT)
        .send()
        .await
        .map_err(|error| WeatherError(error.without_url().to_string()))?;
    if !response.status().is_success() {
        tracing::warn!(status = %response.status(), "the place search was refused");
        return Ok(Vec::new());
    }
    Ok(response
        .json::<Value>()
        .await
        .map_or_default(|body| read_places(&body)))
}

/// Ask one service, or take the answer of the last ten minutes. `false` when Open-Meteo
/// refused the request or named an error; such an answer is not kept.
async fn fetch(
    http: &Outbound,
    cache: &Cache,
    url: &str,
    query: &[(&str, &str)],
    timeout: Option<Duration>,
    read: fn(&Value) -> Value,
) -> Result<Value, WeatherError> {
    let key = cache_key(url, query);
    if let Some(answer) = cache.get_at(&key, Instant::now()) {
        return Ok(answer);
    }
    let response = http
        .client(url, false)
        .get(url)
        .query(query)
        .timeout(timeout.unwrap_or(TIME_LIMIT))
        .send()
        .await
        .map_err(|error| WeatherError(error.without_url().to_string()))?;
    if !response.status().is_success() {
        tracing::warn!(status = %response.status(), "the weather service refused the request");
        return Ok(Value::Bool(false));
    }
    let Ok(body) = response.json::<Value>().await else {
        return Ok(Value::Bool(false));
    };
    if body.get("error").and_then(Value::as_bool) == Some(true) {
        let reason = body.get("reason").and_then(Value::as_str).unwrap_or("");
        tracing::warn!(reason, "the weather service named an error");
        return Ok(Value::Bool(false));
    }
    let answer = read(&body);
    cache.put_at(key, answer.clone(), Instant::now());
    Ok(answer)
}

/// The full address of a request, with its query.
fn cache_key(url: &str, query: &[(&str, &str)]) -> String {
    let pairs: Vec<String> = query.iter().map(|(k, v)| format!("{k}={v}")).collect();
    format!("{url}?{}", pairs.join("&"))
}

/// The value at `path` below `body`, or null.
fn at(body: &Value, path: &[&str]) -> Value {
    path.iter()
        .try_fold(body, |value, key| value.get(*key))
        .cloned()
        .unwrap_or(Value::Null)
}

/// The `index`th entry of the list `key` in `object`, or null.
fn nth(object: &Value, key: &str, index: usize) -> Value {
    object
        .get(key)
        .and_then(Value::as_array)
        .and_then(|list| list.get(index))
        .cloned()
        .unwrap_or(Value::Null)
}

/// How many entries the list `key` in `object` has.
fn length(object: &Value, key: &str) -> usize {
    object
        .get(key)
        .and_then(Value::as_array)
        .map_or(0, Vec::len)
}

/// The shape of the forecast that the homepage item reads.
pub fn read_forecast(body: &Value) -> Value {
    let current = body.get("current").unwrap_or(&Value::Null);
    let now_time = current.get("time").and_then(Value::as_str).unwrap_or("");
    let hourly = body.get("hourly").unwrap_or(&Value::Null);
    let daily = body.get("daily").unwrap_or(&Value::Null);
    let hours: Vec<Value> = (0..length(hourly, "time"))
        .filter(|&i| {
            nth(hourly, "time", i)
                .as_str()
                .is_some_and(|time| time > now_time)
        })
        .take(HOURS_SHOWN)
        .map(|i| {
            json!({
                "time": time_of_day(&nth(hourly, "time", i)),
                "temperature": nth(hourly, "temperature_2m", i),
                "code": nth(hourly, "weather_code", i),
                "isDay": nth(hourly, "is_day", i).as_i64() == Some(1),
                "precipitation": nth(hourly, "precipitation_probability", i),
            })
        })
        .collect();
    let days: Vec<Value> = (0..length(daily, "time"))
        .map(|i| {
            json!({
                "date": nth(daily, "time", i),
                "max": nth(daily, "temperature_2m_max", i),
                "min": nth(daily, "temperature_2m_min", i),
                "code": nth(daily, "weather_code", i),
                "precipitation": nth(daily, "precipitation_probability_max", i),
            })
        })
        .collect();
    json!({
        "units": {
            "temperature": at(body, &["current_units", "temperature_2m"]),
            "wind": wind_unit(at(body, &["current_units", "wind_speed_10m"])),
        },
        "now": {
            "time": time_of_day(&at(current, &["time"])),
            "temperature": at(current, &["temperature_2m"]),
            "feelsLike": at(current, &["apparent_temperature"]),
            "humidity": at(current, &["relative_humidity_2m"]),
            "wind": at(current, &["wind_speed_10m"]),
            "code": at(current, &["weather_code"]),
            "isDay": at(current, &["is_day"]).as_i64() == Some(1),
        },
        "hours": hours,
        "days": days,
    })
}

/// The unit of the wind speed. For `wind_speed_unit=mph`, Open-Meteo says `mp/h`.
fn wind_unit(unit: Value) -> Value {
    match unit.as_str() {
        Some("mp/h") => Value::from("mph"),
        _ => unit,
    }
}

/// The hour of a time like `2026-11-29T14:00`, as `14:00`. Other values stay as they are.
fn time_of_day(time: &Value) -> Value {
    match time.as_str().and_then(|text| text.split_once('T')) {
        Some((_, hour)) => Value::String(hour.to_owned()),
        None => time.clone(),
    }
}

/// The air quality values of the answer.
pub fn read_air(body: &Value) -> Value {
    json!({
        "usAqi": at(body, &["current", "us_aqi"]),
        "europeanAqi": at(body, &["current", "european_aqi"]),
        "pm2_5": at(body, &["current", "pm2_5"]),
        "pm10": at(body, &["current", "pm10"]),
        "ozone": at(body, &["current", "ozone"]),
        "nitrogenDioxide": at(body, &["current", "nitrogen_dioxide"]),
    })
}

/// The kinds of pollen that have a value, or `false` when none has.
pub fn read_pollen(body: &Value) -> Value {
    let found: Vec<Value> = POLLEN_KINDS
        .iter()
        .filter_map(|kind| {
            let value = body
                .get("current")?
                .get(format!("{kind}_pollen"))?
                .as_f64()?;
            Some(json!({ "kind": kind, "value": value }))
        })
        .collect();
    if found.is_empty() {
        Value::Bool(false)
    } else {
        Value::Array(found)
    }
}

/// The places of a search answer. An answer without `results` has none.
pub fn read_places(body: &Value) -> Vec<Value> {
    let text = |place: &Value, key: &str| {
        place
            .get(key)
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_owned()
    };
    body.get("results")
        .and_then(Value::as_array)
        .map_or_default(|places| {
            places
                .iter()
                .map(|place| {
                    let name = text(place, "name");
                    let admin1 = text(place, "admin1");
                    let country = text(place, "country");
                    let label = [&name, &admin1, &country]
                        .into_iter()
                        .enumerate()
                        .filter(|(i, part)| !(part.is_empty() || *i == 1 && **part == name))
                        .map(|(_, part)| part.as_str())
                        .collect::<Vec<_>>()
                        .join(", ");
                    json!({
                        "name": name,
                        "admin1": admin1,
                        "country": country,
                        "countryCode": text(place, "country_code"),
                        "latitude": at(place, &["latitude"]),
                        "longitude": at(place, &["longitude"]),
                        "timezone": text(place, "timezone"),
                        "label": label,
                    })
                })
                .collect()
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn forecast_keeps_eight_later_hours_and_the_units() {
        let times: Vec<String> = (13..23).map(|h| format!("2026-11-29T{h}:00")).collect();
        let body = json!({
            "current_units": {"temperature_2m": "°F", "wind_speed_10m": "mp/h"},
            "current": {"time": "2026-11-29T13:30", "temperature_2m": 50.0, "is_day": 1},
            "hourly": {
                "time": times,
                "temperature_2m": [1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0, 9.0, 10.0],
                "is_day": [1, 1, 1, 1, 1, 0, 0, 0, 0, 0],
            },
            "daily": {"time": ["2026-11-29"], "temperature_2m_max": [55.0]},
        });
        let read = read_forecast(&body);
        let hours = read["hours"].as_array().unwrap();
        assert_eq!(hours.len(), 8);
        assert_eq!(hours[0]["time"], "14:00");
        assert_eq!(hours[0]["temperature"], 2.0);
        assert_eq!(read["units"]["temperature"], "°F");
        assert_eq!(read["units"]["wind"], "mph");
        assert_eq!(wind_unit(json!("km/h")), "km/h");
        assert_eq!(read["now"]["isDay"], true);
        assert_eq!(read["days"][0]["max"], 55.0);
        assert_eq!(read_forecast(&json!({}))["hours"], json!([]));
    }

    #[test]
    fn pollen_outside_europe_is_false() {
        let none = json!({"current": {
            "alder_pollen": null, "birch_pollen": null, "grass_pollen": null,
            "mugwort_pollen": null, "olive_pollen": null, "ragweed_pollen": null,
        }});
        assert_eq!(read_pollen(&none), Value::Bool(false));
        let grass = json!({"current": {"alder_pollen": null, "grass_pollen": 12.0}});
        assert_eq!(
            read_pollen(&grass),
            json!([{"kind": "grass", "value": 12.0}])
        );
    }

    #[test]
    fn places_have_a_label_without_repeats() {
        let body = json!({"results": [
            {"name": "Berlin", "admin1": "Berlin", "country": "Germany", "latitude": 52.5},
        ]});
        let places = read_places(&body);
        assert_eq!(places[0]["label"], "Berlin, Germany");
        assert_eq!(places[0]["latitude"], 52.5);
        assert_eq!(read_places(&json!({})), Vec::<Value>::new());
    }

    #[test]
    fn air_reads_both_indexes() {
        let body = json!({"current": {"us_aqi": 53, "european_aqi": 29}});
        let read = read_air(&body);
        assert_eq!(read["usAqi"], 53);
        assert_eq!(read["europeanAqi"], 29);
    }

    #[test]
    fn the_cache_forgets_after_ten_minutes() {
        let cache = Cache::default();
        let start = Instant::now();
        cache.put_at("a".into(), json!(1), start);
        assert_eq!(
            cache.get_at("a", start + Duration::from_secs(599)),
            Some(json!(1))
        );
        assert_eq!(cache.get_at("a", start + Duration::from_secs(600)), None);
    }
}
