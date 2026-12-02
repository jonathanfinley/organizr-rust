//! The `GeoMetrikks` item of the homepage, against a stand-in for `GeoMetrikks`.

#![allow(
    clippy::expect_used,
    clippy::indexing_slicing,
    clippy::panic,
    reason = "helper functions of a test file may panic; the lint settings only exempt test functions"
)]

use axum::http::StatusCode;
use organizr_testkit::engines::on_each_engine;
use organizr_testkit::homepage_services::{self, GEOMETRIKKS_KEY};
use organizr_testkit::http::{As, call};
use organizr_testkit::{installed_app_with, seed};
use serde_json::{Value, json};

const DATA: &str = "/homepage/geometrikks/data";
const TEST: &str = "/test/geometrikks";

type Changed = Vec<(&'static str, Value)>;

fn settings(url: &str) -> Changed {
    vec![
        ("homepageGeoMetrikksEnabled", json!(true)),
        ("homepageGeoMetrikksAuth", json!("1")),
        ("geoMetrikksURL", json!(url)),
        ("geoMetrikksApiKey", json!(GEOMETRIKKS_KEY)),
    ]
}

/// The settings with other values for some of them.
fn with(mut settings: Changed, changes: &[(&'static str, Value)]) -> Changed {
    for (key, value) in changes {
        settings.retain(|(known, _)| known != key);
        settings.push((key, value.clone()));
    }
    settings
}

#[tokio::test]
async fn data_holds_the_four_sections() {
    on_each_engine(async |database| {
        seed::installed(database).await;
        let service = homepage_services::geometrikks().await;
        let app = installed_app_with(database, &settings(&service.url()));

        let answer = call(&app, As::Admin, "GET", DATA, None).await;
        assert_eq!(answer.status, StatusCode::OK, "{}", answer.body);
        let data = answer.data();
        assert_eq!(
            data["options"],
            json!({
                "title": "GeoMetrikks", "titleToggle": true, "window": "24h",
                "sections": {
                    "traffic": true, "status": true, "performance": true, "origin": true,
                    "instances": false, "ingestion": false, "crowdsec": false,
                },
            })
        );
        assert_eq!(data["health"], Value::Null);
        assert_eq!(data["summary"]["currentPeriod"]["totalRequests"], 4271);
        assert_eq!(data["summary"]["currentPeriod"]["uniqueIps"], 21);
        assert_eq!(data["summary"]["percentChanges"], Value::Null);
        assert_eq!(data["origin"]["totalRequests"], 4286);
        assert_eq!(data["origin"]["top"]["organization"], "Krypt Technologies");
        assert_eq!(data["origin"]["hosting"], 9);
        assert_eq!(data["origin"]["other"], 4277);

        let seen = service.seen();
        assert_eq!(seen.len(), 2);
        let expected = format!("Bearer {GEOMETRIKKS_KEY}");
        for request in &seen {
            assert_eq!(request.header("authorization"), Some(expected.as_str()));
            assert!(!request.path.contains(GEOMETRIKKS_KEY));
        }
        assert!(!answer.body.contains(GEOMETRIKKS_KEY));
    })
    .await;
}

#[tokio::test]
async fn sections_that_are_off_are_not_asked() {
    on_each_engine(async |database| {
        seed::installed(database).await;
        let service = homepage_services::geometrikks().await;
        let no_summary = with(
            settings(&service.url()),
            &[
                ("homepageGeoMetrikksTraffic", json!(false)),
                ("homepageGeoMetrikksStatus", json!(false)),
                ("homepageGeoMetrikksPerformance", json!(false)),
            ],
        );
        let app = installed_app_with(database, &no_summary);
        let answer = call(&app, As::Admin, "GET", DATA, None).await;
        assert_eq!(answer.status, StatusCode::OK, "{}", answer.body);
        assert_eq!(answer.data()["summary"], Value::Null);
        assert_eq!(answer.data()["origin"]["totalRequests"], 4286);
        let seen = service.seen();
        assert_eq!(seen.len(), 1);
        assert!(seen[0].path.starts_with("/api/v1/analytics/top-asns"));

        let none = with(no_summary, &[("homepageGeoMetrikksOrigin", json!(false))]);
        let app = installed_app_with(database, &none);
        let answer = call(&app, As::Admin, "GET", DATA, None).await;
        assert_eq!(answer.status, StatusCode::OK, "{}", answer.body);
        assert_eq!(answer.data()["summary"], Value::Null);
        assert_eq!(answer.data()["origin"], Value::Null);
        assert_eq!(service.seen().len(), 1, "no request for four sections off");
    })
    .await;
}

#[tokio::test]
async fn window_of_the_settings_is_sent() {
    on_each_engine(async |database| {
        seed::installed(database).await;
        let service = homepage_services::geometrikks().await;
        for (setting, sent) in [("7d", "7d"), ("bogus", "24h")] {
            let changed = with(
                settings(&service.url()),
                &[("homepageGeoMetrikksWindow", json!(setting))],
            );
            let app = installed_app_with(database, &changed);
            let before = service.seen().len();
            let answer = call(&app, As::Admin, "GET", DATA, None).await;
            assert_eq!(answer.status, StatusCode::OK, "{}", answer.body);
            assert_eq!(answer.data()["options"]["window"], sent);
            let seen = service.seen();
            assert_eq!(seen.len() - before, 2);
            for request in &seen[before..] {
                assert!(
                    request.path.contains(&format!("window={sent}")),
                    "{}",
                    request.path
                );
            }
        }
    })
    .await;
}

#[tokio::test]
async fn wrong_key_is_named_not_shown() {
    on_each_engine(async |database| {
        seed::installed(database).await;
        let service = homepage_services::geometrikks().await;
        let wrong = with(
            settings(&service.url()),
            &[("geoMetrikksApiKey", json!("gmk_made-up-wrong-key"))],
        );
        let app = installed_app_with(database, &wrong);
        let answer = call(&app, As::Admin, "GET", DATA, None).await;
        assert_eq!(answer.status, StatusCode::INTERNAL_SERVER_ERROR);
        assert_eq!(
            answer.message(),
            json!("GeoMetrikks refused the API key (wrong or revoked)")
        );
        assert!(!answer.body.contains("gmk_made-up-wrong-key"));
        assert!(!answer.body.contains(&service.url()));
    })
    .await;
}

#[tokio::test]
async fn unreachable_install_is_a_plain_error() {
    on_each_engine(async |database| {
        seed::installed(database).await;
        let closed = std::net::TcpListener::bind("127.0.0.1:0").expect("a free port");
        let url = format!("http://{}", closed.local_addr().expect("an address"));
        drop(closed);
        let app = installed_app_with(database, &settings(&url));
        let answer = call(&app, As::Admin, "GET", DATA, None).await;
        assert_eq!(answer.status, StatusCode::INTERNAL_SERVER_ERROR);
        assert!(
            answer
                .message()
                .as_str()
                .is_some_and(|text| text.starts_with("GeoMetrikks cannot be reached")),
            "{}",
            answer.body
        );
        let address = url.trim_start_matches("http://");
        assert!(!answer.body.contains(address), "{}", answer.body);
        assert!(!answer.body.contains(GEOMETRIKKS_KEY));
    })
    .await;
}

#[tokio::test]
async fn caller_without_the_level_is_refused() {
    on_each_engine(async |database| {
        seed::installed(database).await;
        let service = homepage_services::geometrikks().await;
        let app = installed_app_with(database, &settings(&service.url()));
        let user = seed::logged_in(database, &app, "Robin", 4).await;
        for who in [As::Guest, As::User(&user)] {
            let answer = call(&app, who, "GET", DATA, None).await;
            assert_eq!(answer.status, StatusCode::UNAUTHORIZED);
        }
        assert_eq!(service.seen().len(), 0);
    })
    .await;
}

#[tokio::test]
async fn connection_test_asks_for_the_summary_and_names_no_key() {
    on_each_engine(async |database| {
        seed::installed(database).await;
        let service = homepage_services::geometrikks().await;
        let url = service.url();
        let test = async |changed: &Changed| {
            call(
                &installed_app_with(database, changed),
                As::Admin,
                "POST",
                TEST,
                None,
            )
            .await
        };

        let answer = test(&settings(&url)).await;
        assert_eq!(answer.status, StatusCode::OK, "{}", answer.body);
        assert_eq!(
            answer.message(),
            json!("Connected to GeoMetrikks 0.27.0 with the read key \"Read-Only\"")
        );
        assert!(
            service.seen()[0]
                .path
                .starts_with("/api/v1/auth/connection")
        );
        assert_eq!(service.seen().len(), 1);

        let wrong = test(&with(
            settings(&url),
            &[("geoMetrikksApiKey", json!("a-wrong-key"))],
        ))
        .await;
        assert_eq!(wrong.status, StatusCode::INTERNAL_SERVER_ERROR);
        assert_eq!(
            wrong.message(),
            json!("Connection test failed: GeoMetrikks refused the API key (wrong or revoked)")
        );
        assert!(!wrong.body.contains("a-wrong-key"));
        assert!(!wrong.body.contains("127.0.0.1"));

        // A missing key is named before a request goes out.
        let seen = service.seen().len();
        let no_key = test(&with(settings(&url), &[("geoMetrikksApiKey", json!(""))])).await;
        assert_eq!(
            no_key.status,
            StatusCode::INTERNAL_SERVER_ERROR,
            "{}",
            no_key.body
        );
        assert_eq!(
            no_key.message(),
            json!("Connection test failed: No API key is set")
        );
        assert_eq!(service.seen().len(), seen);

        // A user of the item cannot run the test.
        let app = installed_app_with(database, &settings(&url));
        let user = seed::logged_in(database, &app, "uma", 4).await;
        let answer = call(&app, As::User(&user), "POST", TEST, None).await;
        assert_eq!(answer.status, StatusCode::UNAUTHORIZED);
        assert_eq!(
            call(&app, As::Guest, "POST", TEST, None).await.status,
            StatusCode::UNAUTHORIZED
        );
    })
    .await;
}

#[tokio::test]
async fn parts_fail_on_their_own() {
    on_each_engine(async |database| {
        seed::installed(database).await;
        let service = homepage_services::geometrikks_without_origin().await;
        let app = installed_app_with(database, &settings(&service.url()));
        let answer = call(&app, As::Admin, "GET", DATA, None).await;
        assert_eq!(answer.status, StatusCode::OK, "{}", answer.body);
        let data = answer.data();
        assert_eq!(data["summary"]["currentPeriod"]["totalRequests"], 4271);
        assert_eq!(
            data["origin"],
            json!({"error": "GeoMetrikks answered with status 500"})
        );
        assert_eq!(data["health"], Value::Null);
    })
    .await;
}

#[tokio::test]
async fn all_parts_failing_is_one_error() {
    on_each_engine(async |database| {
        seed::installed(database).await;
        let service = homepage_services::geometrikks().await;
        let wrong = with(
            settings(&service.url()),
            &[
                ("geoMetrikksApiKey", json!("gmk_made-up-wrong-key")),
                ("homepageGeoMetrikksInstances", json!(true)),
                ("homepageGeoMetrikksIngestion", json!(true)),
                ("homepageGeoMetrikksCrowdsec", json!(true)),
            ],
        );
        let app = installed_app_with(database, &wrong);
        let answer = call(&app, As::Admin, "GET", DATA, None).await;
        assert_eq!(answer.status, StatusCode::INTERNAL_SERVER_ERROR);
        assert_eq!(
            answer.message(),
            json!("GeoMetrikks refused the API key (wrong or revoked)")
        );
        assert!(!answer.body.contains("gmk_made-up-wrong-key"));
    })
    .await;
}

#[tokio::test]
async fn health_is_asked_only_when_a_new_section_is_on() {
    on_each_engine(async |database| {
        seed::installed(database).await;
        let service = homepage_services::geometrikks().await;
        let app = installed_app_with(database, &settings(&service.url()));
        let answer = call(&app, As::Admin, "GET", DATA, None).await;
        assert_eq!(answer.status, StatusCode::OK, "{}", answer.body);
        assert!(
            service
                .seen()
                .iter()
                .all(|request| !request.path.contains("integration/summary"))
        );

        let on = with(
            settings(&service.url()),
            &[
                ("homepageGeoMetrikksInstances", json!(true)),
                ("homepageGeoMetrikksWindow", json!("7d")),
            ],
        );
        let app = installed_app_with(database, &on);
        let before = service.seen().len();
        let answer = call(&app, As::Admin, "GET", DATA, None).await;
        assert_eq!(answer.status, StatusCode::OK, "{}", answer.body);
        assert_eq!(answer.data()["options"]["sections"]["instances"], true);
        let health: Vec<_> = service.seen()[before..]
            .iter()
            .filter(|request| request.path.contains("integration/summary"))
            .map(|request| request.path.clone())
            .collect();
        assert_eq!(health, ["/api/v1/integration/summary?window=7d"]);
        let data = answer.data();
        assert_eq!(data["health"]["instances"]["data"]["total"], 1);
        assert_eq!(data["health"]["ingestion"]["data"]["pendingRecords"], 14);
        assert_eq!(data["health"]["crowdsec"]["reason"], "disabled");
    })
    .await;
}

#[tokio::test]
async fn older_geometrikks_gets_the_version_note() {
    on_each_engine(async |database| {
        seed::installed(database).await;
        let service = homepage_services::geometrikks_older().await;
        let on = with(
            settings(&service.url()),
            &[("homepageGeoMetrikksCrowdsec", json!(true))],
        );
        let app = installed_app_with(database, &on);
        let answer = call(&app, As::Admin, "GET", DATA, None).await;
        assert_eq!(answer.status, StatusCode::OK, "{}", answer.body);
        let data = answer.data();
        assert_eq!(
            data["health"],
            json!({"error": "Needs GeoMetrikks 0.24 or later"})
        );
        assert_eq!(data["summary"]["currentPeriod"]["totalRequests"], 4271);
        assert_eq!(data["origin"]["totalRequests"], 4286);
    })
    .await;
}

#[tokio::test]
async fn empty_key_sends_nothing() {
    on_each_engine(async |database| {
        seed::installed(database).await;
        let service = homepage_services::geometrikks().await;
        let none = with(
            settings(&service.url()),
            &[("geoMetrikksApiKey", json!(""))],
        );
        let app = installed_app_with(database, &none);
        let answer = call(&app, As::Admin, "GET", DATA, None).await;
        assert_eq!(
            answer.status,
            StatusCode::INTERNAL_SERVER_ERROR,
            "{}",
            answer.body
        );
        assert_eq!(answer.message(), json!("No API key is set"));
        assert_eq!(service.seen().len(), 0);
    })
    .await;
}
