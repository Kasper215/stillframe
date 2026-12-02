export type LibraryStatus = 'watching' | 'completed' | 'planned' | 'paused' | 'dropped'

export interface AnimeTitle {
  id: string
  title: string
  alternativeTitles: string[]
  posterUrl?: string
  synopsis?: string
  year?: number
  genres: string[]
  episodeCount?: number
  source: 'aniliberty'
}

export interface AnimeEpisode {
  id: string
  number: number
  title?: string
  durationSeconds?: number
}

export interface PlayableSource {
  url: string
  quality?: string
  mimeType?: string
}

export interface LibraryEntry {
  title: AnimeTitle
  status: LibraryStatus
  watchedEpisodeIds: string[]
  playback?: { episodeId: string; positionSeconds: number; updatedAt: string }
  updatedAt: string
}

export interface TitleDetails {
  title: AnimeTitle
  episodes: AnimeEpisode[]
  franchise: AnimeTitle[]
}

export interface PlayerProgress {
  titleId: string
  episodeId: string
  positionSeconds: number
  durationSeconds?: number
}

export interface StillframeApi {
  listLibrary(): Promise<LibraryEntry[]>
  searchCatalog(query: string): Promise<AnimeTitle[]>
  listLatest(): Promise<AnimeTitle[]>
  getTitle(id: string): Promise<TitleDetails>
  saveTitle(title: AnimeTitle, status: LibraryStatus): Promise<void>
  setEpisodeWatched(titleId: string, episodeId: string, watched: boolean): Promise<void>
  savePlaybackProgress(progress: PlayerProgress): Promise<void>
  getPlayableSources(titleId: string, episodeId: string): Promise<PlayableSource[]>
}
