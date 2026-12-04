//! The login back end `silo` (D-228), against a stand-in for Silo.

#![allow(
    clippy::expect_used,
    clippy::indexing_slicing,
    reason = "a test reads the answers it knows, and its helpers may panic"
)]

use axum::Router;
use axum::http::StatusCode;
use organizr_auth::password::{self, PasswordCheck};
use organizr_db::Database;
use organizr_domain::User;
use organizr_testkit::engines::on_each_engine;
use organizr_testkit::homepage_services;
use organizr_testkit::http::{Answer, As, call};
use organizr_testkit::{NO_LOGIN_LIMIT, installed_app_with, seed};
use serde_json::{Value, json};

async fn log_in(app: &Router, name: &str, password: &str) -> Answer {
    let body = json!({"username": name, "password": password});
    call(app, As::Guest, "POST", "/login", Some(body)).await
}

async fn user(database: &Database, name: &str) -> Option<User> {
    database
        .users()
        .find_by_username(name)
        .await
        .expect("the lookup works")
}

/// Stores an Organizr account of the default group.
async fn store_user(database: &Database, username: &str, email: &str) {
    let group = database
        .groups()
        .find_default()
        .await
        .expect("the lookup works")
        .expect("the install has a default group");
    database
        .users()
        .insert(organizr_domain::NewUser {
            username: username.to_owned(),
            email: Some(email.to_owned()),
            password_hash: password::hash("the organizr password").expect("hashed"),
            group: group.id,
            image: None,
            created_at: organizr_domain::Timestamp::from_unix_seconds(1_800_000_000),
        })
        .await
        .expect("the user can be stored");
}

fn backend_settings(url: &str, more: &[(&'static str, Value)]) -> Vec<(&'static str, Value)> {
    let mut settings = vec![
        ("authType", json!("external")),
        ("authBackend", json!("silo")),
        ("siloURL", json!(url)),
        ("loginAttempts", json!(NO_LOGIN_LIMIT)),
    ];
    settings.extend(more.iter().cloned());
    settings
}

#[tokio::test]
async fn silo_login_makes_an_account_with_the_typed_name_and_the_mail_of_silo() {
    on_each_engine(async |database| {
        seed::installed(database).await;
        let server = homepage_services::silo().await;
        let app = installed_app_with(database, &backend_settings(&server.url(), &[]));

        let answer = log_in(&app, "Robin", "robin-silo-password").await;
        assert_eq!(answer.status, StatusCode::OK, "{}", answer.body);
        let robin = user(database, "robin").await.expect("the account was made");
        assert_eq!(robin.email.as_deref(), Some("robin@example.com"));
        assert!(matches!(
            password::verify("robin-silo-password", &robin.password_hash),
            PasswordCheck::Correct { .. }
        ));
        // The session that the check opened was ended at once.
        let paths: Vec<String> = server.seen().into_iter().map(|seen| seen.path).collect();
        assert_eq!(paths, ["/api/v2/auth/login", "/api/v2/auth/logout"]);
        assert_eq!(
            server.seen()[1].header("authorization"),
            Some("Bearer silo-access-robin")
        );

        let wrong = log_in(&app, "robin", "wrong").await;
        assert_eq!(wrong.status, StatusCode::UNAUTHORIZED);
    })
    .await;
}

#[tokio::test]
async fn silo_login_counts_only_when_silo_answers_and_ends_its_session() {
    on_each_engine(async |database| {
        seed::installed(database).await;
        let server = homepage_services::silo().await;
        let app = installed_app_with(database, &backend_settings(&server.url(), &[]));

        // Silo takes the login, but its session cannot be ended.
        let sticky = log_in(&app, "sticky", "sticky-silo-password").await;
        assert_eq!(sticky.status, StatusCode::UNAUTHORIZED, "{}", sticky.body);
        // Silo is busy.
        let busy = log_in(&app, "busy", "busy-silo-password").await;
        assert_eq!(busy.status, StatusCode::UNAUTHORIZED, "{}", busy.body);
        assert!(user(database, "sticky").await.is_none());
        assert!(user(database, "busy").await.is_none());

        // An address that is no server is a refusal too.
        let nowhere = installed_app_with(database, &backend_settings("http://127.0.0.1:9", &[]));
        let answer = log_in(&nowhere, "robin", "robin-silo-password").await;
        assert_eq!(answer.status, StatusCode::UNAUTHORIZED);
    })
    .await;
}

#[tokio::test]
async fn only_an_administrator_of_silo_opens_the_organizr_admin_account() {
    on_each_engine(async |database| {
        seed::installed(database).await;
        let server = homepage_services::silo().await;
        let app = installed_app_with(database, &backend_settings(&server.url(), &[]));

        // Someone signed up at Silo with the name of the Organizr Admin.
        let impostor = log_in(&app, seed::ADMIN_NAME, "impostor-silo-password").await;
        assert_eq!(
            impostor.status,
            StatusCode::UNAUTHORIZED,
            "{}",
            impostor.body
        );

        let admin = log_in(&app, seed::ADMIN_NAME, "real-admin-silo-password").await;
        assert_eq!(admin.status, StatusCode::OK, "{}", admin.body);
    })
    .await;
}

#[tokio::test]
async fn a_temporary_silo_password_does_not_log_in() {
    on_each_engine(async |database| {
        seed::installed(database).await;
        let server = homepage_services::silo().await;
        let app = installed_app_with(database, &backend_settings(&server.url(), &[]));

        let answer = log_in(&app, "temp", "temp-silo-password").await;
        assert_eq!(answer.status, StatusCode::UNAUTHORIZED, "{}", answer.body);
        assert!(user(database, "temp").await.is_none());
        // Its session was still ended.
        let paths: Vec<String> = server.seen().into_iter().map(|seen| seen.path).collect();
        assert_eq!(paths, ["/api/v2/auth/login", "/api/v2/auth/logout"]);
    })
    .await;
}

#[tokio::test]
async fn a_silo_login_with_an_email_address_does_not_count() {
    on_each_engine(async |database| {
        seed::installed(database).await;
        // Alice has, in Organizr, the address that robin has at Silo.
        store_user(database, "alice", "robin@example.com").await;
        let server = homepage_services::silo().await;
        let app = installed_app_with(database, &backend_settings(&server.url(), &[]));

        // Silo takes robin's address and password, but the account is robin's, not the one
        // that Organizr would find by that address.
        let answer = log_in(&app, "robin@example.com", "robin-silo-password").await;
        assert_eq!(answer.status, StatusCode::UNAUTHORIZED, "{}", answer.body);
        let alice = user(database, "alice").await.expect("alice is there");
        assert!(matches!(
            password::verify("the organizr password", &alice.password_hash),
            PasswordCheck::Correct { .. }
        ));
    })
    .await;
}

#[tokio::test]
async fn a_silo_name_that_is_the_address_of_another_account_does_not_open_it() {
    on_each_engine(async |database| {
        seed::installed(database).await;
        store_user(database, "dave", "carol@example.com").await;
        let server = homepage_services::silo().await;
        let app = installed_app_with(database, &backend_settings(&server.url(), &[]));

        let answer = log_in(&app, "carol@example.com", "carol-silo-password").await;
        assert_eq!(answer.status, StatusCode::UNAUTHORIZED, "{}", answer.body);
        let dave = user(database, "dave").await.expect("dave is there");
        assert!(matches!(
            password::verify("the organizr password", &dave.password_hash),
            PasswordCheck::Correct { .. }
        ));
    })
    .await;
}
