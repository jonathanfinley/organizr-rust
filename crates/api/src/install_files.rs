//! Files in the data folder that the set-up wizard writes before the install is set up
//! (D-211): the database that the wizard chose, and the set-up code, which must outlive
//! the restart that a new database needs.
//!
//! Both files are for the user that runs the server alone (mode `0600` on Unix), as the
//! key file is. The URL holds the password of the database, and the code opens the wizard.

use std::fmt::Write as _;
use std::fs::OpenOptions;
use std::io::{self, Write as _};
use std::path::{Path, PathBuf};

use organizr_auth::setup_code::SetupCode;

/// The file that holds the database URL that the set-up wizard chose. The variable
/// `ORGANIZR_DATABASE_URL` wins over it.
pub const DATABASE_URL_FILE: &str = "database.url";

/// The file that holds the set-up code until the install is set up.
pub const SETUP_CODE_FILE: &str = "setup.code";

/// The folder that holds a backup of PHP Organizr that was uploaded to the wizard, until it
/// is imported.
pub const UPLOAD_FOLDER: &str = "wizard-import";

/// The file of the database URL in the data folder `data_dir`.
pub fn database_url_file(data_dir: &Path) -> PathBuf {
    data_dir.join(DATABASE_URL_FILE)
}

/// The database URL that the set-up wizard stored, or nothing when there is none.
pub fn read_database_url(data_dir: &Path) -> io::Result<Option<String>> {
    match std::fs::read_to_string(database_url_file(data_dir)) {
        Ok(text) => {
            let url = text.trim();
            Ok((!url.is_empty()).then(|| url.to_owned()))
        }
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

/// `url` without the password after its user: `postgres://user:password@host/database`
/// becomes `postgres://user@host/database`. Another URL is given back as it is.
pub fn without_password(url: &str) -> String {
    let Some((scheme, rest)) = ["postgres://", "postgresql://"]
        .iter()
        .find_map(|scheme| url.strip_prefix(scheme).map(|rest| (*scheme, rest)))
    else {
        return url.to_owned();
    };
    let authority_end = rest.find(['/', '?', '#']).unwrap_or(rest.len());
    let (authority, tail) = rest.split_at(authority_end);
    match authority.rsplit_once('@') {
        Some((user_and_password, host)) => match user_and_password.split_once(':') {
            Some((user, _password)) => format!("{scheme}{user}@{host}{tail}"),
            None => url.to_owned(),
        },
        None => url.to_owned(),
    }
}

/// Each byte that is not a letter, a digit or `-._~` as `%XX`, as a URL needs it in a
/// user, a password or a database name.
pub fn url_encoded(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for byte in text.bytes() {
        if byte.is_ascii_alphanumeric() || b"-._~".contains(&byte) {
            out.push(char::from(byte));
        } else {
            let _ = write!(out, "%{byte:02X}");
        }
    }
    out
}

/// Writes `text` to `file` for its owner alone, replacing what was there. The text goes to
/// a new file first and then takes the place of the old one, so a crash leaves the old
/// file or the new one, never half of one.
pub fn write_private(file: &Path, text: &str) -> io::Result<()> {
    let mut partial = file.as_os_str().to_owned();
    partial.push(".new");
    let partial = PathBuf::from(partial);
    let _ = std::fs::remove_file(&partial);
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let written = options.open(&partial).and_then(|mut handle| {
        handle.write_all(text.as_bytes())?;
        handle.write_all(b"\n")?;
        handle.sync_all()
    });
    let result = written.and_then(|()| std::fs::rename(&partial, file));
    if result.is_err() {
        let _ = std::fs::remove_file(&partial);
    }
    result
}

/// Stores the database URL that the set-up wizard chose.
pub fn write_database_url(data_dir: &Path, url: &str) -> io::Result<()> {
    write_private(&database_url_file(data_dir), url)
}

/// Removes the database URL that the set-up wizard chose. A missing file is fine.
pub fn remove_database_url(data_dir: &Path) -> io::Result<()> {
    remove_if_there(&database_url_file(data_dir))
}

/// The set-up code of an install that is not set up: the one in the data folder, when a
/// valid one is there, else a new one, which is stored. A code that cannot be stored is
/// still used: it then lasts until the next start, as before (D-211).
pub fn setup_code(data_dir: &Path) -> Result<SetupCode, getrandom::Error> {
    let file = data_dir.join(SETUP_CODE_FILE);
    if let Some(code) = std::fs::read_to_string(&file)
        .ok()
        .and_then(|text| SetupCode::parse(text.trim()))
    {
        return Ok(code);
    }
    let code = SetupCode::generate()?;
    if let Err(error) = write_private(&file, &code.to_string()) {
        tracing::warn!(%error, file = %file.display(), "the set-up code cannot be kept for the next start");
    }
    Ok(code)
}

/// Removes the stored set-up code, once the install is set up.
pub fn forget_setup_code(data_dir: &Path) {
    let file = data_dir.join(SETUP_CODE_FILE);
    if let Err(error) = remove_if_there(&file) {
        tracing::warn!(%error, file = %file.display(), "the set-up code file cannot be removed");
    }
}

/// Removes a backup that was uploaded to the wizard. A missing folder is fine. The server
/// calls it at each start too, so an upload that was not imported does not stay.
pub fn clear_wizard_uploads(data_dir: &Path) {
    let folder = data_dir.join(UPLOAD_FOLDER);
    match std::fs::remove_dir_all(&folder) {
        Err(error) if error.kind() != io::ErrorKind::NotFound => {
            tracing::warn!(%error, folder = %folder.display(), "an uploaded backup cannot be removed");
        }
        _ => {}
    }
}

fn remove_if_there(file: &Path) -> io::Result<()> {
    match std::fs::remove_file(file) {
        Err(error) if error.kind() != io::ErrorKind::NotFound => Err(error),
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn password_is_taken_out_of_a_database_url() {
        assert_eq!(
            without_password("postgres://organizr:s3cr%40t@database:5432/organizr?sslmode=require"),
            "postgres://organizr@database:5432/organizr?sslmode=require"
        );
        assert_eq!(
            without_password("postgresql://organizr:x@database"),
            "postgresql://organizr@database"
        );
        // A URL without a password, and one that is no PostgreSQL URL, stay as they are.
        for url in [
            "postgres://organizr@database/organizr",
            "postgres://database/organizr",
            "sqlite:/config/organizr.db",
        ] {
            assert_eq!(without_password(url), url);
        }
    }

    #[test]
    fn database_url_is_written_read_and_removed() {
        let folder = tempfile::tempdir().expect("a temporary folder can be made");
        assert_eq!(read_database_url(folder.path()).expect("readable"), None);
        write_database_url(folder.path(), "postgres://a:b@db/organizr").expect("writable");
        assert_eq!(
            read_database_url(folder.path())
                .expect("readable")
                .as_deref(),
            Some("postgres://a:b@db/organizr")
        );
        write_database_url(folder.path(), "postgres://c:d@db/other").expect("writable");
        assert_eq!(
            read_database_url(folder.path())
                .expect("readable")
                .as_deref(),
            Some("postgres://c:d@db/other")
        );
        remove_database_url(folder.path()).expect("removable");
        remove_database_url(folder.path()).expect("a missing file is fine");
        assert_eq!(read_database_url(folder.path()).expect("readable"), None);
    }

    #[cfg(unix)]
    #[test]
    fn files_are_for_their_owner_only() {
        use std::os::unix::fs::PermissionsExt;
        let folder = tempfile::tempdir().expect("a temporary folder can be made");
        write_database_url(folder.path(), "postgres://a:b@db/organizr").expect("writable");
        let mode = std::fs::metadata(database_url_file(folder.path()))
            .expect("the file exists")
            .permissions()
            .mode();
        assert_eq!(mode & 0o777, 0o600);
    }

    #[test]
    fn setup_code_lasts_until_it_is_forgotten() {
        let folder = tempfile::tempdir().expect("a temporary folder can be made");
        let first = setup_code(folder.path()).expect("a code");
        let again = setup_code(folder.path()).expect("a code");
        assert_eq!(first.to_string(), again.to_string());
        forget_setup_code(folder.path());
        // A new start without the file makes a new code; a damaged file too.
        std::fs::write(folder.path().join(SETUP_CODE_FILE), "not a code").expect("writable");
        let other = setup_code(folder.path()).expect("a code");
        assert!(SetupCode::parse(&other.to_string()).is_some());
    }
}
