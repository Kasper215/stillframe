import { invoke } from '@tauri-apps/api/core'
import type { AnimeTitle, LibraryEntry, LibraryStatus, PlayerProgress } from '../../contracts'

/** Typed bridge for local, offline-first library operations. */
export const localLibrary = {
  list(): Promise<LibraryEntry[]> {
    return invoke('library_list')
  },

  saveTitle(title: AnimeTitle, status: LibraryStatus): Promise<void> {
    return invoke('library_save_title', { title, status })
  },

  setEpisodeWatched(titleId: string, episodeId: string, watched: boolean): Promise<void> {
    return invoke('library_set_episode_watched', { titleId, episodeId, watched })
  },

  savePlayback(progress: PlayerProgress): Promise<void> {
    return invoke('library_save_playback', { progress })
  },

  exportJson(): Promise<string> {
    return invoke('library_export_json')
  },

  importJson(json: string): Promise<number> {
    return invoke('library_import_json', { json })
  },
}
