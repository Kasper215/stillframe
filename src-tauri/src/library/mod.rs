use std::path::Path;

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnimeTitle {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub alternative_titles: Vec<String>,
    pub poster_url: Option<String>,
    pub synopsis: Option<String>,
    pub year: Option<i32>,
    #[serde(default)]
    pub genres: Vec<String>,
    pub episode_count: Option<u32>,
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackProgress {
    pub episode_id: String,
    pub position_seconds: f64,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryEntry {
    pub title: AnimeTitle,
    pub status: String,
    pub watched_episode_ids: Vec<String>,
    pub playback: Option<PlaybackProgress>,
    pub updated_at: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryBackup {
    pub version: u32,
    pub entries: Vec<LibraryEntry>,
}

pub struct LibraryStore {
    connection: Connection,
}

impl LibraryStore {
    pub fn open(path: impl AsRef<Path>) -> Result<Self, String> {
        if let Some(parent) = path.as_ref().parent() {
            std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
        }
        let connection = Connection::open(path).map_err(|error| error.to_string())?;
        connection
            .execute_batch(
                "PRAGMA journal_mode = WAL;
                 PRAGMA foreign_keys = ON;
                 CREATE TABLE IF NOT EXISTS library_entries (
                     title_id TEXT PRIMARY KEY NOT NULL,
                     title_json TEXT NOT NULL,
                     status TEXT NOT NULL CHECK(status IN ('watching','completed','planned','paused','dropped')),
                     updated_at TEXT NOT NULL
                 );
                 CREATE TABLE IF NOT EXISTS watched_episodes (
                     title_id TEXT NOT NULL REFERENCES library_entries(title_id) ON DELETE CASCADE,
                     episode_id TEXT NOT NULL,
                     PRIMARY KEY(title_id, episode_id)
                 );
                 CREATE TABLE IF NOT EXISTS playback_progress (
                     title_id TEXT PRIMARY KEY NOT NULL REFERENCES library_entries(title_id) ON DELETE CASCADE,
                     episode_id TEXT NOT NULL,
                     position_seconds REAL NOT NULL CHECK(position_seconds >= 0),
                     updated_at TEXT NOT NULL
                 );",
            )
            .map_err(|error| error.to_string())?;
        Ok(Self { connection })
    }

    pub fn list(&self) -> Result<Vec<LibraryEntry>, String> {
        let mut statement = self.connection
            .prepare("SELECT title_id, title_json, status, updated_at FROM library_entries ORDER BY updated_at DESC")
            .map_err(|error| error.to_string())?;
        let rows = statement.query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?, row.get::<_, String>(2)?, row.get::<_, String>(3)?))
        }).map_err(|error| error.to_string())?;
        let mut entries = Vec::new();
        for row in rows {
            let (id, title_json, status, updated_at) = row.map_err(|error| error.to_string())?;
            let title: AnimeTitle = serde_json::from_str(&title_json).map_err(|error| error.to_string())?;
            entries.push(self.get_entry(&id, title, status, updated_at)?);
        }
        Ok(entries)
    }

    pub fn save_title(&self, title: &AnimeTitle, status: &str, updated_at: &str) -> Result<(), String> {
        validate_status(status)?;
        let json = serde_json::to_string(title).map_err(|error| error.to_string())?;
        self.connection.execute(
            "INSERT INTO library_entries(title_id,title_json,status,updated_at) VALUES(?1,?2,?3,?4)
             ON CONFLICT(title_id) DO UPDATE SET title_json=excluded.title_json,status=excluded.status,updated_at=excluded.updated_at",
            params![title.id, json, status, updated_at],
        ).map_err(|error| error.to_string())?;
        Ok(())
    }

    pub fn set_episode_watched(&self, title_id: &str, episode_id: &str, watched: bool, updated_at: &str) -> Result<(), String> {
        if watched {
            self.connection.execute(
                "INSERT OR IGNORE INTO watched_episodes(title_id,episode_id) VALUES(?1,?2)",
                params![title_id, episode_id],
            ).map_err(|error| error.to_string())?;
        } else {
            self.connection.execute(
                "DELETE FROM watched_episodes WHERE title_id=?1 AND episode_id=?2",
                params![title_id, episode_id],
            ).map_err(|error| error.to_string())?;
        }
        self.connection.execute("UPDATE library_entries SET updated_at=?2 WHERE title_id=?1", params![title_id, updated_at])
            .map_err(|error| error.to_string())?;
        Ok(())
    }

    pub fn save_playback(&self, title_id: &str, episode_id: &str, position_seconds: f64, updated_at: &str) -> Result<(), String> {
        if !position_seconds.is_finite() || position_seconds < 0.0 { return Err("Playback position must be non-negative".into()); }
        self.connection.execute(
            "INSERT INTO playback_progress(title_id,episode_id,position_seconds,updated_at) VALUES(?1,?2,?3,?4)
             ON CONFLICT(title_id) DO UPDATE SET episode_id=excluded.episode_id,position_seconds=excluded.position_seconds,updated_at=excluded.updated_at",
            params![title_id, episode_id, position_seconds, updated_at],
        ).map_err(|error| error.to_string())?;
        Ok(())
    }

    pub fn export_json(&self) -> Result<String, String> {
        serde_json::to_string_pretty(&LibraryBackup { version: 1, entries: self.list()? }).map_err(|error| error.to_string())
    }

    /// Imports only records that are not already present. Repeated imports are idempotent.
    pub fn import_json(&self, json: &str) -> Result<usize, String> {
        let backup: LibraryBackup = serde_json::from_str(json).map_err(|error| error.to_string())?;
        if backup.version != 1 { return Err(format!("Unsupported backup version {}", backup.version)); }
        let tx = self.connection.unchecked_transaction().map_err(|error| error.to_string())?;
        let mut inserted = 0;
        for entry in backup.entries {
            validate_status(&entry.status)?;
            let payload = serde_json::to_string(&entry.title).map_err(|error| error.to_string())?;
            let changed = tx.execute(
                "INSERT OR IGNORE INTO library_entries(title_id,title_json,status,updated_at) VALUES(?1,?2,?3,?4)",
                params![entry.title.id, payload, entry.status, entry.updated_at],
            ).map_err(|error| error.to_string())?;
            if changed == 0 { continue; }
            inserted += 1;
            for episode_id in entry.watched_episode_ids {
                tx.execute("INSERT OR IGNORE INTO watched_episodes(title_id,episode_id) VALUES(?1,?2)", params![entry.title.id, episode_id])
                    .map_err(|error| error.to_string())?;
            }
            if let Some(progress) = entry.playback {
                tx.execute("INSERT OR IGNORE INTO playback_progress(title_id,episode_id,position_seconds,updated_at) VALUES(?1,?2,?3,?4)",
                    params![entry.title.id, progress.episode_id, progress.position_seconds, progress.updated_at])
                    .map_err(|error| error.to_string())?;
            }
        }
        tx.commit().map_err(|error| error.to_string())?;
        Ok(inserted)
    }

    fn get_entry(&self, id: &str, title: AnimeTitle, status: String, updated_at: String) -> Result<LibraryEntry, String> {
        let mut statement = self.connection.prepare("SELECT episode_id FROM watched_episodes WHERE title_id=?1 ORDER BY episode_id")
            .map_err(|error| error.to_string())?;
        let watched_episode_ids = statement.query_map([id], |row| row.get::<_, String>(0))
            .map_err(|error| error.to_string())?.collect::<Result<Vec<_>, _>>().map_err(|error| error.to_string())?;
        let playback = self.connection.query_row(
            "SELECT episode_id,position_seconds,updated_at FROM playback_progress WHERE title_id=?1", [id],
            |row| Ok(PlaybackProgress { episode_id: row.get(0)?, position_seconds: row.get(1)?, updated_at: row.get(2)? }),
        ).optional().map_err(|error| error.to_string())?;
        Ok(LibraryEntry { title, status, watched_episode_ids, playback, updated_at })
    }
}

fn validate_status(status: &str) -> Result<(), String> {
    match status { "watching" | "completed" | "planned" | "paused" | "dropped" => Ok(()), _ => Err(format!("Invalid library status: {status}")) }
}
