//! The database URL and password that files hold, such as Docker or Compose secrets
//! (`ORGANIZR_DATABASE_URL_FILE` and `ORGANIZR_DATABASE_PASSWORD_FILE`).
//!
//! The URL and the password are never put into an error or a log line.

use std::path::Path;

use anyhow::{Context, bail};
use organizr_api::install_files::url_encoded;

/// The database URL in `file`, without the spaces and line ends around it.
pub fn read_url_file(file: &Path) -> anyhow::Result<String> {
    let text = std::fs::read_to_string(file)
        .with_context(|| format!("cannot read the database URL file {}", file.display()))?;
    let url = text.trim();
    if url.is_empty() {
        bail!("the database URL file {} is empty", file.display());
    }
    Ok(url.to_owned())
}

/// The database password in `file`, without the line end after it. Spaces are kept: they
/// can be part of a password.
pub fn read_password_file(file: &Path) -> anyhow::Result<String> {
    let text = std::fs::read_to_string(file)
        .with_context(|| format!("cannot read the database password file {}", file.display()))?;
    let password = text.trim_end_matches(['\r', '\n']);
    if password.is_empty() {
        bail!("the database password file {} is empty", file.display());
    }
    Ok(password.to_owned())
}

/// `url` with `password` after its user, percent-encoded. The URL must name a PostgreSQL
/// database and a user, and hold no password of its own.
pub fn with_password(url: &str, password: &str) -> anyhow::Result<String> {
    let Some((scheme, rest)) = ["postgres://", "postgresql://"]
        .iter()
        .find_map(|scheme| url.strip_prefix(scheme).map(|rest| (*scheme, rest)))
    else {
        bail!("ORGANIZR_DATABASE_PASSWORD_FILE needs a PostgreSQL database URL (postgres://...)");
    };
    let authority_end = rest.find(['/', '?', '#']).unwrap_or(rest.len());
    let (authority, tail) = rest.split_at(authority_end);
    let Some((user, host)) = authority.rsplit_once('@') else {
        bail!(
            "ORGANIZR_DATABASE_PASSWORD_FILE needs a user in the database URL (postgres://user@host/database)"
        );
    };
    if user.contains(':') {
        bail!(
            "the database URL holds a password, and ORGANIZR_DATABASE_PASSWORD_FILE gives one too. Remove one of them"
        );
    }
    if user.is_empty() {
        bail!(
            "ORGANIZR_DATABASE_PASSWORD_FILE needs a user in the database URL (postgres://user@host/database)"
        );
    }
    Ok(format!(
        "{scheme}{user}:{}@{host}{tail}",
        url_encoded(password)
    ))
}

#[cfg(test)]
mod tests {
    use super::{read_password_file, read_url_file, with_password};

    fn folder() -> tempfile::TempDir {
        tempfile::tempdir().expect("a temporary folder")
    }

    #[test]
    fn url_file_gives_the_url_without_the_line_end() {
        let dir = folder();
        let file = dir.path().join("url");
        std::fs::write(&file, "postgres://organizr:secret@database:5432/organizr\n").unwrap();
        assert_eq!(
            read_url_file(&file).unwrap(),
            "postgres://organizr:secret@database:5432/organizr"
        );
    }

    #[test]
    fn url_file_that_is_missing_or_empty_stops_the_start_and_names_the_file() {
        let dir = folder();
        let missing = dir.path().join("missing");
        let error = read_url_file(&missing).unwrap_err().to_string();
        assert!(
            error.contains("cannot read the database URL file"),
            "{error}"
        );
        assert!(error.contains("missing"), "{error}");

        let empty = dir.path().join("empty");
        std::fs::write(&empty, " \n").unwrap();
        let error = read_url_file(&empty).unwrap_err().to_string();
        assert!(error.contains("is empty"), "{error}");
    }

    #[test]
    fn password_file_keeps_spaces_and_drops_only_the_line_end() {
        let dir = folder();
        let file = dir.path().join("password");
        std::fs::write(&file, " two words \r\n").unwrap();
        assert_eq!(read_password_file(&file).unwrap(), " two words ");
    }

    #[test]
    fn password_file_that_is_missing_or_empty_stops_the_start() {
        let dir = folder();
        let error = read_password_file(&dir.path().join("missing"))
            .unwrap_err()
            .to_string();
        assert!(
            error.contains("cannot read the database password file"),
            "{error}"
        );

        let empty = dir.path().join("empty");
        std::fs::write(&empty, "\n").unwrap();
        let error = read_password_file(&empty).unwrap_err().to_string();
        assert!(error.contains("is empty"), "{error}");
    }

    #[test]
    fn password_goes_after_the_user_percent_encoded() {
        assert_eq!(
            with_password("postgres://organizr@database:5432/organizr", "p@ss:w/rd 1").unwrap(),
            "postgres://organizr:p%40ss%3Aw%2Frd%201@database:5432/organizr"
        );
        assert_eq!(
            with_password(
                "postgresql://organizr@database/organizr?sslmode=require",
                "x"
            )
            .unwrap(),
            "postgresql://organizr:x@database/organizr?sslmode=require"
        );
        assert_eq!(
            with_password("postgres://organizr@database", "x").unwrap(),
            "postgres://organizr:x@database"
        );
    }

    #[test]
    fn password_needs_a_postgres_url_with_a_user_and_no_password() {
        let refused = |url: &str| {
            with_password(url, "secret-password")
                .unwrap_err()
                .to_string()
        };
        assert!(refused("sqlite:/config/organizr.db").contains("needs a PostgreSQL"));
        assert!(refused("postgres://database:5432/organizr").contains("needs a user"));
        assert!(refused("postgres://@database/organizr").contains("needs a user"));
        let twice = refused("postgres://organizr:old@database/organizr");
        assert!(twice.contains("holds a password"), "{twice}");
        // No error shows the password.
        for url in [
            "sqlite:x.db",
            "postgres://database/x",
            "postgres://organizr:old@database/x",
        ] {
            assert!(!refused(url).contains("secret-password"));
        }
    }
}
