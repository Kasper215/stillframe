import { useEffect, useRef, useState } from 'react'
import Hls from 'hls.js'
import type { PlayableSource, PlayerProgress, StillframeApi } from '../../contracts'

interface AnimePlayerProps {
  api: StillframeApi
  titleId: string
  episodeId: string
  episodeLabel: string
  initialPositionSeconds?: number
  onClose: () => void
  onCompleted?: () => void
}

export function AnimePlayer({ api, titleId, episodeId, episodeLabel, initialPositionSeconds = 0, onClose, onCompleted }: AnimePlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const hlsRef = useRef<Hls | null>(null)
  const lastSavedAt = useRef(0)
  const [sources, setSources] = useState<PlayableSource[]>([])
  const [error, setError] = useState<string>()
  const [loading, setLoading] = useState(true)
  const [selectedUrl, setSelectedUrl] = useState<string>()

  useEffect(() => {
    let active = true
    api.getPlayableSources(titleId, episodeId).then((result) => {
      if (active) {
        setSources(result)
        setSelectedUrl(result[0]?.url)
      }
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Не удалось загрузить видео')
    }).finally(() => active && setLoading(false))
    return () => { active = false }
  }, [api, titleId, episodeId])

  const selectedSource = sources.find((source) => source.url === selectedUrl) ?? sources[0]

  useEffect(() => {
    const video = videoRef.current
    if (!video || !selectedSource) return

    if (Hls.isSupported() && selectedSource.url.includes('.m3u8')) {
      const hls = new Hls({ enableWorker: true })
      hlsRef.current = hls
      hls.loadSource(selectedSource.url)
      hls.attachMedia(video)
      hls.on(Hls.Events.MANIFEST_PARSED, () => { void video.play().catch(() => undefined) })
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) hls.startLoad()
        else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) hls.recoverMediaError()
        else setError('Поток не удалось воспроизвести. Выберите другое качество или повторите попытку.')
      })
      return () => {
        hls.destroy()
        if (hlsRef.current === hls) hlsRef.current = null
      }
    }

    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = selectedSource.url
      void video.play().catch(() => undefined)
      return () => { video.removeAttribute('src'); video.load() }
    }

    setError('Этот формат потока не поддерживается в текущем WebView.')
  }, [selectedSource?.url])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const restore = () => { video.currentTime = initialPositionSeconds }
    video.addEventListener('loadedmetadata', restore, { once: true })
    return () => video.removeEventListener('loadedmetadata', restore)
  }, [sources, initialPositionSeconds])

  const saveProgress = async (video: HTMLVideoElement, force = false) => {
    const now = Date.now()
    if (!force && now - lastSavedAt.current < 10_000) return
    lastSavedAt.current = now
    const progress: PlayerProgress = { titleId, episodeId, positionSeconds: Math.floor(video.currentTime), durationSeconds: Number.isFinite(video.duration) ? Math.floor(video.duration) : undefined }
    try { await api.savePlaybackProgress(progress) } catch (reason) { setError(reason instanceof Error ? reason.message : 'Не удалось сохранить позицию') }
  }

  const handleTimeUpdate = () => {
    if (videoRef.current) void saveProgress(videoRef.current)
  }

  const closePlayer = async () => {
    if (videoRef.current) await saveProgress(videoRef.current, true)
    onClose()
  }

  const handleEnded = async () => {
    try {
      await api.setEpisodeWatched(titleId, episodeId, true)
      onCompleted?.()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось сохранить прогресс')
    }
  }

  const selectSource = () => (
    <video ref={videoRef} className="anime-player__video" controls autoPlay onTimeUpdate={handleTimeUpdate} onPause={() => videoRef.current && void saveProgress(videoRef.current, true)} onEnded={handleEnded} onError={() => setError('Поток не удалось воспроизвести в этом окне. Выберите другое качество или повторите попытку.')}>
      Ваш браузер не поддерживает встроенное видео.
    </video>
  )

  return (
    <section className="anime-player" role="dialog" aria-modal="true" aria-label={`Просмотр: ${episodeLabel}`}>
      <header className="anime-player__header">
        <div><span className="anime-player__eyebrow">ПРОСМОТР</span><h2>{episodeLabel}</h2></div>
        <button type="button" className="anime-player__close" onClick={() => void closePlayer()} aria-label="Закрыть плеер">Закрыть</button>
      </header>
      <div className="anime-player__stage">
        {loading && <p>Загружаем источники видео…</p>}
        {!loading && !error && sources.length === 0 && <p>Для этой серии сейчас нет доступного потока.</p>}
        {!loading && !error && sources.length > 0 && selectSource()}
        {error && <div className="anime-player__error" role="alert"><p>{error}</p><button type="button" onClick={() => { setError(undefined); setLoading(true); api.getPlayableSources(titleId, episodeId).then(setSources).catch((e: unknown) => setError(e instanceof Error ? e.message : 'Ошибка загрузки')).finally(() => setLoading(false)) }}>Повторить</button></div>}
      </div>
      {sources.length > 1 && <label className="anime-player__quality">Качество <select value={selectedSource?.url} onChange={(event) => setSelectedUrl(event.target.value)}>{sources.map((source) => <option key={source.url} value={source.url}>{source.quality ?? 'Источник'}</option>)}</select></label>}
    </section>
  )
}
