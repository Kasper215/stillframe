import { invoke } from '@tauri-apps/api/core'
import type { AnimeTitle, LibraryStatus, PlayableSource, PlayerProgress, StillframeApi, TitleDetails } from '../../contracts'
import { localLibrary } from '../library'

export const stillframeApi: StillframeApi = {
  listLibrary: () => localLibrary.list(),
  searchCatalog: (query: string) => invoke<AnimeTitle[]>('catalog_search', { query }),
  listLatest: () => invoke<AnimeTitle[]>('catalog_latest'),
  getTitle: (id: string) => invoke<TitleDetails>('catalog_title', { id }),
  saveTitle: (title: AnimeTitle, status: LibraryStatus) => localLibrary.saveTitle(title, status),
  setEpisodeWatched: (titleId: string, episodeId: string, watched: boolean) => localLibrary.setEpisodeWatched(titleId, episodeId, watched),
  savePlaybackProgress: (progress: PlayerProgress) => localLibrary.savePlayback(progress),
  getPlayableSources: (_titleId: string, episodeId: string) => invoke<PlayableSource[]>('episode_sources', { episodeId }),
}
