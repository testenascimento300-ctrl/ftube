import { Search, Home, Compass, Library, History, Heart, Settings, Play } from 'lucide-react'

const categories = ['Tudo', 'Música', 'Podcasts', 'Games', 'Tecnologia', 'Ao vivo', 'Documentários']

const videos = [
  { title: 'O universo que ainda não conhecemos', channel: 'Cosmos • Ciência', time: '28:42', color: 'cosmos', tag: 'CIÊNCIA' },
  { title: 'Como a tecnologia está mudando o futuro', channel: 'Next Lab', time: '19:08', color: 'tech', tag: 'TECNOLOGIA' },
  { title: 'Uma jornada sonora sem limites', channel: 'Frequency', time: '46:15', color: 'music', tag: 'MÚSICA' },
  { title: 'Explorando lugares incríveis do planeta', channel: 'Wild Earth', time: '32:51', color: 'nature', tag: 'EXPLORE' },
  { title: 'O mundo dos games em outra perspectiva', channel: 'Level Up', time: '21:34', color: 'games', tag: 'GAMES' },
  { title: 'Ideias que podem mudar sua vida', channel: 'Mindset', time: '15:27', color: 'mind', tag: 'IDEIAS' },
]

function App() {
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand-icon"><Play size={20} fill="currentColor" /></span><span>F<span className="brand-accent">Tube</span></span></div>
        <div className="nav-label">MENU PRINCIPAL</div>
        <nav>
          <a className="nav-item active"><Home size={19} /> Início</a>
          <a className="nav-item"><Compass size={19} /> Explorar</a>
          <a className="nav-item"><Library size={19} /> Biblioteca</a>
          <a className="nav-item"><History size={19} /> Histórico</a>
          <a className="nav-item"><Heart size={19} /> Favoritos</a>
        </nav>
        <div className="sidebar-bottom"><a className="nav-item"><Settings size={19} /> Configurações</a><div className="profile"><div className="avatar">F</div><div><strong>Minha conta</strong><small>Bem-vindo ao FTube</small></div></div></div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="mobile-brand">FTube</div>
          <div className="search-box"><Search size={19} /><input placeholder="Pesquisar vídeos, canais e muito mais..." /><kbd>⌕</kbd></div>
          <button className="account-button">Entrar</button>
        </header>

        <section className="welcome">
          <div className="welcome-content">
            <span className="eyebrow"><span className="pulse" /> UM NOVO JEITO DE ASSISTIR</span>
            <h1>Seu universo.<br /><span>Seus vídeos.</span></h1>
            <p>Todo o conteúdo que você ama, em um só lugar.</p>
            <button className="explore-button">Começar a explorar <Play size={16} fill="currentColor" /></button>
          </div>
          <div className="hero-orb orb-one" /><div className="hero-orb orb-two" /><div className="hero-orb orb-three" />
          <div className="hero-brand">F<span>T</span></div>
        </section>

        <section className="content-section">
          <div className="category-row">{categories.map((c, i) => <button key={c} className={`category ${i === 0 ? 'selected' : ''}`}>{c}</button>)}</div>
          <div className="section-heading"><div><h2>Descubra algo novo</h2><p>Conteúdos selecionados para você</p></div><span className="live-label">● FEED</span></div>
          <div className="video-grid">
            {videos.map((video, i) => (
              <article className="video-card" key={video.title}>
                <div className={`thumbnail ${video.color}`}>
                  <span className="thumb-tag">{video.tag}</span>
                  <div className="thumb-number">0{i + 1}</div>
                  <div className="thumb-play"><Play size={20} fill="currentColor" /></div>
                  <span className="duration">{video.time}</span>
                </div>
                <div className="video-info"><div className="channel-avatar">{video.channel.charAt(0)}</div><div><h3>{video.title}</h3><p>{video.channel}</p></div><button className="more-button">···</button></div>
              </article>
            ))}
          </div>
        </section>
        <footer>FTube <span>•</span> Seu universo de vídeos.</footer>
      </main>
    </div>
  )
}

export default App
