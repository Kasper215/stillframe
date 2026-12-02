import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import type { AnimeEpisode, AnimeTitle, LibraryEntry, LibraryStatus, StillframeApi, TitleDetails } from '../contracts'
import { AnimePlayer } from '../features/player/AnimePlayer'
import './stillframe.css'

type Screen = 'home' | 'library' | 'catalog' | 'title'
type Props = { api: StillframeApi }

const demoTitle: AnimeTitle = {
  id: 'demo:pharmacist', title: 'Монолог фармацевта', alternativeTitles: [],
  posterUrl: 'https://images.unsplash.com/photo-1578632767115-351597cf2477?auto=format&fit=crop&w=800&q=85',
  synopsis: 'Маомао, дочь аптекаря, оказывается во дворце и применяет свои знания, чтобы раскрывать тайны.',
  year: 2023, genres: ['Драма', 'Детектив', 'Историческое'], episodeCount: 24, source: 'aniliberty',
}
const demoEntry: LibraryEntry = { title: demoTitle, status: 'watching', watchedEpisodeIds: Array.from({ length: 7 }, (_, i) => `ep-${i + 1}`), updatedAt: new Date().toISOString() }
const demoEpisodes: AnimeEpisode[] = Array.from({ length: 24 }, (_, i) => ({ id: `ep-${i + 1}`, number: i + 1, title: `Эпизод ${i + 1}` }))

function Icon({ name }: { name: string }) {
  const paths: Record<string, string> = {
    home: 'M3 10.5 12 3l9 7.5M5.5 9v11h13V9M9 20v-6h6v6', library: 'M4 4h16v16H4zM8 4v16M12 8v8M16 7v10', search: 'm20 20-4.5-4.5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0', catalog: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z', layers: 'm12 3 9 5-9 5-9-5 9-5zm-9 9 9 5 9-5m-18 5 9 5 9-5', close: 'm6 6 12 12M18 6 6 18', play: 'm8 5 11 7-11 7z', star: 'm12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z', cloud: 'M7 18h10a4 4 0 0 0 0-8 6 6 0 0 0-11-1 4.5 4.5 0 0 0 1 9z', back: 'm15 18-6-6 6-6M9 12h12',
  }
  return <svg className="sf-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name] ?? paths.star} /></svg>
}

export function StillframeApp({ api }: Props) {
  const [screen, setScreen] = useState<Screen>('home')
  const [library, setLibrary] = useState<LibraryEntry[]>([])
  const [catalog, setCatalog] = useState<AnimeTitle[]>([])
  const [details, setDetails] = useState<TitleDetails | null>(null)
  const [selectedEpisode, setSelectedEpisode] = useState<AnimeEpisode | null>(null)
  const [playingEpisode, setPlayingEpisode] = useState<AnimeEpisode | null>(null)
  const [view, setView] = useState<'stars' | 'list'>('stars')
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [notice, setNotice] = useState('')

  async function loadLibrary() {
    try { setLibrary(await api.listLibrary()) } catch { setLibrary([demoEntry]) }
  }
  useEffect(() => { void loadLibrary(); void api.listLatest().then(setCatalog).catch(() => setCatalog([demoTitle])) }, [])
  const entry = library.find(item => item.title.id === details?.title.id)
  const episodes = details?.episodes.length ? details.episodes : demoEpisodes
  const watched = useMemo(() => new Set(entry?.watchedEpisodeIds ?? []), [entry])
  const nextEpisode = episodes.find(episode => !watched.has(episode.id))
  const savedPlaybackEpisode = entry?.playback ? episodes.find(episode => episode.id === entry.playback?.episodeId) : undefined
  const continueEntry = library.find(item => item.status === 'watching')

  async function openTitle(title: AnimeTitle) {
    setLoading(true); setDetails(null); setScreen('title')
    try {
      const loaded = await api.getTitle(title.id)
      setDetails(loaded)
      localStorage.setItem(`stillframe.title.${title.id}`, JSON.stringify(loaded))
    } catch {
      const cached = localStorage.getItem(`stillframe.title.${title.id}`)
      if (cached) {
        try { setDetails(JSON.parse(cached) as TitleDetails) } catch { setDetails({ title, episodes: demoEpisodes, franchise: [] }) }
        setNotice('Открыта сохранённая карточка')
      } else {
        setDetails({ title, episodes: demoEpisodes, franchise: [] })
        setNotice('Нет сети: показаны демонстрационные серии')
      }
    }
    setLoading(false)
  }
  async function search(value: string) {
    setQuery(value)
    if (!value.trim()) { setCatalog([]); return }
    setLoading(true); try { setCatalog(await api.searchCatalog(value)) } catch { setCatalog(value.toLowerCase().includes('монолог') ? [demoTitle] : []) }
    setLoading(false)
  }
  async function save(title: AnimeTitle, status: LibraryStatus = 'watching') {
    try { await api.saveTitle(title, status) } catch { setLibrary(current => current.some(item => item.title.id === title.id) ? current : [{ title, status, watchedEpisodeIds: [], updatedAt: new Date().toISOString() }, ...current]) }
    await loadLibrary(); setNotice('Сохранено в библиотеке')
  }
  async function mark(episode: AnimeEpisode, isWatched: boolean) {
    if (!details) return
    try { await api.setEpisodeWatched(details.title.id, episode.id, isWatched) } catch { setLibrary(current => {
      const currentEntry = current.find(item => item.title.id === details.title.id) ?? { title: details.title, status: 'watching' as const, watchedEpisodeIds: [], updatedAt: new Date().toISOString() }
      const ids = new Set(currentEntry.watchedEpisodeIds); isWatched ? ids.add(episode.id) : ids.delete(episode.id)
      return [{ ...currentEntry, watchedEpisodeIds: [...ids], updatedAt: new Date().toISOString() }, ...current.filter(item => item.title.id !== details.title.id)]
    }) }
    await loadLibrary(); setSelectedEpisode(null); setNotice(isWatched ? 'Эпизод отмечен просмотренным' : 'Отметка снята')
  }

  return <div className="sf-shell">
    <aside className="sf-sidebar">
      <button className="sf-brand" onClick={() => setScreen('home')}><span className="sf-brand-mark">S</span><span>STILLFRAME</span></button>
      <nav aria-label="Основная навигация">
        {([['home', 'Главная', 'home'], ['library', 'Библиотека', 'library'], ['catalog', 'Каталог', 'catalog']] as const).map(([id, label, icon]) => <button key={id} className={`sf-nav ${screen === id ? 'active' : ''}`} onClick={() => setScreen(id)}><Icon name={icon} />{label}</button>)}
      </nav>
      <div className="sf-sidebar-bottom"><div className="sf-offline"><span className="sf-status-dot" />Локальная библиотека</div><small>{library.length} тайтлов сохранено</small></div>
    </aside>
    <main className="sf-main">
      <header className="sf-topbar"><div className="sf-breadcrumb">ЛИЧНАЯ КОЛЛЕКЦИЯ <span>/</span> {screen === 'title' ? 'ТАЙТЛ' : screen === 'catalog' ? 'ОБЗОР' : screen === 'library' ? 'БИБЛИОТЕКА' : 'СЕГОДНЯ'}</div><div className="sf-top-actions"><span className="sf-online"><Icon name="cloud" /> Офлайн готов</span><button aria-label="Поиск" className="sf-icon-button" onClick={() => setScreen('catalog')}><Icon name="search" /></button><div className="sf-avatar">K</div></div></header>
      {screen === 'title' && details ? <section className="sf-title-page">
        <button className="sf-back" onClick={() => setScreen('library')}><Icon name="back" /> Назад к библиотеке</button>
        <div className="sf-title-hero"><img src={details.title.posterUrl || demoTitle.posterUrl} alt=""/><div className="sf-title-copy"><p className="sf-eyebrow">{details.title.year ?? 'АНИМЕ'} · {details.title.genres.join(' / ')}</p><h1>{details.title.title}</h1><p className="sf-synopsis">{details.title.synopsis ?? 'Описание появится при обновлении каталога.'}</p><div className="sf-title-actions">{entry ? <span className="sf-saved">В вашей библиотеке</span> : <button className="sf-button" onClick={() => void save(details.title)}><Icon name="star"/> Добавить в библиотеку</button>}{savedPlaybackEpisode && <button className="sf-button" onClick={() => setPlayingEpisode(savedPlaybackEpisode)}><Icon name="play"/> Продолжить · серия {savedPlaybackEpisode.number}</button>}<span className="sf-progress-label">{watched.size} / {episodes.length} серий</span></div></div></div>
        <div className="sf-section-heading"><div><p className="sf-eyebrow">ВАШ ПРОГРЕСС</p><h2>Созвездие серий</h2></div><div className="sf-switch"><button className={view === 'stars' ? 'selected' : ''} onClick={() => setView('stars')}>Созвездие</button><button className={view === 'list' ? 'selected' : ''} onClick={() => setView('list')}>Список</button></div></div>
        {loading ? <div className="sf-empty">Загружаем эпизоды…</div> : view === 'stars' ? <div className="sf-constellation" role="group" aria-label="Созвездие серий. Выберите серию."><div className="sf-star-path" />{episodes.map((episode, index) => <button key={episode.id} style={{ '--i': index } as CSSProperties} className={`sf-episode-star ${watched.has(episode.id) ? 'watched' : ''} ${nextEpisode?.id === episode.id ? 'next' : ''}`} onClick={() => setSelectedEpisode(episode)} aria-label={`Серия ${episode.number}${watched.has(episode.id) ? ', просмотрена' : nextEpisode?.id === episode.id ? ', следующая' : ''}`} title={`${episode.number}. ${episode.title ?? 'Эпизод'}`}><Icon name="star"/><span>{episode.number}</span></button>)}</div> : <div className="sf-episode-list">{episodes.map(episode => <button key={episode.id} className="sf-episode-row" onClick={() => setSelectedEpisode(episode)}><span className={`sf-check ${watched.has(episode.id) ? 'checked' : ''}`}>{watched.has(episode.id) ? '✓' : ''}</span><span className="sf-episode-number">{String(episode.number).padStart(2, '0')}</span><span>{episode.title ?? `Эпизод ${episode.number}`}</span><span className="sf-row-action">{episode.id === nextEpisode?.id ? 'Следующая' : watched.has(episode.id) ? 'Просмотрено' : 'Открыть'}</span></button>)}</div>}
        <h2 className="sf-subheading">Во франшизе</h2><div className="sf-franchise">{[details.title, ...details.franchise].map((title, i) => <button key={title.id} onClick={() => void openTitle(title)} className="sf-franchise-item"><span className="sf-franchise-index">0{i + 1}</span><strong>{title.title}</strong><span>{i === 0 ? 'Текущий тайтл' : 'Связанная часть'}</span></button>)}</div>
      </section> : <section className="sf-dashboard">
        <div className="sf-page-heading"><div><p className="sf-eyebrow">СРЕДА, ВЕЧЕР</p><h1>{screen === 'catalog' ? 'Найти историю' : screen === 'library' ? 'Моя библиотека' : continueEntry ? 'Продолжить просмотр' : 'Найдите свою историю'}</h1></div>{screen === 'catalog' && <div className="sf-search"><Icon name="search"/><input value={query} onChange={event => void search(event.target.value)} placeholder="Название, жанр или год"/></div>}</div>
        {screen === 'home' && continueEntry && <button className="sf-continue" onClick={() => void openTitle(continueEntry.title)}><img src={continueEntry.title.posterUrl || demoTitle.posterUrl} alt=""/><span className="sf-continue-gradient"/><span className="sf-continue-content"><span className="sf-eyebrow">ВАША ИСТОРИЯ ПРОДОЛЖАЕТСЯ</span><strong>{continueEntry.title.title}</strong><span>{continueEntry.playback ? 'Продолжить с сохранённой позиции' : `Следующая · серия ${continueEntry.watchedEpisodeIds.length + 1}`}</span><span className="sf-continue-cta">Открыть тайтл <span>↗</span></span></span><span className="sf-continue-progress">{continueEntry.watchedEpisodeIds.length} / {continueEntry.title.episodeCount ?? '—'}</span></button>}
        {screen === 'home' && <div className="sf-section-heading"><div><p className="sf-eyebrow">ВАШИ ПОСЛЕДНИЕ ВЫБОРЫ</p><h2>Библиотека</h2></div><button className="sf-text-button" onClick={() => setScreen('library')}>Все тайтлы ↗</button></div>}
        {(screen === 'library' || screen === 'catalog' || screen === 'home') && <div className="sf-title-grid">{(screen === 'catalog' ? catalog : screen === 'home' ? (library.length ? library.slice(0, 6).map(item => item.title) : catalog.slice(0, 6)) : library.map(item => item.title)).map((title, index) => <button key={`${title.id}-${index}`} className="sf-title-card" onClick={() => void openTitle(title)}><span className={`sf-poster poster-tone-${index % 5}`}>{title.posterUrl ? <img src={title.posterUrl} alt=""/> : <span className="sf-poster-monogram">{title.title.slice(0, 1)}</span>}<span className="sf-poster-index">{String(index + 1).padStart(2, '0')}</span></span><strong>{title.title}</strong><span>{title.year ?? 'Аниме'}{title.episodeCount ? ` · ${title.episodeCount} серий` : ''}</span></button>)}{loading && <div className="sf-empty">Ищем в каталоге…</div>}{screen === 'catalog' && !loading && query && catalog.length === 0 && <div className="sf-empty">Ничего не найдено. Попробуйте другое название.</div>}{screen === 'home' && !continueEntry && library.length === 0 && <div className="sf-empty">Откройте каталог и найдите первый тайтл.</div>}{screen === 'library' && library.length === 0 && <div className="sf-empty">Библиотека пока пуста. Откройте каталог и найдите первый тайтл.</div>}</div>}
      </section>}
    </main>
    {selectedEpisode && details && <div className="sf-modal-backdrop" onClick={() => setSelectedEpisode(null)}><section className="sf-episode-modal" role="dialog" aria-modal="true" aria-label={`Серия ${selectedEpisode.number}`} onClick={event => event.stopPropagation()}><button className="sf-modal-close" onClick={() => setSelectedEpisode(null)} aria-label="Закрыть"><Icon name="close"/></button><p className="sf-eyebrow">{details.title.title}</p><h2>Серия {selectedEpisode.number}</h2><p>{selectedEpisode.title ?? 'Эпизод'} · {watched.has(selectedEpisode.id) ? 'Уже просмотрена' : nextEpisode?.id === selectedEpisode.id ? 'Следующая серия' : 'В вашей библиотеке'}</p><button className="sf-button" onClick={() => { setPlayingEpisode(selectedEpisode); setSelectedEpisode(null) }}><Icon name="play"/> Смотреть</button><button className="sf-secondary-button" onClick={() => void mark(selectedEpisode, !watched.has(selectedEpisode.id))}>{watched.has(selectedEpisode.id) ? 'Снять отметку' : 'Отметить просмотренной'}</button></section></div>}
    {playingEpisode && details && <div className="sf-player-backdrop"><AnimePlayer api={api} titleId={details.title.id} episodeId={playingEpisode.id} episodeLabel={`${details.title.title} · серия ${playingEpisode.number}`} initialPositionSeconds={entry?.playback?.episodeId === playingEpisode.id ? entry.playback.positionSeconds : 0} onClose={() => setPlayingEpisode(null)} onCompleted={() => void loadLibrary()} /></div>}
    {notice && <div className="sf-toast" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Закрыть уведомление">×</button></div>}
  </div>
}
