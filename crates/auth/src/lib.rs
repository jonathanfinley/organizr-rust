//! Authentication and authorization for Organizr: passwords, sessions, the API key, the second factor, login limits, registration, recovery, the set-up code, OpenID Connect and sealed secrets. The login backends and single sign-on live in `organizr-integrations`, and forward auth in `organizr-api`.

pub mod api_key;
pub mod external;
pub mod install;
pub mod login;
pub mod login_limit;
pub mod oidc;
pub mod password;
pub mod recovery;
pub mod registration;
pub mod secrets;
pub mod session;
mod session_token;
pub mod setup_code;
pub mod two_factor;

pub use session_token::{SessionToken, TokenError};
