//! The `restore` command: puts the files and the database of a backup back.

use std::path::{Path, PathBuf};

use organizr_api::backup::{self, RestoreOptions};
use organizr_api::install_files;

use crate::serve::StorageArgs;

/// The options of `organizr restore`.
#[derive(Debug, clap::Args)]
pub struct Args {
    /// The backup: a zip file that Organizr made.
    #[arg(long)]
    from: PathBuf,

    /// Replace the database when one exists. Stop the server first.
    #[arg(long)]
    overwrite: bool,

    #[command(flatten)]
    storage: StorageArgs,
}

/// The file of a database URL for SQLite: `sqlite:/data/organizr.db?mode=rwc` names
/// `/data/organizr.db`. Another URL names no file.
fn sqlite_file(url: &str) -> Option<PathBuf> {
    let rest = url.strip_prefix("sqlite:")?;
    let path = rest.split('?').next().unwrap_or(rest);
    let path = path.strip_prefix("//").unwrap_or(path);
    (!path.is_empty() && path != ":memory:").then(|| PathBuf::from(path))
}

/// The file that the install keeps its database in, or nothing for an install on a
/// database server.
fn database_file(storage: &StorageArgs) -> Option<PathBuf> {
    // A database that the set-up wizard chose counts too (D-211). A file that cannot be
    // read names no database server, so the SQLite file of the data folder is meant.
    match storage.chosen_database_url().ok().flatten() {
        Some(url) => sqlite_file(&url),
        None => Some(storage.data_dir().join(backup::DATABASE_FILE)),
    }
}

/// Whether the restore put back a database URL that names a PostgreSQL user and no
/// password, as a backup holds it (D-253).
fn restored_url_needs_a_password(restored: &backup::Restored, data_dir: &Path) -> bool {
    restored.database_url
        && install_files::read_database_url(data_dir)
            .ok()
            .flatten()
            .is_some_and(|url| {
                url.starts_with("postgres") && install_files::without_password(&url) == url
            })
}

/// What the command prints after a restore.
fn report(
    restored: &backup::Restored,
    data_dir: &Path,
    keeps_a_file: bool,
    needs_a_password: bool,
) -> String {
    let mut lines = vec![
        "The restore is complete.".to_owned(),
        String::new(),
        format!(
            "The backup was made on {} by Organizr {}.",
            restored.manifest.created, restored.manifest.version
        ),
        format!(
            "{} files were written to {}.",
            restored.files,
            data_dir.display()
        ),
    ];
    lines.push(if restored.database {
        "The database was restored.".to_owned()
    } else if !restored.manifest.has_database {
        "The backup holds no database: its install uses PostgreSQL. Restore the database \
         with the tools of PostgreSQL."
            .to_owned()
    } else if keeps_a_file {
        "The database was not restored.".to_owned()
    } else {
        "The database of the backup was not restored, because this install does not keep \
         its database in a file."
            .to_owned()
    });
    if needs_a_password {
        lines.push(String::new());
        lines.push(format!(
            "The data folder got the database URL of the backup ({}), which a backup holds \
             without its password. Give the password with ORGANIZR_DATABASE_PASSWORD_FILE, \
             or set ORGANIZR_DATABASE_URL, before you start the server.",
            install_files::DATABASE_URL_FILE
        ));
    }
    lines.push(String::new());
    lines.push(
        "A backup never holds the key for the stored secrets. Make sure that the key of the \
         install that made the backup is in place before you start the server. Without it, \
         the stored passwords and tokens of other services cannot be read."
            .to_owned(),
    );
    lines.join("\n")
}

/// Runs the restore and prints what it did.
pub fn run(args: &Args) -> anyhow::Result<()> {
    let data_dir = args.storage.data_dir();
    let database_file = database_file(&args.storage);
    crate::serve::prepare_data_dir(data_dir)?;
    let options = RestoreOptions {
        data_dir,
        database_file: database_file.as_deref(),
        overwrite: args.overwrite,
    };
    let restored = backup::restore(&args.from, options)?;
    let needs_a_password = restored_url_needs_a_password(&restored, data_dir);
    println!(
        "{}",
        report(
            &restored,
            data_dir,
            database_file.is_some(),
            needs_a_password
        )
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{report, restored_url_needs_a_password, sqlite_file};
    use organizr_api::backup::{Manifest, Restored};
    use std::path::{Path, PathBuf};

    fn restored(database_url: bool) -> Restored {
        Restored {
            manifest: Manifest::new("1.2.3", "2026-12-26T10:00:00Z".to_owned(), false, false),
            files: 2,
            database: false,
            database_url,
        }
    }

    #[test]
    fn restored_database_url_without_a_password_is_told() {
        let data = tempfile::tempdir().expect("a folder");
        let url_file = data.path().join("database.url");

        std::fs::write(&url_file, "postgres://organizr@database/organizr\n").unwrap();
        assert!(restored_url_needs_a_password(&restored(true), data.path()));
        // A URL that the restore did not write, or one with a password, needs nothing.
        assert!(!restored_url_needs_a_password(
            &restored(false),
            data.path()
        ));
        std::fs::write(&url_file, "postgres://organizr:old@database/organizr\n").unwrap();
        assert!(!restored_url_needs_a_password(&restored(true), data.path()));

        let told = report(&restored(true), Path::new("/config"), false, true);
        assert!(told.contains("without its password"), "{told}");
        assert!(told.contains("ORGANIZR_DATABASE_PASSWORD_FILE"), "{told}");
        let quiet = report(&restored(true), Path::new("/config"), false, false);
        assert!(!quiet.contains("without its password"), "{quiet}");
    }

    #[test]
    fn only_a_url_for_a_sqlite_file_names_a_file() {
        let file = |url: &str| sqlite_file(url);
        assert_eq!(
            file("sqlite:/data/organizr.db"),
            Some(PathBuf::from("/data/organizr.db"))
        );
        assert_eq!(
            file("sqlite:///data/organizr.db?mode=rwc"),
            Some(PathBuf::from("/data/organizr.db"))
        );
        assert_eq!(
            file("sqlite:C:/data/organizr.db"),
            Some(PathBuf::from("C:/data/organizr.db"))
        );
        assert_eq!(file("sqlite::memory:"), None);
        assert_eq!(file("sqlite:"), None);
        assert_eq!(file("postgres://user:secret@host/organizr"), None);
    }
}
