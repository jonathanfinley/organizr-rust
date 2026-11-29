//! The weather and air item of the homepage, against a stand-in for Open-Meteo.

#![allow(
    clippy::expect_used,
    clippy::indexing_slicing,
    clippy::panic,
    reason = "helper functions of a test file may panic; the lint settings only exempt test functions"
)]

use axum::Router;
use axum::http::StatusCode;
use organizr_api::router;
use organizr_db::Database;
use organizr_testkit::engines::on_each_engine;
use organizr_testkit::homepage_services;
use organizr_testkit::http::{As, call};
use organizr_testkit::{installed_settings, seed, state_with};
use serde_json::{Value, json};

fn app(database: &Database, api: &str, changed: &[(&'static str, Value)]) -> Router {
    let mut settings = vec![
        ("homepageWeatherAndAirEnabled", json!(true)),
        ("homepageWeatherAndAirAuth", json!("999")),
        ("homepageWeatherAndAirLatitude", json!("52.52")),
        ("homepageWeatherAndAirLongitude", json!("-13.4")),
        ("homepageWeatherAndAirUnits", json!("metric")),
        ("homepageWeatherAndAirPlace", json!("Berlin, Germany")),
        ("homepageWeatherAndAirAqiScale", json!("european")),
    ];
    settings.extend(changed.iter().cloned());
    let state = state_with(database, installed_settings(&settings)).with_open_meteo(api);
    router(state).expect("the route table is valid")
}

const PATH: &str = "/homepage/weather/data";

fn weather_on() -> (&'static str, Value) {
    ("homepageWeatherAndAirWeatherEnabled", json!(true))
}

fn pollen_on() -> (&'static str, Value) {
    ("homepageWeatherAndAirPollenEnabled", json!(true))
}

#[tokio::test]
async fn the_parts_that_are_switched_on_come_from_open_meteo() {
    on_each_engine(async |database| {
        seed::installed(database).await;
        let service = homepage_services::open_meteo().await;

        // No part is switched on: the service is not asked.
        let none = app(database, &service.url(), &[]);
        let answer = call(&none, As::Guest, "GET", PATH, None).await;
        assert_eq!(answer.status, StatusCode::OK, "{}", answer.body);
        assert_eq!(
            answer.data(),
            json!({"content": {
                "place": "Berlin, Germany",
                "aqiScale": "european",
                "weather": false,
                "air": false,
                "pollen": false,
            }})
        );
        assert_eq!(service.seen().len(), 0);

        let all = app(
            database,
            &service.url(),
            &[
                weather_on(),
                ("homepageWeatherAndAirAirQualityEnabled", json!(true)),
                pollen_on(),
            ],
        );
        let answer = call(&all, As::Guest, "GET", PATH, None).await;
        assert_eq!(answer.status, StatusCode::OK, "{}", answer.body);
        let content = &answer.data()["content"];
        assert_eq!(content["weather"]["now"]["temperature"], 7.5, "{content}");
        assert_eq!(content["air"]["usAqi"], 67);
        assert_eq!(content["pollen"][0]["kind"], "alder");

        let asked: Vec<String> = service.seen().into_iter().map(|seen| seen.path).collect();
        assert_eq!(asked.len(), 3, "{asked:?}");
        assert!(asked[0].starts_with("/v1/forecast?"), "{asked:?}");
        assert!(asked[1].starts_with("/v1/air-quality?"), "{asked:?}");
        assert!(asked[2].starts_with("/v1/air-quality?"), "{asked:?}");
        assert_eq!(
            call(&all, As::Guest, "GET", "/homepage/items", None)
                .await
                .data(),
            json!([{
                "key": "homepageOrderWeatherAndAir",
                "kind": "weather",
                "id": "",
                "options": {"title": ""},
            }])
        );
    })
    .await;
}

#[tokio::test]
async fn imperial_asks_for_fahrenheit_and_mph() {
    on_each_engine(async |database| {
        seed::installed(database).await;
        let service = homepage_services::open_meteo().await;
        let app = app(
            database,
            &service.url(),
            &[
                weather_on(),
                ("homepageWeatherAndAirUnits", json!("imperial")),
            ],
        );
        let answer = call(&app, As::Guest, "GET", PATH, None).await;
        assert_eq!(answer.status, StatusCode::OK, "{}", answer.body);
        let asked = service.seen();
        assert_eq!(asked.len(), 1);
        let path = &asked[0].path;
        assert!(path.contains("temperature_unit=fahrenheit"), "{path}");
        assert!(path.contains("wind_speed_unit=mph"), "{path}");
    })
    .await;
}

#[tokio::test]
async fn pollen_outside_europe_is_false() {
    on_each_engine(async |database| {
        seed::installed(database).await;
        let service = homepage_services::open_meteo().await;
        let app = app(
            database,
            &service.url(),
            &[
                pollen_on(),
                ("homepageWeatherAndAirLatitude", json!("40.7")),
            ],
        );
        let answer = call(&app, As::Guest, "GET", PATH, None).await;
        assert_eq!(answer.status, StatusCode::OK, "{}", answer.body);
        assert_eq!(answer.data()["content"]["pollen"], json!(false));
    })
    .await;
}

#[tokio::test]
async fn a_refused_place_leaves_the_part_false() {
    on_each_engine(async |database| {
        seed::installed(database).await;
        let service = homepage_services::open_meteo().await;
        let app = app(
            database,
            &service.url(),
            &[
                weather_on(),
                ("homepageWeatherAndAirLatitude", json!("0.0")),
            ],
        );
        let answer = call(&app, As::Guest, "GET", PATH, None).await;
        assert_eq!(answer.status, StatusCode::OK, "{}", answer.body);
        assert_eq!(answer.data()["content"]["weather"], json!(false));
    })
    .await;
}

#[tokio::test]
async fn a_second_call_comes_from_the_cache() {
    on_each_engine(async |database| {
        seed::installed(database).await;
        let service = homepage_services::open_meteo().await;
        let app = app(database, &service.url(), &[weather_on()]);
        let first = call(&app, As::Guest, "GET", PATH, None).await;
        let second = call(&app, As::Guest, "GET", PATH, None).await;
        assert_eq!(first.status, StatusCode::OK, "{}", first.body);
        assert_eq!(second.data(), first.data());
        assert_eq!(service.seen().len(), 1);
    })
    .await;
}

#[tokio::test]
async fn an_unreachable_service_names_no_address() {
    on_each_engine(async |database| {
        seed::installed(database).await;
        // Nothing listens at this address.
        let away = app(database, "http://127.0.0.1:1", &[weather_on()]);
        let answer = call(&away, As::Admin, "GET", PATH, None).await;
        assert_eq!(answer.status, StatusCode::INTERNAL_SERVER_ERROR);
        assert!(!answer.body.contains("open-meteo"), "{}", answer.body);
        assert!(!answer.body.contains("127.0.0.1"), "{}", answer.body);
    })
    .await;
}

#[tokio::test]
async fn without_a_place_the_service_is_not_asked() {
    on_each_engine(async |database| {
        seed::installed(database).await;
        let service = homepage_services::open_meteo().await;
        let nowhere = app(
            database,
            &service.url(),
            &[weather_on(), ("homepageWeatherAndAirLongitude", json!(""))],
        );
        let refused = call(&nowhere, As::Admin, "GET", PATH, None).await;
        assert_eq!(refused.status, StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(
            refused.message(),
            json!("homepageWeatherAndAirLongitude was not supplied")
        );
        assert_eq!(service.seen().len(), 0);
    })
    .await;
}
