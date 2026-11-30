import { useEffect, useRef, useState } from 'react'
import {
  Search, Home, Compass, Library, History, Heart, Settings,
  Play, X, Clock, UserCircle, ArrowLeft, Bookmark, Trash2, Download, LogIn, LogOut, ShieldCheck
} from 'lucide-react'

declare global {
  interface Window {
    YT?: any
    onYouTubeIframeAPIReady?: () => void
  }
}

type Video = {
  id: number; title: string; channel: string; time: string; color: string;
  tag: string; category: string; description: string; videoUrl?: string;
  embedUrl?: string; thumbnailUrl?: string; externalUrl?: string;
  provider?: string; license?: string; attribution?: string;
  downloadAuthorized?: boolean;
}

type YouTubeSearchItem = {
  id?: { videoId?: string }
  snippet?: {
    title?: string
    description?: string
    channelTitle?: string
    thumbnails?: {
      medium?: { url?: string }
      high?: { url?: string }
      default?: { url?: string }
    }
  }
}

type YouTubeResponse = { items?: YouTubeSearchItem[]; nextPageToken?: string; pageInfo?: { totalResults?: number } }

function mapYouTubeVideo(item: YouTubeSearchItem): Video | null {
  const videoId = item.id?.videoId
  const snippet = item.snippet

  if (!videoId || !snippet?.title) return null

  let hash = 0
  for (const char of videoId) {
    hash = (hash * 31 + char.charCodeAt(0)) | 0
  }

  const id = -Math.max(1, Math.abs(hash))
  const thumbnailUrl =
    snippet.thumbnails?.high?.url ||
    snippet.thumbnails?.medium?.url ||
    snippet.thumbnails?.default?.url

  return {
    id,
    title: snippet.title,
    channel: snippet.channelTitle || 'YouTube',
    time: 'YouTube',
    color: 'tech',
    tag: 'YOUTUBE',
    category: 'YouTube',
    description: snippet.description || 'Vídeo encontrado no YouTube.',
    embedUrl: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1&mute=1`,
    thumbnailUrl,
    externalUrl: `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`
  }
}


function mapProviderVideo(item: any): Video | null {
  if (!item?.id || !item?.title) return null
  const rawId = String(item.id)
  let hash = 0
  for (const char of rawId) hash = (hash * 31 + char.charCodeAt(0)) | 0

  return {
    id: -Math.max(1, Math.abs(hash)),
    title: String(item.title),
    channel: item.channel || item.provider || 'Fonte externa',
    time: item.time || item.provider || 'Fonte externa',
    color: 'tech',
    tag: item.tag || 'FONTE EXTERNA',
    category: item.category || 'Documentários',
    description: item.description || 'Resultado encontrado por um provedor externo.',
    videoUrl: item.videoUrl || undefined,
    embedUrl: item.embedUrl || undefined,
    thumbnailUrl: item.thumbnailUrl || undefined,
    externalUrl: item.externalUrl || undefined,
    provider: item.provider || item.channel || 'Fonte externa',
    license: item.license || 'Licença não identificada',
    attribution: item.attribution || item.provider || '',
    downloadAuthorized: item.downloadAuthorized === true
  }
}

const categories = ['Tudo', 'Música', 'Podcasts', 'Games', 'Tecnologia', 'Ao vivo', 'Documentários', 'Natureza', 'Esportes', 'Filmes', 'Comédia']

const videos: Video[] = [
  { id: 1, title: 'O universo que ainda não conhecemos', channel: 'Cosmos • Ciência', time: '28:42', color: 'cosmos', tag: 'CIÊNCIA', category: 'Documentários', description: 'Explore mistérios do universo, galáxias e as descobertas que ainda estão por vir.' },
  { id: 2, title: 'Como a tecnologia está mudando o futuro', channel: 'Next Lab', time: '19:08', color: 'tech', tag: 'TECNOLOGIA', category: 'Tecnologia', description: 'Uma jornada pelas inovações que estão transformando o nosso dia a dia.' },
  { id: 3, title: 'Uma jornada sonora sem limites', channel: 'Frequency', time: '46:15', color: 'music', tag: 'MÚSICA', category: 'Música', description: 'Descubra sons, artistas e experiências musicais.' },
  { id: 4, title: 'Explorando lugares incríveis do planeta', channel: 'Wild Earth', time: '32:51', color: 'nature', tag: 'EXPLORE', category: 'Documentários', description: 'Conheça paisagens naturais e destinos extraordinários.' },
  { id: 5, title: 'O mundo dos games em outra perspectiva', channel: 'Level Up', time: '21:34', color: 'games', tag: 'GAMES', category: 'Games', description: 'Novidades, curiosidades e experiências do mundo gamer.' },
  { id: 6, title: 'Ideias que podem mudar sua vida', channel: 'Mindset', time: '15:27', color: 'mind', tag: 'IDEIAS', category: 'Podcasts', description: 'Ideias, conversas e reflexões para inspirar seu dia.' },
]

const loadSaved = (key: string): number[] => {
  try {
    const value = localStorage.getItem(key)
    return value ? JSON.parse(value) : []
  } catch {
    return []
  }
}

const loadProgress = (): Record<number, number> => {
  try {
    return JSON.parse(localStorage.getItem('ftube-watch-progress') || '{}')
  } catch {
    return {}
  }
}

function App() {
  const [search, setSearch] = useState('')
  const [submittedSearch, setSubmittedSearch] = useState('')
  const [remoteVideos, setRemoteVideos] = useState<Video[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('ftube-remote-videos') || '[]')
    } catch {
      return []
    }
  })
  const [isSearching, setIsSearching] = useState(false)
  const [nextPageToken, setNextPageToken] = useState('')
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [homeVideos, setHomeVideos] = useState<Video[]>([])
  const [homeLoading, setHomeLoading] = useState(false)
  const [homeError, setHomeError] = useState('')
  const [category, setCategory] = useState('Tudo')
  const [page, setPage] = useState('Início')
  // ftube-auth-interface
  const [account, setAccount] = useState<any>(null)
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login')
  const [authName, setAuthName] = useState('')
  const [authEmail, setAuthEmail] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [authMessage, setAuthMessage] = useState('')
  const [authBusy, setAuthBusy] = useState(false)
  const [adminUsers, setAdminUsers] = useState<any[]>([])
  const [youtubeAccount, setYoutubeAccount] = useState<any>(null)
  const [youtubeAccountMessage, setYoutubeAccountMessage] = useState('')

  const [previousPage, setPreviousPage] = useState('Início')
  const [favorites, setFavorites] = useState<number[]>(() => loadSaved('ftube-favorites'))
  const [history, setHistory] = useState<number[]>(() => loadSaved('ftube-history'))
  const [watchProgress, setWatchProgress] = useState<Record<number, number>>(() => loadProgress())

  const [playing, setPlaying] = useState<number | null>(null)
  const [playbackQueue, setPlaybackQueue] = useState<number[]>([])
  const youtubeHostRef = useRef<HTMLDivElement | null>(null)
  const youtubePlayerRef = useRef<any>(null)
  const [downloadMessage, setDownloadMessage] = useState('')
  const [downloadFallbackUrl, setDownloadFallbackUrl] = useState('')
  const [mediaFile, setMediaFile] = useState<File | null>(null)
  const [mediaAnalysis, setMediaAnalysis] = useState<any>(null)
  const [mediaFormat, setMediaFormat] = useState('mp4')
  const [mediaResolution, setMediaResolution] = useState('original')
  const [mediaBusy, setMediaBusy] = useState(false)
  const [directUrl, setDirectUrl] = useState('')
  const [submittedDirectUrl, setSubmittedDirectUrl] = useState('')
  const [customVideos, setCustomVideos] = useState<Video[]>(() => {
    try { return JSON.parse(localStorage.getItem('ftube-custom-videos') || '[]') }
    catch { return [] }
  })
  useEffect(() => {
    if (!account) {
      setYoutubeAccount(null)
      setYoutubeAccountMessage('')
      return
    }

    let active = true
    setYoutubeAccountMessage('Carregando seus canais, inscrições e playlists...')
    fetch('/api/youtube/account', { credentials: 'same-origin' })
      .then(async response => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Não foi possível conectar ao YouTube.')
        return data
      })
      .then(data => {
        if (!active) return
        setYoutubeAccount(data)
        setYoutubeAccountMessage('')
      })
      .catch(error => {
        if (!active) return
        setYoutubeAccount(null)
        setYoutubeAccountMessage(error instanceof Error ? error.message : 'Falha ao carregar o YouTube.')
      })

    return () => { active = false }
  }, [account])

  const allVideos: Video[] = [...videos, ...customVideos, ...remoteVideos, ...homeVideos]
  const [newTitle, setNewTitle] = useState('')
  const [newUrl, setNewUrl] = useState('')
  const [newCategory, setNewCategory] = useState('Tecnologia')
  const [newDescription, setNewDescription] = useState('')



  useEffect(() => {
    fetch('/api/auth/me', { credentials: 'same-origin' })
      .then(r => r.json())
      .then(data => setAccount(data.user || null))
      .catch(() => setAccount(null))
  }, [])

  async function submitAccount(e: React.FormEvent) {
    e.preventDefault()
    setAuthBusy(true)
    setAuthMessage('')
    try {
      const response = await fetch(authMode === 'login' ? '/api/auth/login' : '/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          name: authName,
          email: authEmail,
          password: authPassword
        })
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Não foi possível entrar.')
      setAccount(data.user)
      setAuthPassword('')
      setAuthMessage('Conta conectada com sucesso!')
    } catch (error: any) {
      setAuthMessage(error.message || 'Falha de conexão com o servidor.')
    } finally {
      setAuthBusy(false)
    }
  }

  async function logoutAccount() {
    setAuthBusy(true)
    setAuthMessage('')
    try {
      const response = await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin'
      })
      if (!response.ok) throw new Error('O servidor não confirmou o logout.')

      const check = await fetch('/api/auth/me', { credentials: 'same-origin' })
      const data = await check.json()
      if (data.user) throw new Error('A sessão ainda está ativa. Tente sair novamente.')

      setAccount(null)
      setYoutubeAccount(null)
      setYoutubeAccountMessage('')
      setAdminUsers([])
      setAuthMessage('Você saiu da sua conta.')
    } catch (error) {
      setAuthMessage(error instanceof Error ? error.message : 'Não foi possível sair da conta.')
    } finally {
      setAuthBusy(false)
    }
  }

  async function loadAdminUsers() {
    try {
      const response = await fetch('/api/admin/users', { credentials: 'same-origin' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Acesso negado.')
      setAdminUsers(data.users || [])
    } catch (error: any) {
      setAuthMessage(error.message)
    }
  }

  function addCustomVideo(e: React.FormEvent) {
    e.preventDefault()
    const video: Video = {
      id: Date.now(),
      title: newTitle.trim(),
      channel: 'Minha coleção',
      time: '—',
      color: 'mind',
      tag: 'ADICIONADO',
      category: newCategory,
      description: newDescription.trim(),
      videoUrl: newUrl.trim()
    }
    const next = [video, ...customVideos]
    setCustomVideos(next)
    localStorage.setItem('ftube-custom-videos', JSON.stringify(next))
    setNewTitle('')
    setNewUrl('')
    setNewDescription('')
    navigate('Biblioteca')
  }

  function toggleFavorite(id: number) {
    setFavorites(current => {
      const next = current.includes(id) ? current.filter(item => item !== id) : [...current, id]
      localStorage.setItem('ftube-favorites', JSON.stringify(next))
      return next
    })
  }

  function saveVideoProgress(id: number, seconds: number) {
    if (!Number.isFinite(seconds) || seconds < 1) return

    setWatchProgress(current => {
      const previous = current[id] || 0
      if (Math.abs(previous - seconds) < 2) return current

      const next = { ...current, [id]: seconds }
      localStorage.setItem('ftube-watch-progress', JSON.stringify(next))
      return next
    })
  }

  function clearVideoProgress(id: number) {
    setWatchProgress(current => {
      const next = { ...current }
      delete next[id]
      localStorage.setItem('ftube-watch-progress', JSON.stringify(next))
      return next
    })
  }

  async function analyzeLocalFile() {
    if (!mediaFile) {
      setDownloadMessage('Selecione um arquivo de vídeo primeiro.')
      return
    }

    if (mediaFile.size > 500 * 1024 * 1024) {
      setDownloadMessage('O arquivo ultrapassa o limite de 500 MB.')
      return
    }

    setMediaBusy(true)
    setMediaAnalysis(null)
    setDownloadMessage('Enviando arquivo e analisando com FFprobe...')

    try {
      const response = await fetch(
        `/api/media/analyze?filename=${encodeURIComponent(mediaFile.name)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': mediaFile.type || 'application/octet-stream' },
          body: mediaFile
        }
      )

      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Falha ao analisar o arquivo.')

      setMediaAnalysis(data)
      setMediaResolution('original')
      setDownloadMessage('Arquivo analisado! Escolha o formato e a resolução.')
    } catch (error) {
      setDownloadMessage(error instanceof Error ? error.message : 'Erro ao analisar o vídeo.')
    } finally {
      setMediaBusy(false)
    }
  }

  async function convertLocalFile() {
    if (!mediaAnalysis?.id) {
      setDownloadMessage('Analise um arquivo antes de converter.')
      return
    }

    setMediaBusy(true)
    setDownloadMessage('Convertendo vídeo com FFmpeg...')

    try {
      const response = await fetch('/api/media/convert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: mediaAnalysis.id,
          format: mediaFormat,
          resolution: mediaResolution
        })
      })

      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Falha na conversão.')

      const downloadResponse = await fetch(data.downloadUrl)
      if (!downloadResponse.ok) throw new Error('Não foi possível baixar o arquivo convertido.')

      const blob = await downloadResponse.blob()
      const objectUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      const safeName = (mediaFile?.name || 'video')
        .replace(/\.[^.]+$/, '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9-_]/g, '-')
        .slice(0, 80) || 'video'

      link.href = objectUrl
      link.download = `${safeName}-ftube.${mediaFormat}`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60000)

      setDownloadMessage('Conversão concluída! O download foi iniciado.')
    } catch (error) {
      setDownloadMessage(error instanceof Error ? error.message : 'Erro ao converter o vídeo.')
    } finally {
      setMediaBusy(false)
    }
  }

  async function downloadVideo(video: Video) {
    setDownloadMessage('')
    setDownloadFallbackUrl('')

    if (video.downloadAuthorized !== true) {
      setDownloadFallbackUrl(video.externalUrl || video.embedUrl || video.videoUrl || '')
      setDownloadMessage('O download direto não está autorizado para esta fonte. Abra o vídeo na plataforma de origem.')
      return
    }

    if (!video.videoUrl) {
      setDownloadFallbackUrl(video.externalUrl || video.embedUrl || '')
      setDownloadMessage('Esta fonte não fornece um arquivo direto autorizado para download. Abra o vídeo na plataforma de origem.')
      return
    }

    try {
      const media = new URL(video.videoUrl, window.location.href)

      if (!['http:', 'https:'].includes(media.protocol)) {
        throw new Error('Endereço de mídia inválido.')
      }

      const extension =
        media.pathname.match(/\\.(mp4|webm|mov|m4v|ogg|mp3|m4a)$/i)?.[1]?.toLowerCase() || 'mp4'

      const safeName = video.title
        .normalize('NFD')
        .replace(/[\\u0300-\\u036f]/g, '')
        .replace(/[^a-zA-Z0-9-_ ]/g, '')
        .trim()
        .replace(/\\s+/g, '-') || 'ftube-video'

      const endpoint = '/api/download/stream?url=' +
        encodeURIComponent(media.href) +
        '&name=' + encodeURIComponent(safeName)

      const link = document.createElement('a')
      link.href = endpoint
      link.download = safeName + '.' + extension
      link.style.display = 'none'
      document.body.appendChild(link)
      link.click()
      link.remove()

      setDownloadMessage('Solicitação enviada. O vídeo continua reproduzindo.')
    } catch (error) {
      setDownloadMessage(error instanceof Error ? error.message : 'Não foi possível iniciar o download.')
    }
  }

  function playVideo(id: number, keepQueue = false) {
    if (!keepQueue) {
      const currentVideo = allVideos.find(video => video.id === id)
      const terms = new Set(
        `${currentVideo?.title || ''} ${currentVideo?.channel || ''} ${currentVideo?.tag || ''}`
          .toLocaleLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .split(/[^a-z0-9]+/)
          .filter(word => word.length >= 3)
      )

      const related = currentVideo
        ? allVideos
            .filter(video => video.id !== id && Boolean(video.embedUrl?.includes('youtube')))
            .map(video => {
              const candidate = `${video.title} ${video.channel} ${video.tag || ''}`
                .toLocaleLowerCase()
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
              const overlap = candidate.split(/[^a-z0-9]+/).filter(word => terms.has(word)).length
              const sameChannel = video.channel === currentVideo.channel ? 3 : 0
              const sameCategory =
                currentVideo.category !== 'YouTube' && video.category === currentVideo.category ? 1 : 0
              return { video, score: overlap + sameChannel + sameCategory }
            })
            .filter(item => item.score > 0)
            .sort((x, y) => y.score - x.score)
            .slice(0, 6)
            .map(item => item.video.id)
        : []

      setPlaybackQueue([id, ...related])
    }
    setPreviousPage(page)
    setPlaying(id)
    setHistory(current => {
      const next = [id, ...current.filter(item => item !== id)].slice(0, 100)
      localStorage.setItem('ftube-history', JSON.stringify(next))
      return next
    })
    setPage('Assistir')
    window.scrollTo({ top: 0, left: 0, behavior: 'smooth' })
  }

  function navigate(destination: string) {
    setPage(destination)
    setCategory('Tudo')
    setSubmittedSearch('')
    if (destination !== 'Explorar') setSearch('')
  }

  async function doSearch() {
    const term = search.trim()

    setSubmittedSearch(term)
    setPage('Explorar')
    setCategory('Tudo')
    setSearchError('')
    setNextPageToken('')

    if (!term) return

    setIsSearching(true)

    try {
      const [youtubeResult, providerResult] = await Promise.allSettled([
        fetch(`/api/youtube/search?q=${encodeURIComponent(term)}`).then(async response => {
          const data = await response.json()
          if (!response.ok) throw new Error(data.error || `YouTube HTTP ${response.status}`)
          return data as YouTubeResponse
        }),
        fetch(`/api/providers/search?q=${encodeURIComponent(term)}`).then(async response => {
          const data = await response.json()
          if (!response.ok) throw new Error(data.error || `Provedores HTTP ${response.status}`)
          return data
        })
      ])

      const youtubeVideos = youtubeResult.status === 'fulfilled'
        ? (youtubeResult.value.items || [])
            .map(mapYouTubeVideo)
            .filter((video): video is Video => video !== null)
        : []

      const providerVideos = providerResult.status === 'fulfilled'
        ? ((providerResult.value as any).items || [])
            .map(mapProviderVideo)
            .filter((video: Video | null): video is Video => video !== null)
        : []

      const combined = [...providerVideos, ...youtubeVideos].sort((a, b) =>
        Number(Boolean(b.videoUrl && b.downloadAuthorized === true)) -
        Number(Boolean(a.videoUrl && a.downloadAuthorized === true))
      )
      const unique = combined.filter((video, index, list) =>
        list.findIndex(other =>
          other.id === video.id ||
          (video.externalUrl && other.externalUrl === video.externalUrl)
        ) === index
      )

      setRemoteVideos(unique)
      localStorage.setItem('ftube-remote-videos', JSON.stringify(unique))
      setNextPageToken(youtubeResult.status === 'fulfilled' ? (youtubeResult.value.nextPageToken || '') : '')

      if (unique.length === 0) {
        const errors = [
          youtubeResult.status === 'rejected' ? youtubeResult.reason?.message : '',
          providerResult.status === 'rejected' ? providerResult.reason?.message : ''
        ].filter(Boolean)
        setSearchError(errors.length
          ? `Não foi possível consultar as fontes agora. ${errors.join(' | ')}`
          : 'Nenhum vídeo encontrado nas fontes consultadas. Tente outra pesquisa.')
      } else if (youtubeResult.status === 'rejected' && providerResult.status === 'fulfilled') {
        setSearchError('Resultados de fontes independentes carregados. YouTube indisponível nesta consulta.')
      }
    } catch (error) {
      setSearchError(error instanceof Error ? error.message : 'Falha na busca.')
    } finally {
      setIsSearching(false)
    }
  }


  async function loadMoreVideos() {
    if (!submittedSearch || !nextPageToken || isLoadingMore) return
    setIsLoadingMore(true)
    setSearchError('')

    try {
      const response = await fetch(
        `/api/youtube/search?q=${encodeURIComponent(submittedSearch)}&pageToken=${encodeURIComponent(nextPageToken)}`
      )
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || `YouTube HTTP ${response.status}`)

      const fetched = ((data.items || []) as YouTubeSearchItem[])
        .map(mapYouTubeVideo)
        .filter((video): video is Video => video !== null)

      setRemoteVideos(current => {
        const combined = [...current, ...fetched]
        const unique = combined.filter((video, index, list) =>
          list.findIndex(other =>
            other.id === video.id ||
            (video.externalUrl && other.externalUrl === video.externalUrl)
          ) === index
        )
        localStorage.setItem('ftube-remote-videos', JSON.stringify(unique))
        return unique
      })

      setNextPageToken(data.nextPageToken || '')
      if (!fetched.length) setSearchError('O YouTube não retornou novos vídeos nesta página.')
    } catch (error) {
      setSearchError(error instanceof Error ? error.message : 'Falha ao carregar mais vídeos.')
    } finally {
      setIsLoadingMore(false)
    }
  }

  useEffect(() => {
    if (page !== 'Início') return

    let cancelled = false

    const categoryQueries: Record<string, string> = {
      'Tudo': 'vídeos populares Brasil melhores vídeos trending',
      'Música': 'videoclipes musicais oficiais shows ao vivo música popular',
      'Podcasts': 'podcasts brasileiros entrevistas cortes populares',
      'Games': 'gameplay jogos populares lançamentos walkthrough',
      'Tecnologia': 'tecnologia inteligência artificial reviews novidades gadgets',
      'Ao vivo': 'música ao vivo shows live Brasil',
      'Documentários': 'documentários natureza ciência história completos',
      'Natureza': 'natureza vida selvagem animais documentário 4K',
      'Esportes': 'melhores momentos esportes futebol highlights',
      'Filmes': 'trailers oficiais filmes cinema',
      'Comédia': 'comédia humor vídeos engraçados stand up'
    }

    async function loadHomeVideos() {
      setHomeLoading(true)
      setHomeError('')

      try {
        const term = categoryQueries[category] || categoryQueries['Tudo']
        const response = await fetch(
          `/api/youtube/search?q=${encodeURIComponent(term)}`
        )
        const result = await response.json()

        if (!response.ok) {
          throw new Error(result.error || `Erro HTTP ${response.status}`)
        }

        const data = result as YouTubeResponse
        const mapped = (data.items || [])
          .map(mapYouTubeVideo)
          .filter((video): video is Video => video !== null)
          .map(video => ({
            ...video,
            category: category === 'Tudo' ? 'YouTube' : category
          }))

        if (!cancelled) {
          setHomeVideos(mapped)
          if (mapped.length === 0) {
            setHomeError('Não encontramos recomendações nesta categoria.')
          }
        }
      } catch (error) {
        if (!cancelled) {
          setHomeError(
            error instanceof Error
              ? error.message
              : 'Não foi possível carregar as recomendações do YouTube.'
          )
        }
      } finally {
        if (!cancelled) setHomeLoading(false)
      }
    }

    loadHomeVideos()

    return () => {
      cancelled = true
    }
  }, [page, category])

  function clearHistory() {
    setHistory([])
    localStorage.setItem('ftube-history', '[]')
  }

  const baseVideos = page === 'Início'
    ? homeVideos
    : page === 'Favoritos'
    ? allVideos.filter(video => favorites.includes(video.id))
    : page === 'Histórico'
      ? history.map(id => allVideos.find(video => video.id === id)).filter(Boolean) as Video[]
    : allVideos

  const filteredVideos = page === 'Explorar' && submittedSearch
    ? remoteVideos.filter(video => category === 'Tudo' || video.category === category)
    : baseVideos.filter(video => {
        const term = search.toLowerCase().trim()
        const searchableText = `${video.title} ${video.channel} ${video.tag} ${video.category} ${video.description}`.toLocaleLowerCase('pt-BR')
        const matchesSearch = !term || searchableText.includes(term)
        const matchesCategory = category === 'Tudo' || video.category === category
        return matchesSearch && matchesCategory
      })

  const pageSubtitle: Record<string, string> = {
    'Início': 'Conteúdos selecionados para você',
    'Explorar': 'Explore novos conteúdos e descubra seus próximos favoritos',
    'Biblioteca': 'Sua coleção pessoal de vídeos',
    'Histórico': 'Vídeos que você abriu recentemente',
    'Favoritos': 'Seus vídeos favoritos reunidos',
    'Perfil': 'Sua conta e preferências',
    'Configurações': 'Preferências do aplicativo',
    'Assistir': 'Visualizando conteúdo',
  }

  function videoCards(items: Video[]) {
    return (
      <div className="video-grid">
        {items.map(video => (
          <article className="video-card" key={video.id}>
            <div className={`thumbnail ${video.color}`} onClick={() => playVideo(video.id)}>
              {video.thumbnailUrl && (
                <img
                  className="video-thumbnail-image"
                  src={video.thumbnailUrl}
                  alt={video.title}
                  loading="lazy"
                />
              )}
              <span className="thumb-tag">{video.tag}</span>
              <div className="thumb-number">{String(video.id).padStart(2, '0')}</div>
              <div className="thumb-play"><Play size={20} fill="currentColor" /></div>
              <span className="duration">{video.time}</span>
              <button className={`favorite-button ${favorites.includes(video.id) ? 'favorited' : ''}`} onClick={e => { e.stopPropagation(); toggleFavorite(video.id) }} aria-label="Alternar favorito">
                <Heart size={18} fill={favorites.includes(video.id) ? 'currentColor' : 'none'} />
              </button>
            </div>
            <div className="video-info">
              <div className="channel-avatar">{video.channel.charAt(0)}</div>
              <div className="video-text">
                <h3>{video.title}</h3>
                <p>{video.channel}</p>
              </div>
              {(video.videoUrl || video.externalUrl || video.embedUrl) && (
                <button
                  className="watch-download card-download"
                  onClick={e => { e.stopPropagation(); downloadVideo(video) }}
                  title="Baixar vídeo autorizado"
                >
                  <Download size={15} /> Baixar
                </button>
              )}
              <button className="more-button" onClick={() => toggleFavorite(video.id)} title="Adicionar/remover favorito">
                <Heart size={17} fill={favorites.includes(video.id) ? 'currentColor' : 'none'} />
              </button>
            </div>
          </article>
        ))}
      </div>
    )
  }

  const selectedVideo = allVideos.find(video => video.id === playing)

  const watchRecommendations = playbackQueue.length
    ? playbackQueue.slice(1).map(id => allVideos.find(video => video.id === id))
        .filter((video): video is Video => Boolean(video))
    : []

  function playNextVisibleVideo() {
    if (!selectedVideo) return
    const index = playbackQueue.indexOf(selectedVideo.id)
    const nextId = index >= 0 ? playbackQueue[index + 1] : watchRecommendations[0]?.id
    if (nextId !== undefined) playVideo(nextId, true)
  }

  function playPreviousVisibleVideo() {
    if (!selectedVideo) return
    const index = playbackQueue.indexOf(selectedVideo.id)
    if (index > 0) playVideo(playbackQueue[index - 1], true)
  }

  useEffect(() => {
    const videoId = selectedVideo?.embedUrl
      ?.match(/(?:youtube(?:-nocookie)?\.com\/embed\/|youtu\.be\/)([^?&/]+)/)?.[1]

    if (page !== 'Assistir' || !videoId || !selectedVideo?.embedUrl?.includes('youtube')) return

    let cancelled = false

    const initializePlayer = () => {
      if (cancelled || !youtubeHostRef.current || !window.YT?.Player) return

      if (youtubePlayerRef.current) {
        try { youtubePlayerRef.current.destroy() } catch {}
        youtubePlayerRef.current = null
      }

      youtubePlayerRef.current = new window.YT.Player(youtubeHostRef.current, {
        videoId,
        playerVars: {
          autoplay: 1,
          controls: 1,
          playsinline: 1,
          rel: 0,
          modestbranding: 1
        },
        events: {
          onReady: (event: any) => {
            try {
              event.target.unMute()
              event.target.setVolume(80)
              event.target.playVideo()
            } catch {}
          },
          onStateChange: (event: any) => {
            if (event.data === window.YT?.PlayerState?.ENDED && !cancelled) {
              playNextVisibleVideo()
            }
          }
        }
      })
    }

    if (window.YT?.Player) {
      initializePlayer()
    } else {
      if (!document.getElementById('ftube-youtube-iframe-api')) {
        const script = document.createElement('script')
        script.id = 'ftube-youtube-iframe-api'
        script.src = 'https://www.youtube.com/iframe_api'
        document.head.appendChild(script)
      }

      const previousReady = window.onYouTubeIframeAPIReady
      window.onYouTubeIframeAPIReady = () => {
        if (typeof previousReady === 'function') previousReady()
        initializePlayer()
      }
    }

    return () => {
      cancelled = true
      if (youtubePlayerRef.current) {
        try { youtubePlayerRef.current.destroy() } catch {}
        youtubePlayerRef.current = null
      }
    }
  }, [page, playing])

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-icon"><Play size={20} fill="currentColor" /></span>
          <span>F<span className="brand-accent">Tube</span></span>
        </div>
        <div className="nav-label">MENU PRINCIPAL</div>
        <nav>
          {[
            { name: 'Início', icon: Home },
            { name: 'Explorar', icon: Compass },
            { name: 'Biblioteca', icon: Library },
            { name: 'Histórico', icon: History },
            { name: 'Favoritos', icon: Heart },
            { name: 'Downloads', icon: Download },
          ].map(({ name, icon: Icon }) => (
            <button key={name} className={`nav-item ${page === name ? 'active' : ''}`} onClick={() => navigate(name)}>
              <Icon size={19} /> {name}
            </button>
          ))}
        </nav>
        <button className={`nav-item ${page === 'Conta' ? 'active' : ''}`} onClick={() => navigate('Conta')}>
          <UserCircle size={19} /> Conta e acesso
        </button>
        <div className="sidebar-bottom">
          <button className={`nav-item ${page === 'Configurações' ? 'active' : ''}`} onClick={() => navigate('Configurações')}><Settings size={19} /> Configurações</button>
          <button className="profile profile-click" onClick={() => navigate('Conta')}>
            <div className="avatar">F</div>
            <div><strong>Minha conta</strong><small>Abrir meu perfil</small></div>
          </button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="mobile-brand">FTube</div>
          <div className="search-box">
            <Search size={19} />
            <input value={search} onChange={e => setSearch(e.target.value)} onKeyDown={e => e.key === 'Enter' && doSearch()} placeholder="Pesquisar vídeos, canais e muito mais..." />
            {search && <button className="clear-search" onClick={() => { setSearch(''); setSubmittedSearch('') }} aria-label="Limpar busca"><X size={16}/></button>}
            <button className="search-submit" onClick={doSearch} disabled={isSearching}>{isSearching ? "Buscando..." : "Buscar"}</button>
          </div>
          <button className="open-link-button" onClick={() => navigate('Adicionar vídeo')}>+ Adicionar vídeo</button>
          <button className="open-link-button" onClick={() => { setDirectUrl(''); setSubmittedDirectUrl(''); setPage('Abrir vídeo') }}>Abrir vídeo por link</button>
          <button className="account-button" onClick={() => navigate('Conta')}>Minha conta</button>
        </header>

        {page === 'Adicionar vídeo' ? (
          <section className="page-content watch-page">
            <button className="back-button" onClick={() => navigate('Biblioteca')}><ArrowLeft size={17}/> Voltar</button>
            <div className="section-heading"><div><h2>Adicionar vídeo à coleção</h2><p>Salve um link direto de vídeo na sua biblioteca.</p></div></div>
            <form className="add-video-form" onSubmit={addCustomVideo}>
              <label>Título do vídeo</label>
              <input required maxLength={120} value={newTitle} onChange={e => setNewTitle(e.target.value)} placeholder="Digite o título"/>
              <label>Link direto do vídeo</label>
              <input required type="url" value={newUrl} onChange={e => setNewUrl(e.target.value)} placeholder="https://site.com/video.mp4"/>
              <label>Categoria</label>
              <select value={newCategory} onChange={e => setNewCategory(e.target.value)}>
                {categories.filter(c => c !== 'Tudo').map(c => <option key={c} value={c}>{c}</option>)}
              </select>
              <label>Descrição</label>
              <textarea rows={4} value={newDescription} onChange={e => setNewDescription(e.target.value)} placeholder="Sobre esse vídeo (opcional)"/>
              <button type="submit" className="explore-button"><Bookmark size={16}/> Salvar na biblioteca</button>
            </form>
            <div className="notice-box">Use um link direto de mídia, como MP4, que permita reprodução no navegador. Links de páginas comuns não funcionam como arquivos de vídeo.</div>
          </section>
        ) : page === 'Abrir vídeo' ? (
          <section className="page-content watch-page direct-watch-page">
            <button className="back-button" onClick={() => navigate('Explorar')}><ArrowLeft size={17}/> Voltar</button>
            <div className="section-heading">
              <div>
                <h2>Reproduzir vídeo por link</h2>
                <p>Insira um endereço direto de vídeo compatível.</p>
              </div>
            </div>

            <form className="direct-url-form" onSubmit={e => { e.preventDefault(); setSubmittedDirectUrl(directUrl.trim()) }}>
              <input
                type="url"
                required
                placeholder="https://exemplo.com/video.mp4"
                value={directUrl}
                onChange={e => setDirectUrl(e.target.value)}
              />
              <button type="submit" className="explore-button"><Play size={16}/> Reproduzir</button>
            </form>

            {submittedDirectUrl && (
              <div className="direct-player-container">
                <video className="direct-video" src={submittedDirectUrl} controls autoPlay playsInline />
                <p className="watch-description">
                  Se o vídeo não tocar, a fonte pode não permitir reprodução externa ou usar um formato não suportado.
                </p>
              </div>
            )}

            <div className="notice-box">
              Compatível com links diretos de mídia, como MP4 e outros formatos suportados pelo navegador.
              Links de páginas de plataformas não são necessariamente links diretos de vídeo.
            </div>
          </section>
        ) : page === 'Assistir' && selectedVideo ? (
          <section className="page-content watch-page">
            <div className="watch-actions">
              <button className="back-button" onClick={() => { setPlaying(null); setPage(previousPage) }}><ArrowLeft size={17}/> Sair do vídeo</button>
              <button className="watch-home-button" onClick={() => { setPlaying(null); navigate('Início') }}><Home size={16}/> Início</button>
            </div>
            {selectedVideo.videoUrl ? (
              <div className="direct-player-container">
                <video
                  className="direct-video"
                  src={selectedVideo.videoUrl}
                  controls
                  autoPlay
                  playsInline
                  onLoadedMetadata={event => {
                    const savedTime = watchProgress[selectedVideo.id] || 0
                    const duration = event.currentTarget.duration

                    if (
                      savedTime > 0 &&
                      Number.isFinite(duration) &&
                      savedTime < duration - 3
                    ) {
                      event.currentTarget.currentTime = savedTime
                    }
                  }}
                  onTimeUpdate={event => {
                    saveVideoProgress(selectedVideo.id, event.currentTarget.currentTime)
                  }}
                  onPause={event => {
                    saveVideoProgress(selectedVideo.id, event.currentTarget.currentTime)
                  }}
                  onEnded={() => {
                    clearVideoProgress(selectedVideo.id)
                    playNextVisibleVideo()
                  }}
                />
                {watchProgress[selectedVideo.id] > 0 && (
                  <p className="watch-description">
                    Seu progresso é salvo automaticamente neste dispositivo.
                  </p>
                )}
              </div>
            ) : selectedVideo.embedUrl ? (
              <div className="direct-player-container ftube-youtube-player">
                <div className="ftube-youtube-host" ref={youtubeHostRef} />
                <div className="ftube-youtube-skip-controls">
                  <button type="button" onClick={playPreviousVisibleVideo}
                    disabled={!playbackQueue.length || playbackQueue.indexOf(selectedVideo.id) <= 0}
                    aria-label="Vídeo anterior" title="Vídeo anterior">⏮</button>
                  <button type="button" onClick={playNextVisibleVideo}
                    disabled={!playbackQueue.length || playbackQueue.indexOf(selectedVideo.id) >= playbackQueue.length - 1}
                    aria-label="Próximo vídeo" title="Próximo vídeo">⏭</button>
                </div>
                {selectedVideo.externalUrl && (
                  <a
                    className="external-video-link"
                    href={selectedVideo.externalUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Abrir na plataforma de origem
                  </a>
                )}
              </div>
            ) : (
              <div className={`watch-player ${selectedVideo.color}`}>
                <div className="watch-placeholder">
                  <Play size={45} fill="currentColor"/>
                  <h2>FTube</h2>
                  <p>Prévia de demonstração</p>
                </div>
              </div>
            )}
            <h1 className="watch-title">{selectedVideo.title}</h1>
            <div className="watch-meta">
              <span>{selectedVideo.channel}</span>
              <span><Clock size={15}/> {selectedVideo.time}</span>
              <button className="watch-fav" onClick={() => toggleFavorite(selectedVideo.id)}><Heart size={17} fill={favorites.includes(selectedVideo.id) ? 'currentColor' : 'none'}/> {favorites.includes(selectedVideo.id) ? 'Favoritado' : 'Favoritar'}</button>
              <button className="watch-download" onClick={() => downloadVideo(selectedVideo)}>
                <Download size={17}/> Baixar vídeo
              </button>
            </div>
            {downloadMessage && (
              <div className="download-message" role="status">
                <p>{downloadMessage}</p>
                {downloadFallbackUrl && (
                  <a href={downloadFallbackUrl} target="_blank" rel="noopener noreferrer">
                    Abrir vídeo na plataforma de origem
                  </a>
                )}
              </div>
            )}

            

            <p className="watch-description">{selectedVideo.description}</p>
            {!selectedVideo.videoUrl && !selectedVideo.embedUrl && <div className="notice-box">Este conteúdo é uma prévia de demonstração.</div>}
            {watchRecommendations.length > 0 && (
              <>
                <h2 className="subheading">Mais vídeos do YouTube</h2>
                {videoCards(watchRecommendations)}
              </>
            )}
          </section>
        ) : page === 'Perfil' ? (
          <section className="page-content">
            <div className="section-heading"><div><h2>Meu perfil</h2><p>{pageSubtitle[page]}</p></div></div>
            <div className="profile-page-card">
              <div className="profile-large-avatar">F</div>
              <h2>Bem-vindo ao FTube</h2>
              <p>Seu espaço pessoal para explorar e organizar vídeos.</p>
              <div className="profile-stats">
                <div><strong>{favorites.length}</strong><span>Favoritos</span></div>
                <div><strong>{history.length}</strong><span>Assistidos</span></div>
              </div>
              <button className="explore-button" onClick={() => navigate('Biblioteca')}>Abrir minha biblioteca <Library size={16}/></button>
            </div>
          </section>
        ) : page === 'Configurações' ? (
          <section className="page-content">
            <div className="section-heading"><div><h2>Configurações</h2><p>{pageSubtitle[page]}</p></div></div>
            <div className="settings-list">
              <div className="settings-item"><Settings size={20}/><div><strong>Aplicativo</strong><p>FTube • versão de desenvolvimento</p></div></div>
              <div className="settings-item"><Heart size={20}/><div><strong>Seus favoritos</strong><p>{favorites.length} vídeos salvos</p></div><button onClick={() => navigate('Favoritos')}>Ver</button></div>
              <div className="settings-item"><History size={20}/><div><strong>Histórico</strong><p>{history.length} vídeos registrados</p></div><button onClick={() => navigate('Histórico')}>Ver</button></div>
              <div className="settings-item"><Trash2 size={20}/><div><strong>Limpar histórico</strong><p>Apaga os vídeos registrados neste navegador.</p></div><button onClick={clearHistory}>Limpar</button></div>
            </div>
          </section>
        ) : (
          <>
            {page === 'Início' && (
              <section className="welcome">
                <div className="welcome-content">
                  <span className="eyebrow"><span className="pulse" /> UM NOVO JEITO DE ASSISTIR</span>
                  <h1>Seu universo.<br /><span>Seus vídeos.</span></h1>
                  <p>Todo o conteúdo que você ama, em um só lugar.</p>
                  <button className="explore-button" onClick={() => navigate('Explorar')}>Começar a explorar <Play size={16} fill="currentColor" /></button>
                </div>
                <div className="hero-orb orb-one" /><div className="hero-orb orb-two" /><div className="hero-orb orb-three" />
                <div className="hero-brand">F<span>T</span></div>
              </section>
            )}

            {page === 'Biblioteca' && (
              <section className="library-summary">
                <div className="library-tile" onClick={() => navigate('Favoritos')}><Heart size={22}/><strong>{favorites.length}</strong><span>Favoritos</span><small>Ver coleção <ArrowLeft size={13}/></small></div>
                <div className="library-tile" onClick={() => navigate('Histórico')}><History size={22}/><strong>{history.length}</strong><span>Histórico</span><small>Ver vídeos vistos <ArrowLeft size={13}/></small></div>
              </section>
            )}

            
          {page === 'Downloads' && (
            <section className="ftube-downloads-page">
              <div className="ftube-downloads-hero">
                <div className="ftube-downloads-icon">↓</div>
                <h2>Downloads do FTube</h2>
                <p>Gerencie seus vídeos baixados pelo aplicativo.</p>
              </div>
              <div className="ftube-downloads-stats">
                <div><strong>0</strong><span>Em andamento</span></div>
                <div><strong>0</strong><span>Concluídos</span></div>
                <div><strong>0</strong><span>Na fila</span></div>
              </div>
              <div className="ftube-downloads-empty">
                <div className="ftube-downloads-empty-icon">↓</div>
                <h3>Nenhum download ainda</h3>
                <p>Os downloads gerenciados pelo FTube aparecerão aqui.</p>
                <button className="explore-button" onClick={() => navigate('Explorar')}>Explorar vídeos</button>
              </div>
            </section>
          )}

              <section className={`content-section ${page === "Downloads" ? "downloads-catalog-hidden" : ""}`}>
              {(page === 'Início' || page === 'Explorar') && (
                <div className="category-row">
                  {categories.map(c => (
                    <button key={c} onClick={() => setCategory(c)} className={`category ${category === c ? 'selected' : ''}`}>{c}</button>
                  ))}
                </div>
              )}
              <div className="section-heading">
                <div>
                  <h2>{page === 'Biblioteca' ? 'Coleção da biblioteca' : page === 'Favoritos' ? 'Seus favoritos' : page === 'Histórico' ? 'Seu histórico' : page === 'Explorar' ? (submittedSearch ? `Resultados: ${submittedSearch}` : 'Explore vídeos') : 'Descubra algo novo'}</h2>
                  <p>{pageSubtitle[page] || pageSubtitle['Início']}</p>
                </div>
                <span className="live-label">● F TUBE</span>
              </div>
              {searchError && (
                <div className="notice-box search-error" role="alert">{searchError}</div>
              )}

              {homeError && page === 'Início' && (
                <div className="notice-box search-error" role="alert">{homeError}</div>
              )}

              {homeLoading && page === 'Início' && (
                <div className="search-status" role="status" aria-live="polite">
                  <span className="search-spinner" />
                  Carregando recomendações do YouTube...
                </div>
              )}

              {isSearching && page === 'Explorar' && (
                <div className="search-status" role="status" aria-live="polite">
                  <span className="search-spinner" />
                  Procurando vídeos para você...
                </div>
              )}

              {page === 'Biblioteca' ? (
                <>
                  <h3 className="library-subheading"><Bookmark size={16}/> Meus vídeos adicionados</h3>
                  {videoCards(customVideos)}
                  {customVideos.length === 0 && <p className="library-empty">Você ainda não adicionou vídeos. Use “Adicionar vídeo” para criar sua coleção.</p>}
                  <h3 className="library-subheading"><Heart size={16}/> Favoritos</h3>
                  {videoCards(allVideos.filter(v => favorites.includes(v.id)))}
                  {favorites.length === 0 && <p className="library-empty">Você ainda não salvou favoritos. Clique no coração de qualquer vídeo.</p>}
                  <h3 className="library-subheading"><History size={16}/> Assistidos recentemente</h3>
                  {videoCards(history.map(id => allVideos.find(v => v.id === id)).filter(Boolean) as Video[])}
                  {history.length === 0 && <p className="library-empty">Seu histórico ainda está vazio. Abra um vídeo para ele aparecer aqui.</p>}
                </>
              ) : (
                page === 'Explorar' && submittedSearch && isSearching
                  ? null
                  : videoCards(filteredVideos)
              )}


              {page === 'Explorar' && submittedSearch && nextPageToken && (
                <div className="load-more-container">
                  <button
                    className="explore-button"
                    onClick={loadMoreVideos}
                    disabled={isLoadingMore}
                  >
                    {isLoadingMore ? 'Carregando...' : 'Carregar mais vídeos do YouTube'}
                  </button>
                </div>
              )}

              {page !== 'Biblioteca' && !isSearching && !homeLoading && filteredVideos.length === 0 && (
                <div className="empty-state">
                  <div className="empty-icon"><Search size={25}/></div>
                  <h3>{page === 'Favoritos' ? 'Nenhum favorito ainda' : page === 'Histórico' ? 'Histórico vazio' : 'Nenhum vídeo encontrado'}</h3>
                  <p>{page === 'Favoritos' ? 'Clique no coração dos vídeos para salvá-los aqui.' : page === 'Histórico' ? 'Abra algum vídeo para registrá-lo no histórico.' : 'Tente outra pesquisa ou escolha uma categoria diferente.'}</p>
                  <button className="explore-button" onClick={() => { setSearch(''); setSubmittedSearch(''); setCategory('Tudo'); navigate('Explorar') }}>Explorar vídeos <Compass size={16}/></button>
                </div>
              )}
            </section>
          </>
        )}

        {page === 'Conta' && (
          <section className="ftube-account-page">
            <div className="ftube-account-card">
              <div className="ftube-account-heading">
                <UserCircle size={34} />
                <div>
                  <h2>{account ? 'Sua conta FTube' : 'Entre no FTube'}</h2>
                  <p>{account ? 'Sua conta está conectada.' : 'Entre ou crie sua conta para acessar seus recursos.'}</p>
                </div>
              </div>

              {account ? (
                <>
                  <div className="ftube-account-details">
                    <p><strong>Nome:</strong> {account.name}</p>
                    <p><strong>E-mail:</strong> {account.email}</p>
                    <p><strong>Perfil:</strong> {account.role === 'owner' ? 'Proprietário' : 'Usuário'}</p>
                  </div>
                  <section className="ftube-youtube-account">
                    <h3>Minha conta do YouTube</h3>
                    {youtubeAccountMessage && <p>{youtubeAccountMessage}</p>}
                    {youtubeAccount?.connected && <>
                      <p><strong>Canal:</strong> {youtubeAccount.channel?.snippet?.title || 'Canal não identificado'}</p>
                      <p><strong>Inscrições carregadas:</strong> {youtubeAccount.subscriptions?.length || 0}</p>
                      <p><strong>Playlists carregadas:</strong> {youtubeAccount.playlists?.length || 0}</p>
                      {youtubeAccount.subscriptions?.length > 0 && <div>
                        <strong>Seus canais inscritos</strong>
                        {youtubeAccount.subscriptions.map((item: any) => <p key={item.id}>{item.snippet?.title || 'Canal'}</p>)}
                      </div>}
                      {youtubeAccount.playlists?.length > 0 && <div>
                        <strong>Suas playlists</strong>
                        {youtubeAccount.playlists.map((item: any) => <p key={item.id}>{item.snippet?.title || 'Playlist'}</p>)}
                      </div>}
                    </>}
                  </section>
                  <div className="ftube-account-actions">
                    {account.role === 'owner' && (
                      <button className="explore-button" onClick={loadAdminUsers}>
                        <ShieldCheck size={17} /> Carregar painel do proprietário
                      </button>
                    )}
                    <button className="explore-button" onClick={logoutAccount}>
                      <LogOut size={17} /> Sair da conta
                    </button>
                  </div>
                  {account.role === 'owner' && adminUsers.length > 0 && (
                    <div className="ftube-admin-users">
                      <h3>Usuários cadastrados ({adminUsers.length})</h3>
                      {adminUsers.map(user => (
                        <div className="ftube-admin-user" key={user.id}>
                          <span>{user.name}<small>{user.email}</small></span>
                          <strong>{user.role === 'owner' ? 'Proprietário' : 'Usuário'}</strong>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="ftube-auth-switch">
                    <button type="button" className={authMode === 'login' ? 'selected' : ''} onClick={() => { setAuthMode('login'); setAuthMessage('') }}>Entrar</button>
                    <button type="button" className={authMode === 'register' ? 'selected' : ''} onClick={() => { setAuthMode('register'); setAuthMessage('') }}>Criar conta</button>
                  </div>
                  <button
                    type="button"
                    className="explore-button"
                    onClick={() => window.location.assign('/api/auth/google/start')}
                    style={{ marginBottom: 18, background: '#fff', color: '#202124', border: '1px solid #dadce0' }}
                  >
                    <LogIn size={18} /> Continuar com Google
                  </button>
                  <form className="ftube-auth-form" onSubmit={submitAccount}>
                    {authMode === 'register' && (
                      <label>Nome
                        <input value={authName} onChange={e => setAuthName(e.target.value)} required minLength={2} autoComplete="name" placeholder="Seu nome" />
                      </label>
                    )}
                    <label>E-mail
                      <input type="email" value={authEmail} onChange={e => setAuthEmail(e.target.value)} required autoComplete="email" placeholder="voce@email.com" />
                    </label>
                    <label>Senha
                      <input type="password" value={authPassword} onChange={e => setAuthPassword(e.target.value)} required minLength={authMode === 'register' ? 10 : 1} autoComplete={authMode === 'login' ? 'current-password' : 'new-password'} placeholder={authMode === 'register' ? 'Mínimo de 10 caracteres' : 'Sua senha'} />
                    </label>
                    <button className="explore-button" type="submit" disabled={authBusy}>
                      <LogIn size={17} /> {authBusy ? 'Aguarde...' : authMode === 'login' ? 'Entrar na conta' : 'Criar minha conta'}
                    </button>
                  </form>
                </>
              )}
              {authMessage && <p className="ftube-auth-message" role="status">{authMessage}</p>}
            </div>
          </section>
        )}

        <footer>FTube <span>•</span> Seu universo de vídeos.</footer>
      </main>
    </div>
  )
}

export default App
