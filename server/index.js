import { searchMediaProviders, getMediaProviderStatus } from './providers-search.js'
let handleAuthRequest
import { createServer } from 'node:http'
import {
  readFileSync, existsSync, createWriteStream,
  mkdirSync, unlinkSync, statSync, createReadStream
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, extname, resolve, sep } from 'node:path'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { Transform, Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

if (existsSync('.env')) {
  const env = readFileSync('.env', 'utf8')
  for (const line of env.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2].replace(/^["']|["']$/g, '')
    }
  }
}

const { initDatabase } = await import('./database.js')
if (process.env.DATABASE_URL || process.env.NODE_ENV === 'production') {
  await initDatabase()
}

const { handleAuthRequest: authHandler } = await import('./auth.js')
handleAuthRequest = authHandler

const PORT = Number(process.env.PORT || process.env.API_PORT || 3001)
const MAX_UPLOAD = 500 * 1024 * 1024
const TEMP_DIR = join(tmpdir(), 'ftube-media')

mkdirSync(TEMP_DIR, { recursive: true })

const uploads = new Map()
const outputs = new Map()

function json(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8'
  })
  res.end(JSON.stringify(data))
}

function run(command, args, timeout = 120000) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''

    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      reject(new Error('Tempo limite do processamento excedido.'))
    }, timeout)

    child.stdout.on('data', chunk => {
      stdout += chunk.toString()
    })

    child.stderr.on('data', chunk => {
      stderr += chunk.toString()
    })

    child.on('error', error => {
      clearTimeout(timer)
      reject(error)
    })

    child.on('close', code => {
      clearTimeout(timer)
      if (code === 0) resolve({ stdout, stderr })
      else reject(new Error(stderr.slice(-3000) || `Processo terminou com código ${code}.`))
    })
  })
}

async function saveUpload(req, filePath) {
  let size = 0

  const limiter = new Transform({
    transform(chunk, encoding, callback) {
      size += chunk.length

      if (size > MAX_UPLOAD) {
        callback(new Error('Arquivo maior que o limite de 500 MB.'))
        return
      }

      callback(null, chunk)
    }
  })

  await pipeline(req, limiter, createWriteStream(filePath, { flags: 'wx' }))

  if (size === 0) {
    throw new Error('O arquivo enviado está vazio.')
  }

  return size
}

async function analyzeFile(filePath) {
  const { stdout } = await run('ffprobe', [
    '-v', 'error',
    '-show_format',
    '-show_streams',
    '-of', 'json',
    filePath
  ])

  const data = JSON.parse(stdout)
  const video = data.streams?.find(stream => stream.codec_type === 'video')
  const audio = data.streams?.find(stream => stream.codec_type === 'audio')

  if (!video) {
    throw new Error('Nenhuma faixa de vídeo foi encontrada no arquivo.')
  }

  const height = Number(video.height || 0)
  const presets = [2160, 1440, 1080, 720, 480, 360, 240]

  return {
    container: data.format?.format_name || 'desconhecido',
    duration: Number(data.format?.duration || 0),
    size: Number(data.format?.size || 0),
    video: {
      codec: video.codec_name || 'desconhecido',
      width: video.width || null,
      height: height || null,
      resolution: height ? `${height}p` : 'desconhecida',
      bitrate: Number(video.bit_rate || 0)
    },
    audio: audio ? {
      codec: audio.codec_name || 'desconhecido',
      channels: audio.channels || null,
      sampleRate: audio.sample_rate || null
    } : null,
    conversion: {
      formats: ['mp4', 'webm', 'mkv'],
      resolutions: [
        { value: 'original', label: 'Original' },
        ...presets
          .filter(value => height && value < height)
          .map(value => ({ value, label: `${value}p` }))
      ]
    }
  }
}

function cleanupExpired() {
  const expiration = Date.now() - 2 * 60 * 60 * 1000

  for (const [id, item] of uploads) {
    if (item.createdAt < expiration) {
      try { unlinkSync(item.path) } catch {}
      uploads.delete(id)
    }
  }

  for (const [id, item] of outputs) {
    if (item.createdAt < expiration) {
      try { unlinkSync(item.path) } catch {}
      outputs.delete(id)
    }
  }
}

setInterval(cleanupExpired, 30 * 60 * 1000).unref()

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`)

  try {
    if (await handleAuthRequest(req, res, url)) return

    if (url.pathname === '/api/health' && req.method === 'GET') {
      return json(res, 200, { ok: true, service: 'FTube API' })
    }

    // Upload e análise de arquivo local enviado pelo usuário.
    if (url.pathname === '/api/media/analyze' && req.method === 'POST') {
      const contentLength = Number(req.headers['content-length'] || 0)

      if (contentLength > MAX_UPLOAD) {
        return json(res, 413, { error: 'Limite de upload: 500 MB.' })
      }

      const id = randomUUID()
      const filePath = join(TEMP_DIR, `${id}.input`)

      try {
        const size = await saveUpload(req, filePath)
        const metadata = await analyzeFile(filePath)

        uploads.set(id, {
          path: filePath,
          size,
          metadata,
          createdAt: Date.now()
        })

        return json(res, 200, {
          id,
          filename: (url.searchParams.get('filename') || 'video').slice(0, 120),
          size,
          ...metadata
        })
      } catch (error) {
        try { unlinkSync(filePath) } catch {}
        const status = error.message.includes('500 MB') ? 413 : 400
        return json(res, status, { error: error.message })
      }
    }

    // Conversão com formatos e resoluções validados.
    if (url.pathname === '/api/media/convert' && req.method === 'POST') {
      let body = ''

      for await (const chunk of req) {
        body += chunk.toString()
        if (body.length > 10000) {
          return json(res, 413, { error: 'Requisição muito grande.' })
        }
      }

      let data
      try {
        data = JSON.parse(body)
      } catch {
        return json(res, 400, { error: 'JSON inválido.' })
      }

      const input = uploads.get(data.id)
      if (!input) {
        return json(res, 404, { error: 'Arquivo não encontrado. Envie novamente.' })
      }

      const format = String(data.format || '').toLowerCase()
      const resolution = String(data.resolution || 'original')

      if (!['mp4', 'webm', 'mkv'].includes(format)) {
        return json(res, 400, { error: 'Formato de saída não permitido.' })
      }

      const sourceHeight = input.metadata.video.height

      if (
        resolution !== 'original' &&
        (!/^(240|360|480|720|1080|1440|2160)$/.test(resolution) ||
          Number(resolution) > sourceHeight)
      ) {
        return json(res, 400, { error: 'Resolução inválida ou superior à original.' })
      }

      const outputId = randomUUID()
      const outputPath = join(TEMP_DIR, `${outputId}.${format}`)

      let args = [
        '-hide_banner', '-loglevel', 'error', '-y',
        '-i', input.path,
        '-map', '0:v:0',
        '-map', '0:a?',
      ]

      if (resolution !== 'original') {
        args.push('-vf', `scale=-2:${resolution}`)
      }

      if (format === 'mp4') {
        args.push(
          '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23',
          '-c:a', 'aac', '-b:a', '128k',
          '-movflags', '+faststart'
        )
      } else if (format === 'mkv') {
        args.push(
          '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23',
          '-c:a', 'aac', '-b:a', '128k'
        )
      } else {
        args.push(
          '-c:v', 'libvpx-vp9', '-crf', '32', '-b:v', '0',
          '-c:a', 'libopus', '-b:a', '128k'
        )
      }

      args.push(outputPath)

      try {
        await run('ffmpeg', args, 15 * 60 * 1000)

        const outputStat = statSync(outputPath)
        outputs.set(outputId, {
          path: outputPath,
          format,
          size: outputStat.size,
          createdAt: Date.now()
        })

        return json(res, 200, {
          id: outputId,
          format,
          size: outputStat.size,
          downloadUrl: `/api/media/download/${outputId}`
        })
      } catch (error) {
        try { unlinkSync(outputPath) } catch {}
        console.error('Erro FFmpeg:', error.message)
        return json(res, 500, { error: 'Falha na conversão. Verifique os codecs do FFmpeg.' })
      }
    }

    // Download do arquivo convertido.
    if (url.pathname.startsWith('/api/media/download/') && req.method === 'GET') {
      const id = url.pathname.split('/').pop()
      const output = outputs.get(id)

      if (!output) {
        return json(res, 404, { error: 'Arquivo convertido não encontrado ou expirado.' })
      }

      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Length': output.size,
        'Content-Disposition': `attachment; filename="ftube-video.${output.format}"`
      })

      const stream = createReadStream(output.path)
      stream.on('error', () => {
        if (!res.headersSent) json(res, 500, { error: 'Erro ao ler o arquivo.' })
        else res.destroy()
      })
      return stream.pipe(res)
    }

    // Download direto: somente domínios explicitamente autorizados pelo administrador.
    if (url.pathname === '/api/download/stream' && req.method === 'GET') {
      const raw = url.searchParams.get('url') || ''
      let target

      try {
        target = new URL(raw)
      } catch {
        return json(res, 400, { error: 'Endereço inválido.' })
      }

      if (!['https:', 'http:'].includes(target.protocol) ||
          target.username || target.password) {
        return json(res, 400, { error: 'Endereço não permitido.' })
      }

      const allowed = (process.env.FTUBE_DOWNLOAD_HOSTS || '')
        .split(',')
        .map(host => host.trim().toLowerCase())
        .filter(Boolean)

      if (!allowed.includes(target.hostname.toLowerCase())) {
        return json(res, 403, {
          error: 'Esta fonte ainda não está autorizada para download no FTube.'
        })
      }

      let upstream
      try {
        upstream = await fetch(target, {
          redirect: 'manual',
          signal: AbortSignal.timeout(4 * 60 * 60 * 1000)
        })
      } catch {
        return json(res, 502, { error: 'Não foi possível acessar o arquivo de origem.' })
      }

      if (upstream.status >= 300 && upstream.status < 400) {
        return json(res, 403, { error: 'Redirecionamento da fonte não autorizado.' })
      }

      if (!upstream.ok || !upstream.body) {
        return json(res, 502, { error: 'A fonte não entregou o arquivo.' })
      }

      const contentType = upstream.headers.get('content-type') || 'application/octet-stream'
      if (!/^(video\/|audio\/|application\/octet-stream)/i.test(contentType)) {
        return json(res, 415, { error: 'A origem não forneceu um arquivo de mídia.' })
      }

      const size = Number(upstream.headers.get('content-length') || 0)
      if (size > MAX_UPLOAD) {
        return json(res, 413, { error: 'Arquivo excede o limite de 500 MB.' })
      }

      const ext = extname(target.pathname).replace(/[^.a-zA-Z0-9]/g, '').slice(0, 10) || '.mp4'
      const requestedName = (url.searchParams.get('name') || 'ftube-video')
        .replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80) || 'ftube-video'

      const headers = {
        'Content-Type': contentType,
        'Content-Disposition': `attachment; filename="${requestedName}${ext}"`,
        'Cache-Control': 'no-store'
      }
      if (size > 0) headers['Content-Length'] = size

      res.writeHead(200, headers)
      try {
        await pipeline(Readable.fromWeb(upstream.body), res)
      } catch (error) {
        if (!res.destroyed) res.destroy(error)
      }
      return
    }


    // Busca unificada nos provedores externos.
    if (url.pathname === '/api/providers/search' && req.method === 'GET') {
      const query = (url.searchParams.get('q') || '').trim().slice(0, 120)
      if (query.length < 2) {
        return json(res, 400, { error: 'Digite pelo menos 2 caracteres.' })
      }

      const result = await searchMediaProviders(query)
      return json(res, 200, {
        ...result,
        configuredProviders: getMediaProviderStatus()
      })
    }

    // Busca oficial do YouTube.
    if (url.pathname === '/api/youtube/search' && req.method === 'GET') {
      const key = process.env.YOUTUBE_API_KEY
      const query = (url.searchParams.get('q') || '').trim().slice(0, 150)

      if (!key) {
        return json(res, 503, {
          error: 'Configure YOUTUBE_API_KEY no arquivo .env para ativar a busca do YouTube.'
        })
      }

      if (query.length < 2) {
        return json(res, 400, { error: 'Digite pelo menos 2 caracteres.' })
      }

      const params = new URLSearchParams({
        key,
        part: 'snippet',
        type: 'video',
        q: query,
        maxResults: '50',
        pageToken: url.searchParams.get('pageToken') || '',
        regionCode: 'BR',
        relevanceLanguage: 'pt',
        videoEmbeddable: 'true',
        safeSearch: 'moderate'
      })

      const response = await fetch(
        `https://www.googleapis.com/youtube/v3/search?${params}`,
        { signal: AbortSignal.timeout(15000) }
      )
      const result = await response.json()

      if (!response.ok) {
        console.error('YouTube API:', result.error?.message || response.status)
        return json(res, response.status === 403 ? 502 : response.status, {
          error: result.error?.message || 'Falha na consulta ao YouTube.'
        })
      }

      return json(res, 200, result)
    }

    // Entrega o frontend React/Vite no mesmo serviço da API.
    if (req.method === 'GET' && !url.pathname.startsWith('/api/')) {
      const staticRoot = resolve(process.cwd(), 'dist')
      let requestedPath

      try {
        requestedPath = decodeURIComponent(url.pathname)
      } catch {
        return json(res, 400, { error: 'Caminho inválido.' })
      }

      let filePath = resolve(staticRoot, `.${requestedPath}`)

      if (filePath !== staticRoot && !filePath.startsWith(staticRoot + sep)) {
        return json(res, 403, { error: 'Acesso negado.' })
      }

      try {
        if (!existsSync(filePath) || !statSync(filePath).isFile()) {
          if (extname(requestedPath)) {
            return json(res, 404, { error: 'Arquivo não encontrado.' })
          }
          filePath = join(staticRoot, 'index.html')
        }

        if (!existsSync(filePath) || !statSync(filePath).isFile()) {
          return json(res, 503, { error: 'Frontend não compilado. Execute npm run build.' })
        }

        const types = {
          '.html': 'text/html; charset=utf-8',
          '.js': 'text/javascript; charset=utf-8',
          '.css': 'text/css; charset=utf-8',
          '.json': 'application/json; charset=utf-8',
          '.svg': 'image/svg+xml',
          '.png': 'image/png',
          '.jpg': 'image/jpeg',
          '.jpeg': 'image/jpeg',
          '.webp': 'image/webp',
          '.ico': 'image/x-icon',
          '.woff': 'font/woff',
          '.woff2': 'font/woff2',
          '.mp4': 'video/mp4'
        }

        const contentType = types[extname(filePath).toLowerCase()] || 'application/octet-stream'
        res.writeHead(200, {
          'Content-Type': contentType,
          'Cache-Control': extname(filePath) === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable'
        })
        createReadStream(filePath).pipe(res)
        return
      } catch (error) {
        console.error('[FTube] Erro ao servir frontend:', error.message)
        return json(res, 500, { error: 'Falha ao carregar o frontend.' })
      }
    }

    if (req.method !== 'GET' && req.method !== 'POST') {
      return json(res, 405, { error: 'Método não permitido.' })
    }

    return json(res, 404, { error: 'Rota não encontrada.' })
  } catch (error) {
    console.error('Erro na API:', error)
    if (!res.headersSent) {
      return json(res, 500, { error: 'Erro interno do servidor.' })
    }
    res.destroy()
  }
})

server.listen(PORT, '0.0.0.0', () => {
  console.log(`FTube API funcionando na porta ${PORT}`)
  console.log('FFmpeg e FFprobe disponíveis para processamento de mídia.')
})
