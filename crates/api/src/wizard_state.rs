//! What the set-up wizard keeps between its requests (D-211): the restart that a new
//! database needs, the backup of PHP Organizr that was uploaded, and the token for the
//! download of the key after an import.

use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use tokio::sync::{Mutex, Notify};

/// The request to stop the server, so that it starts again on the database that the
/// wizard chose. The server waits for it next to the signals of the operating system.
#[derive(Debug, Default)]
pub struct Restart {
    notify: Notify,
    requested: AtomicBool,
}

impl Restart {
    /// Asks the server to stop and start again.
    pub fn request(&self) {
        self.requested.store(true, Ordering::SeqCst);
        self.notify.notify_waiters();
        // A waiter that comes later gets the permit.
        self.notify.notify_one();
    }

    /// Whether a restart was asked for.
    pub fn is_requested(&self) -> bool {
        self.requested.load(Ordering::SeqCst)
    }

    /// Waits until a restart is asked for.
    pub async fn wait(&self) {
        if self.is_requested() {
            return;
        }
        self.notify.notified().await;
    }
}

/// A backup of PHP Organizr that was uploaded and unpacked.
#[derive(Debug, Clone)]
pub struct UploadedBackup {
    /// The folder that holds the unpacked backup laid out as a PHP install.
    pub root: PathBuf,
    /// The SQLite database of the PHP install.
    pub database_file: PathBuf,
}

/// The work of the wizard that lasts across requests.
#[derive(Debug, Default)]
pub struct WizardWork {
    pub(crate) restart: Arc<Restart>,
    /// Whether `ORGANIZR_DATABASE_URL` or `ORGANIZR_DATABASE_URL_FILE` chose the database, so the wizard cannot.
    pub(crate) database_from_environment: AtomicBool,
    /// The backup that the next import reads. One at a time: the lock also keeps two
    /// uploads or imports from running at once.
    pub(crate) upload: Mutex<Option<UploadedBackup>>,
    /// The token for the download of the key file, after an import. It lasts until the
    /// first login or a restart.
    pub(crate) key_token: std::sync::Mutex<Option<String>>,
}

impl WizardWork {
    /// Keeps the token for the download of the key file.
    pub(crate) fn set_key_token(&self, token: &str) {
        if let Ok(mut kept) = self.key_token.lock() {
            *kept = Some(token.to_owned());
        }
    }

    /// Whether `token` is the token for the download of the key file. The comparison
    /// takes the same time for every wrong token of the same length.
    pub(crate) fn key_token_matches(&self, token: &str) -> bool {
        use subtle::ConstantTimeEq as _;
        let Ok(kept) = self.key_token.lock() else {
            return false;
        };
        kept.as_deref().is_some_and(|kept| {
            !token.is_empty() && bool::from(kept.as_bytes().ct_eq(token.as_bytes()))
        })
    }

    /// Ends the download of the key file: at the first login after the import.
    pub(crate) fn forget_key_token(&self) {
        if let Ok(mut kept) = self.key_token.lock() {
            *kept = None;
        }
    }
}
