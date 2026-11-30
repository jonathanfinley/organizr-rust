//! Unpacks a backup that PHP Organizr made with its Backup button (D-211), so that the
//! importer can read it as a PHP install.
//!
//! PHP's backup (`backupOrganizr` of `api/functions/backup-functions.php`) holds the SQLite
//! database at its top, named as the setting `dbName` (for example `orgdb.db`), and every
//! file of the folder `data` of the PHP application, without `data/cache` and the backups,
//! with paths below `data` (so `config/config.php`, `userTabs/...`). It holds a database
//! only when the install used SQLite.
//!
//! The unpacked backup is laid out as a PHP application: the files under `<root>/data`,
//! and the database next to them as `<root>/<name>`, which the import names itself, since
//! the place in `config.php` is the one of the old server.

use std::fs::File;
use std::io::{self, Read};
use std::path::{Path, PathBuf};

use zip::ZipArchive;

use crate::wizard_state::UploadedBackup;

/// The largest backup that the wizard takes: 500 MiB.
pub const LARGEST_UPLOAD: u64 = 500 << 20;

/// What all the files of a backup may hold together when unpacked: 4 GiB.
const LARGEST_UNPACKED: u64 = 4 << 30;

/// The most entries a backup may have.
const MOST_ENTRIES: usize = 100_000;

/// The start of every SQLite database file.
const SQLITE_HEADER: &[u8; 16] = b"SQLite format 3\0";

/// The configuration file of PHP Organizr, below the folder `data`.
const CONFIG_FILE: &str = "config/config.php";

/// Why a backup cannot be used.
#[derive(Debug, thiserror::Error)]
pub enum BackupError {
    /// The file is no zip archive.
    #[error("this file is no zip archive. Upload the backup that PHP Organizr made")]
    NotAZip,
    /// The archive has no configuration of PHP Organizr.
    #[error(
        "this zip holds no config/config.php, so it is no backup of PHP Organizr. Make one in the old Organizr under Settings › System Settings › Backup"
    )]
    NoConfig,
    /// The archive has no SQLite database.
    #[error(
        "this backup holds no SQLite database. PHP Organizr puts its database into a backup only when it used SQLite; an install on MySQL cannot be moved"
    )]
    NoDatabase,
    /// The archive has more than one database and the configuration names none of them.
    #[error("this backup holds more than one database, and its config.php names none of them")]
    ManyDatabases,
    /// The archive is larger than the wizard takes, or unpacks to too much.
    #[error("{0}")]
    TooLarge(String),
    /// An entry cannot be read.
    #[error("the backup cannot be read: {0}")]
    Damaged(String),
    /// The folder of the backup cannot be written.
    #[error("the backup cannot be unpacked: {0}")]
    Io(#[from] io::Error),
}

fn damaged(error: impl std::fmt::Display) -> BackupError {
    BackupError::Damaged(error.to_string())
}

/// Unpacks the backup `archive` into the empty folder `root`.
pub fn unpack(archive: &Path, root: &Path) -> Result<UploadedBackup, BackupError> {
    let mut archive = ZipArchive::new(File::open(archive)?).map_err(|_| BackupError::NotAZip)?;
    if archive.len() > MOST_ENTRIES {
        return Err(BackupError::TooLarge(format!(
            "this backup has more than {MOST_ENTRIES} files"
        )));
    }
    // Every size is checked before anything is written.
    let mut total: u64 = 0;
    for index in 0..archive.len() {
        let entry = archive.by_index_raw(index).map_err(damaged)?;
        total = total.saturating_add(entry.size());
    }
    if total > LARGEST_UNPACKED {
        return Err(BackupError::TooLarge(
            "this backup unpacks to more than 4 GiB".to_owned(),
        ));
    }

    let data = root.join("data");
    let mut databases: Vec<PathBuf> = Vec::new();
    for index in 0..archive.len() {
        let mut entry = archive.by_index(index).map_err(damaged)?;
        // A name that leads out of the folder is not followed.
        let Some(relative) = entry.enclosed_name() else {
            continue;
        };
        if entry.is_dir() || relative.as_os_str().is_empty() {
            continue;
        }
        let at_the_top = relative.components().count() == 1;
        let target = data.join(&relative);
        if let Some(folder) = target.parent() {
            std::fs::create_dir_all(folder)?;
        }
        let size = entry.size();
        let mut file = File::create(&target)?;
        let written =
            io::copy(&mut (&mut entry).take(size.saturating_add(1)), &mut file).map_err(damaged)?;
        if written > size {
            return Err(damaged(format!(
                "{} holds more than the archive says",
                relative.display()
            )));
        }
        drop(file);
        if at_the_top && is_sqlite(&target)? {
            databases.push(target);
        }
    }

    let config = data.join(CONFIG_FILE);
    if !config.is_file() {
        return Err(BackupError::NoConfig);
    }
    let chosen = match databases.len() {
        0 => return Err(BackupError::NoDatabase),
        1 => databases.swap_remove(0),
        _ => {
            let named = database_name(&config)?;
            databases
                .into_iter()
                .find(|file| {
                    file.file_name().is_some_and(|name| {
                        Some(name.to_string_lossy().as_ref()) == named.as_deref()
                    })
                })
                .ok_or(BackupError::ManyDatabases)?
        }
    };
    // The database goes next to the folder `data`, out of the files that are copied.
    let name = chosen
        .file_name()
        .map_or_else(|| "organizr.db".into(), ToOwned::to_owned);
    let database_file = root.join(name);
    std::fs::rename(&chosen, &database_file)?;
    Ok(UploadedBackup {
        root: root.to_owned(),
        database_file,
    })
}

/// Whether `file` starts as an SQLite database does.
fn is_sqlite(file: &Path) -> io::Result<bool> {
    let mut start = [0_u8; 16];
    let mut handle = File::open(file)?;
    match handle.read_exact(&mut start) {
        Ok(()) => Ok(&start == SQLITE_HEADER),
        Err(error) if error.kind() == io::ErrorKind::UnexpectedEof => Ok(false),
        Err(error) => Err(error),
    }
}

/// The `dbName` that `config.php` names, as PHP writes it: `'dbName' => 'orgdb.db',`.
fn database_name(config: &Path) -> io::Result<Option<String>> {
    let text = std::fs::read_to_string(config)?;
    Ok(text.lines().find_map(|line| {
        let rest = line.trim().strip_prefix("'dbName'")?;
        let rest = rest.trim_start().strip_prefix("=>")?.trim_start();
        let quote = rest
            .chars()
            .next()
            .filter(|quote| matches!(quote, '\'' | '"'))?;
        let rest = &rest[quote.len_utf8()..];
        Some(rest[..rest.find(quote)?].to_owned())
    }))
}

#[cfg(test)]
mod tests {
    use std::io::Write as _;

    use zip::write::SimpleFileOptions;

    use super::*;

    const CONFIG: &str = "<?php\nreturn array(\n\t'dbName' => 'orgdb.db',\n);\n";

    fn sqlite() -> Vec<u8> {
        let mut bytes = SQLITE_HEADER.to_vec();
        bytes.extend_from_slice(&[0; 100]);
        bytes
    }

    fn zip_of(entries: &[(&str, &[u8])]) -> (tempfile::TempDir, PathBuf) {
        let folder = tempfile::tempdir().expect("a temporary folder can be made");
        let file = folder.path().join("backup.zip");
        let mut writer = zip::ZipWriter::new(File::create(&file).expect("writable"));
        for (name, content) in entries {
            writer
                .start_file(*name, SimpleFileOptions::default())
                .expect("an entry can start");
            writer.write_all(content).expect("an entry can be written");
        }
        writer.finish().expect("the archive can be closed");
        (folder, file)
    }

    #[test]
    fn backup_of_php_is_laid_out_as_an_install() {
        let database = sqlite();
        let (folder, file) = zip_of(&[
            ("orgdb.db", &database),
            ("config/config.php", CONFIG.as_bytes()),
            ("userTabs/logo.png", b"a picture"),
        ]);
        let root = folder.path().join("unpacked");
        let backup = unpack(&file, &root).expect("a backup of PHP");
        assert_eq!(backup.database_file, root.join("orgdb.db"));
        assert!(root.join("data/config/config.php").is_file());
        assert!(root.join("data/userTabs/logo.png").is_file());
        assert!(!root.join("data/orgdb.db").exists());
    }

    #[test]
    fn config_names_the_database_among_several() {
        let database = sqlite();
        let (folder, file) = zip_of(&[
            ("old.db", &database),
            ("orgdb.db", &database),
            ("config/config.php", CONFIG.as_bytes()),
        ]);
        let backup = unpack(&file, &folder.path().join("unpacked")).expect("a backup of PHP");
        assert!(backup.database_file.ends_with("orgdb.db"));
    }

    #[test]
    fn what_is_no_backup_of_php_is_refused_with_its_reason() {
        let database = sqlite();
        let (folder, file) = zip_of(&[("orgdb.db", &database)]);
        assert!(matches!(
            unpack(&file, &folder.path().join("a")),
            Err(BackupError::NoConfig)
        ));
        let (folder, file) = zip_of(&[("config/config.php", CONFIG.as_bytes())]);
        assert!(matches!(
            unpack(&file, &folder.path().join("a")),
            Err(BackupError::NoDatabase)
        ));
        // A file at the top that is no SQLite database is no database.
        let (folder, file) = zip_of(&[
            ("orgdb.db", b"not a database"),
            ("config/config.php", CONFIG.as_bytes()),
        ]);
        assert!(matches!(
            unpack(&file, &folder.path().join("a")),
            Err(BackupError::NoDatabase)
        ));
        let folder = tempfile::tempdir().expect("a temporary folder can be made");
        let text = folder.path().join("backup.zip");
        std::fs::write(&text, "not a zip").expect("writable");
        assert!(matches!(
            unpack(&text, &folder.path().join("a")),
            Err(BackupError::NotAZip)
        ));
    }

    #[test]
    fn names_that_climb_out_are_not_followed() {
        let database = sqlite();
        let (folder, file) = zip_of(&[
            ("orgdb.db", &database),
            ("config/config.php", CONFIG.as_bytes()),
            ("../../outside.txt", b"no"),
        ]);
        let root = folder.path().join("deep/unpacked");
        unpack(&file, &root).expect("a backup of PHP");
        assert!(!folder.path().join("outside.txt").exists());
        assert!(!folder.path().join("deep/outside.txt").exists());
    }

    #[test]
    fn database_name_is_read_from_the_config() {
        let folder = tempfile::tempdir().expect("a temporary folder can be made");
        let config = folder.path().join("config.php");
        std::fs::write(&config, CONFIG).expect("writable");
        assert_eq!(
            database_name(&config).expect("readable").as_deref(),
            Some("orgdb.db")
        );
        std::fs::write(&config, "<?php return array();").expect("writable");
        assert_eq!(database_name(&config).expect("readable"), None);
    }
}
