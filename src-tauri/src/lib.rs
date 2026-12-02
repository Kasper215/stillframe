mod catalog;
mod library;

use std::sync::Mutex;

use library::LibraryStore;
use serde::Deserialize;
use tauri::Manager;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PlaybackInput {
    title_id: String,
    episode_id: String,
    position_seconds: f64,
}

#[tauri::command]
fn library_list(store: tauri::State<'_, Mutex<LibraryStore>>) -> Result<Vec<library::LibraryEntry>, String> {
    store.lock().map_err(|error| error.to_string())?.list()
}

#[tauri::command]
fn library_save_title(store: tauri::State<'_, Mutex<LibraryStore>>, title: library::AnimeTitle, status: String) -> Result<(), String> {
    store.lock().map_err(|error| error.to_string())?.save_title(&title, &status, &chrono_now())
}

#[tauri::command]
fn library_set_episode_watched(store: tauri::State<'_, Mutex<LibraryStore>>, title_id: String, episode_id: String, watched: bool) -> Result<(), String> {
    store.lock().map_err(|error| error.to_string())?.set_episode_watched(&title_id, &episode_id, watched, &chrono_now())
}

#[tauri::command]
fn library_save_playback(store: tauri::State<'_, Mutex<LibraryStore>>, progress: PlaybackInput) -> Result<(), String> {
    store.lock().map_err(|error| error.to_string())?.save_playback(&progress.title_id, &progress.episode_id, progress.position_seconds, &chrono_now())
}

#[tauri::command]
fn library_export_json(store: tauri::State<'_, Mutex<LibraryStore>>) -> Result<String, String> {
    store.lock().map_err(|error| error.to_string())?.export_json()
}

#[tauri::command]
fn library_import_json(store: tauri::State<'_, Mutex<LibraryStore>>, json: String) -> Result<usize, String> {
    store.lock().map_err(|error| error.to_string())?.import_json(&json)
}

#[tauri::command]
async fn catalog_search(query: String) -> Result<Vec<catalog::AnimeTitle>, String> { catalog::search(query).await }

#[tauri::command]
async fn catalog_latest() -> Result<Vec<catalog::AnimeTitle>, String> { catalog::latest().await }

#[tauri::command]
async fn catalog_title(id: String) -> Result<catalog::TitleDetails, String> { catalog::title(id).await }

#[tauri::command]
async fn episode_sources(episode_id: String) -> Result<Vec<catalog::PlayableSource>, String> { catalog::episode_sources(episode_id).await }

fn chrono_now() -> String {
    // UTC ISO-8601 without adding a date/time dependency.
    use std::time::{SystemTime, UNIX_EPOCH};
    SystemTime::now().duration_since(UNIX_EPOCH).map(|duration| duration.as_secs().to_string()).unwrap_or_default()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let path = app.path().app_data_dir()?.join("library.sqlite");
            let store = LibraryStore::open(path).map_err(std::io::Error::other)?;
            app.manage(Mutex::new(store));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            library_list, library_save_title, library_set_episode_watched, library_save_playback,
            library_export_json, library_import_json, catalog_search, catalog_latest, catalog_title, episode_sources
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
