
import { randomBytes, scryptSync, timingSafeEqual, createHmac, createHash, createCipheriv, createDecipheriv } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { readDB, saveDB } from './database.js'

const dataDir = join(process.cwd(), 'data')
const dbFile = join(dataDir, 'users.json')
const secretFile = join(dataDir, 'session-secret')

mkdirSync(dataDir, { recursive: true })

if (!existsSync(dbFile)) writeFileSync(dbFile, '{"users":[]}', { mode: 0o600 })
if (!existsSync(secretFile)) writeFileSync(secretFile, randomBytes(48).toString('hex'), { mode: 0o600 })

const secret = process.env.FTUBE_SESSION_SECRET || readFileSync(secretFile, 'utf8').trim()
const hashPassword = (password, salt) => scryptSync(password, salt, 64).toString('hex')

function send(res, status, data, extra = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...extra })
  res.end(JSON.stringify(data))
}

function cookieOptions() {
  return `Path=/; HttpOnly; SameSite=Lax; Max-Age=604800${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`
}

function makeToken(user) {
  const payload = Buffer.from(JSON.stringify({
    id: user.id, role: user.role, exp: Date.now() + 7 * 86400000
  })).toString('base64url')
  const signature = createHmac('sha256', secret).update(payload).digest('base64url')
  return `${payload}.${signature}`
}

async function readToken(req) {
  const cookies = Object.fromEntries((req.headers.cookie || '').split(';').map(part => {
    const i = part.indexOf('=')
    return i < 0 ? ['', ''] : [part.slice(0, i).trim(), part.slice(i + 1).trim()]
  }))
  const token = cookies.ftube_session || ''
  const [payload, signature] = token.split('.')
  if (!payload || !signature) return null
  const expected = createHmac('sha256', secret).update(payload).digest()
  let supplied
  try { supplied = Buffer.from(signature, 'base64url') } catch { return null }
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString())
    if (data.exp < Date.now()) return null
    const user = (await readDB()).users.find(item => item.id === data.id)
    return user && user.active !== false ? user : null
  } catch { return null }
}

async function body(req) {
  let raw = ''
  for await (const chunk of req) {
    raw += chunk
    if (raw.length > 12000) throw new Error('Dados enviados excedem o limite.')
  }
  return JSON.parse(raw || '{}')
}

function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email, role: user.role }
}

function encryptYouTubeToken(value) {
  const key = createHash('sha256').update(secret).digest()
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return [iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), encrypted.toString('base64url')].join('.')
}

function decryptYouTubeToken(value) {
  const [ivText, tagText, encryptedText] = String(value || '').split('.')
  if (!ivText || !tagText || !encryptedText) throw new Error('Token do YouTube inválido.')
  const key = createHash('sha256').update(secret).digest()
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivText, 'base64url'))
  decipher.setAuthTag(Buffer.from(tagText, 'base64url'))
  return Buffer.concat([
    decipher.update(Buffer.from(encryptedText, 'base64url')),
    decipher.final()
  ]).toString('utf8')
}

// Cria o proprietário inicial somente quando as duas variáveis privadas estão configuradas.
const ownerEmail = (process.env.FTUBE_OWNER_EMAIL || '').trim().toLowerCase()
const ownerPassword = process.env.FTUBE_OWNER_PASSWORD || ''

if (ownerEmail && ownerPassword.length >= 12) {
  const db = await readDB()
  if (!db.users.some(user => user.role === 'owner')) {
    const salt = randomBytes(16).toString('hex')
    db.users.push({
      id: randomBytes(16).toString('hex'),
      name: 'Proprietário FTube',
      email: ownerEmail,
      salt,
      passwordHash: hashPassword(ownerPassword, salt),
      role: 'owner',
      active: true,
      createdAt: new Date().toISOString()
    })
    await saveDB(db)
    console.log('[FTube] Conta inicial do proprietário criada.')
  }
}

function googleStateCookie(state) {
  const secure = (process.env.GOOGLE_REDIRECT_URI || '').startsWith('https://')
  return `ftube_google_state=${state}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600${secure ? '; Secure' : ''}`
}

function clearGoogleStateCookie() {
  const secure = (process.env.GOOGLE_REDIRECT_URI || '').startsWith('https://')
  return `ftube_google_state=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`
}

function getCookie(req, name) {
  const cookies = Object.fromEntries((req.headers.cookie || '').split(';').map(part => {
    const i = part.indexOf('=')
    return i < 0 ? ['', ''] : [part.slice(0, i).trim(), part.slice(i + 1).trim()]
  }))
  return cookies[name] || ''
}

function googleFailure(res, reason) {
  res.writeHead(302, {
    Location: `/?google_error=${encodeURIComponent(reason)}`,
    'Set-Cookie': clearGoogleStateCookie()
  })
  res.end()
}

async function handleGoogleStart(res) {
  const clientId = process.env.GOOGLE_CLIENT_ID
  const redirectUri = process.env.GOOGLE_REDIRECT_URI

  if (!clientId || !process.env.GOOGLE_CLIENT_SECRET || !redirectUri) {
    send(res, 503, { error: 'Login Google ainda não está configurado no servidor.' })
    return
  }

  const state = randomBytes(32).toString('hex')
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile https://www.googleapis.com/auth/youtube.readonly',
    state,
    access_type: 'offline',
    include_granted_scopes: 'true',
    prompt: 'consent select_account'
  })

  res.writeHead(302, {
    Location: `https://accounts.google.com/o/oauth2/v2/auth?${params}`,
    'Set-Cookie': googleStateCookie(state),
    'Cache-Control': 'no-store'
  })
  res.end()
}

async function handleGoogleCallback(req, res, url) {
  const returnedState = url.searchParams.get('state') || ''
  const savedState = getCookie(req, 'ftube_google_state')
  const code = url.searchParams.get('code') || ''

  if (!savedState || !returnedState ||
      savedState.length !== returnedState.length ||
      !timingSafeEqual(Buffer.from(savedState), Buffer.from(returnedState))) {
    googleFailure(res, 'validacao')
    return
  }

  if (url.searchParams.has('error') || !code) {
    googleFailure(res, 'cancelado')
    return
  }

  try {
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID || '',
        client_secret: process.env.GOOGLE_CLIENT_SECRET || '',
        redirect_uri: process.env.GOOGLE_REDIRECT_URI || '',
        grant_type: 'authorization_code'
      }),
      signal: AbortSignal.timeout(15000)
    })

    const tokens = await tokenResponse.json()
    if (!tokenResponse.ok || !tokens.access_token) {
      console.error('[FTube] Falha na troca do código OAuth:', tokens.error || tokenResponse.status)
      googleFailure(res, 'token')
      return
    }

    const profileResponse = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
      signal: AbortSignal.timeout(15000)
    })

    const profile = await profileResponse.json()
    if (!profileResponse.ok || !profile.sub || !profile.email || profile.email_verified !== true) {
      googleFailure(res, 'perfil')
      return
    }

    const email = String(profile.email).trim().toLowerCase()
    const googleSub = String(profile.sub)
    const db = await readDB()

    let user = db.users.find(item => item.googleSub === googleSub)

    if (!user) {
      user = db.users.find(item => item.email === email && item.active !== false)

      if (user && user.googleSub && user.googleSub !== googleSub) {
        googleFailure(res, 'conta')
        return
      }

      if (user) {
        // O Google confirmou que este endereço pertence ao usuário.
        user.googleSub = googleSub
        if (!user.name && profile.name) user.name = String(profile.name).slice(0, 70)
      } else {
        user = {
          id: randomBytes(16).toString('hex'),
          name: String(profile.name || email.split('@')[0]).slice(0, 70),
          email,
          googleSub,
          role: 'user',
          active: true,
          createdAt: new Date().toISOString()
        }
        db.users.push(user)
      }

      await saveDB(db)
    }

    if (user.active === false) {
      googleFailure(res, 'inativa')
      return
    }

    if (tokens.refresh_token) {
      user.youtubeRefreshToken = encryptYouTubeToken(tokens.refresh_token)
    }
    user.youtubeConnectedAt = new Date().toISOString()
    await saveDB(db)

    const secure = (process.env.GOOGLE_REDIRECT_URI || '').startsWith('https://')
    const sessionCookie = `ftube_session=${makeToken(user)}; ${cookieOptions().replace('Secure', '').trim()}${secure && !cookieOptions().includes('Secure') ? '; Secure' : ''}`

    res.writeHead(302, {
      Location: '/',
      'Set-Cookie': [sessionCookie, clearGoogleStateCookie()],
      'Cache-Control': 'no-store'
    })
    res.end()
  } catch (error) {
    console.error('[FTube] Erro no login Google:', error.message)
    googleFailure(res, 'servidor')
  }
}

export async function handleAuthRequest(req, res, url) {
  const route = url.pathname
  if (!route.startsWith('/api/auth/') && !route.startsWith('/api/admin/') && route !== '/api/youtube/account') return false

  try {
    if (route === '/api/auth/google/start' && req.method === 'GET') {
      await handleGoogleStart(res)
      return true
    }
    if (route === '/api/auth/google/callback' && req.method === 'GET') {
      await handleGoogleCallback(req, res, url)
      return true
    }
    if (route === '/api/auth/register' && req.method === 'POST') {
      const input = await body(req)
      const name = String(input.name || '').trim().slice(0, 70)
      const email = String(input.email || '').trim().toLowerCase()
      const password = String(input.password || '')
      if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 10) {
        send(res, 400, { error: 'Informe nome, e-mail válido e senha com pelo menos 10 caracteres.' })
        return true
      }
      const db = await readDB()
      if (db.users.some(user => user.email === email)) {
        send(res, 409, { error: 'Este e-mail já possui cadastro.' })
        return true
      }
      const salt = randomBytes(16).toString('hex')
      const user = {
        id: randomBytes(16).toString('hex'), name, email, salt,
        passwordHash: hashPassword(password, salt),
        role: 'user', active: true, createdAt: new Date().toISOString()
      }
      db.users.push(user)
      await saveDB(db)
      send(res, 201, { user: publicUser(user) }, {
        'Set-Cookie': `ftube_session=${makeToken(user)}; ${cookieOptions()}`
      })
      return true
    }

    if (route === '/api/auth/login' && req.method === 'POST') {
      const input = await body(req)
      const email = String(input.email || '').trim().toLowerCase()
      const password = String(input.password || '')
      const user = (await readDB()).users.find(item => item.email === email && item.active !== false)
      if (!user || !timingSafeEqual(
        Buffer.from(hashPassword(password, user.salt), 'hex'),
        Buffer.from(user.passwordHash, 'hex')
      )) {
        send(res, 401, { error: 'E-mail ou senha incorretos.' })
        return true
      }
      send(res, 200, { user: publicUser(user) }, {
        'Set-Cookie': `ftube_session=${makeToken(user)}; ${cookieOptions()}`
      })
      return true
    }

    if (route === '/api/auth/logout' && req.method === 'POST') {
      const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
      send(res, 200, { ok: true }, {
        'Set-Cookie': `ftube_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`
      })
      return true
    }

    if (route === '/api/auth/me' && req.method === 'GET') {
      const user = await readToken(req)
      send(res, 200, { user: user ? publicUser(user) : null })
      return true
    }

    if (route === '/api/youtube/account' && req.method === 'GET') {
      const user = await readToken(req)
      if (!user) {
        send(res, 401, { error: 'Entre na sua conta FTube primeiro.' })
        return true
      }
      if (!user.youtubeRefreshToken) {
        send(res, 409, { connected: false, error: 'Conecte novamente com Google e autorize o acesso ao YouTube.' })
        return true
      }

      try {
        const refreshToken = decryptYouTubeToken(user.youtubeRefreshToken)
        const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: process.env.GOOGLE_CLIENT_ID || '',
            client_secret: process.env.GOOGLE_CLIENT_SECRET || '',
            refresh_token: refreshToken,
            grant_type: 'refresh_token'
          }),
          signal: AbortSignal.timeout(15000)
        })
        const tokenData = await tokenResponse.json()
        if (!tokenResponse.ok || !tokenData.access_token) {
          console.error('[FTube] Falha ao renovar acesso do YouTube:', tokenData.error || tokenResponse.status)
          send(res, 502, { error: 'Não foi possível renovar a conexão com o YouTube. Entre novamente com Google.' })
          return true
        }

        async function youtubeGet(endpoint) {
          const response = await fetch(`https://www.googleapis.com/youtube/v3/${endpoint}`, {
            headers: { Authorization: `Bearer ${tokenData.access_token}` },
            signal: AbortSignal.timeout(15000)
          })
          const data = await response.json()
          if (!response.ok) throw new Error(data.error?.message || 'Falha ao consultar dados do YouTube.')
          return data
        }

        const [channels, subscriptions, playlists] = await Promise.all([
          youtubeGet('channels?part=snippet,contentDetails&mine=true'),
          youtubeGet('subscriptions?part=snippet&mine=true&maxResults=25'),
          youtubeGet('playlists?part=snippet&mine=true&maxResults=25')
        ])

        send(res, 200, {
          connected: true,
          channel: channels.items?.[0] || null,
          subscriptions: subscriptions.items || [],
          playlists: playlists.items || []
        })
      } catch (error) {
        console.error('[FTube] Erro ao carregar conta YouTube:', error.message)
        send(res, 502, { error: error.message || 'Não foi possível carregar os dados do YouTube.' })
      }
      return true
    }

    if (route.startsWith('/api/admin/')) {
      const user = await readToken(req)
      if (!user || user.role !== 'owner') {
        send(res, 403, { error: 'Acesso exclusivo do proprietário.' })
        return true
      }
      if (route === '/api/admin/users' && req.method === 'GET') {
        const users = (await readDB()).users.map(publicUser)
        send(res, 200, { users, total: users.length })
        return true
      }
      send(res, 404, { error: 'Rota administrativa não encontrada.' })
      return true
    }
  } catch (error) {
    send(res, 400, { error: error.message || 'Falha na autenticação.' })
    return true
  }

  send(res, 405, { error: 'Método não permitido.' })
  return true
}
