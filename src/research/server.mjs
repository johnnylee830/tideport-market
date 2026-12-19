// Standalone classroom package. Keep in sync with client.ts without depending on the source tree.
const VERSION = 'tideport-v3'
const supportedDesigns = ['school', 'required', 'guidance', 'threeArm']
const designOf = (a) => (a.design === undefined ? 'guidance' : a.design)
const supportedStudyDays = [10, 36]
const studyDaysOf = (a) => (a.studyDays === undefined ? 36 : a.studyDays)
const supportsShort = (body) =>
  Array.isArray(body.supportedStudyDays) && body.supportedStudyDays.includes(10)
import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import { createReadStream, mkdirSync, realpathSync, statSync } from 'node:fs'
import { dirname, resolve, join, extname, sep } from 'node:path'
import { homedir } from 'node:os'
import { pathToFileURL } from 'node:url'

const token = () => randomBytes(32).toString('base64url')
const digest = (value) => createHash('sha256').update(value).digest()
const fail = (message, status = 400) => {
  throw Object.assign(new Error(message), { status })
}
const identifier = (s) => typeof s === 'string' && /^[a-zA-Z0-9_.-]{1,64}$/.test(s)
const shortText = (s, max) => typeof s === 'string' && s.length <= max
const parse = (s) => (s == null ? null : JSON.parse(s))
const list = (a) => Array.isArray(a) && a.length <= 250

function validateRecord(data, participant, activity) {
  const a = data?.activity
  const days = studyDaysOf(activity)
  if (
    !a ||
    data.id !== participant.id ||
    a.participant !== participant.id ||
    a.code !== participant.code ||
    a.group !== participant.arm ||
    a.roleId !== activity.roleId ||
    !supportedDesigns.includes(designOf(activity)) ||
    designOf(a) !== designOf(activity) ||
    !supportedStudyDays.includes(days) ||
    studyDaysOf(a) !== days ||
    activity.version !== VERSION ||
    a.version !== activity.version
  )
    fail('活動、天數、研究設計或版本不符', 409)
  if (
    typeof data.completed !== 'boolean' ||
    !shortText(data.reflection, 16000) ||
    ![data.started, data.updated].every((d) => shortText(d, 45) && Number.isFinite(Date.parse(d))) ||
    !Array.isArray(data.events) ||
    data.events.length > 30000 ||
    ![data.pre, data.post, data.transfer, data.decisions].every(list)
  )
    fail('紀錄格式不符')
  if (data.decisions.length > days || (data.completed && data.decisions.length !== days))
    fail('決策筆數與研究天數不符', 409)
  if (
    ![...data.pre, ...data.post, ...data.transfer].every(
      (row) =>
        row &&
        shortText(row.id, 100) &&
        shortText(row.question, 8000) &&
        shortText(row.answer, 8000) &&
        shortText(row.reason, 8000) &&
        Number.isFinite(row.confidence) &&
        (row.score === undefined || Number.isFinite(row.score)),
    )
  )
    fail('測驗資料不完整')
  if (
    !data.decisions.every(
      (d, i) =>
        d &&
        shortText(d.date, 45) &&
        d.day === i &&
        shortText(d.action, 3000) &&
        shortText(d.reason, 8000) &&
        Number.isFinite(d.confidence) &&
        Number.isFinite(d.cash) &&
        Number.isFinite(d.assets) &&
        typeof d.positions === 'object',
    )
  )
    fail('決策資料不完整')
  for (const [i, e] of data.events.entries()) {
    if (
      !e ||
      !Number.isSafeInteger(e.index) ||
      e.index < 0 ||
      (i && e.index !== data.events[i - 1].index + 1) ||
      !Number.isInteger(e.day) ||
      e.day < 0 ||
      e.day >= days ||
      !Number.isInteger(e.chapter) ||
      !shortText(e.phase, 50) ||
      !shortText(e.date, 45) ||
      !shortText(e.at, 45) ||
      !shortText(e.action, 1000) ||
      !shortText(e.detail, 16000) ||
      !/^(?:system|[NSMRPVTWOFLKQI])$/.test(e.code) ||
      typeof e.code !== 'string'
    )
      fail('事件序號或欄位不符')
    if (
      ['L', 'K', 'Q', 'I'].includes(e.code) ||
      e.action === 'lesson-time' ||
      e.action === '開啟課程目錄'
    ) {
      const design = designOf(activity)
      if (
        design === 'guidance' ||
        (design === 'school' && participant.arm === 'B') ||
        (design === 'threeArm' && participant.arm === 'C') ||
        e.phase !== 'play'
      )
        fail('此組別或階段不開放小學堂', 409)
      if (e.action === '開啟課程目錄') {
        if (e.code !== 'system') fail('課程目錄事件不符')
        continue
      }
      let detail
      try {
        detail = parse(e.detail)
      } catch {
        fail('課程紀錄格式不符')
      }
      if (
        !detail ||
        !shortText(detail.id, 150) ||
        !detail.id ||
        !shortText(detail.title, 500) ||
        !detail.title ||
        (['L', 'K'].includes(e.code) && typeof detail.required !== 'boolean') ||
        (e.code === 'Q' && (typeof detail.correct !== 'boolean' || !Number.isInteger(detail.answer))) ||
        (e.code === 'I' && !Number.isFinite(detail.value)) ||
        (e.action === 'lesson-time' &&
          (e.code !== 'system' || !Number.isFinite(detail.seconds) || detail.seconds < 0))
      )
        fail('課程紀錄欄位不符')
      if (
        (e.action.startsWith('forced:') || detail.required === true) &&
        (!['required', 'threeArm'].includes(design) || participant.arm !== 'A')
      )
        fail('此組別不接受必修紀錄', 409)
    }
  }
  const previous = parse(participant.payload)
  if (previous) {
    if (
      previous.started !== data.started ||
      Date.parse(previous.updated) > Date.parse(data.updated) ||
      (previous.completed && !data.completed)
    )
      fail('已有新版存檔，請使用原裝置', 409)
    for (const key of ['events', 'decisions']) {
      if (
        previous[key].length > data[key].length ||
        JSON.stringify(previous[key]) !== JSON.stringify(data[key].slice(0, previous[key].length))
      )
        fail('已收取的事件或決策不可改寫', 409)
    }
    if (
      previous.completed &&
      ['pre', 'post', 'transfer', 'reflection'].some(
        (k) => JSON.stringify(previous[k]) !== JSON.stringify(data[k]),
      )
    )
      fail('已完成的回答不可修改', 409)
  }
}

function serveStatic(req, res, root) {
  const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
  let name = pathname.replace(/^\/(?:tideport-market\/?)?/, '') || 'index.html'
  if (name === '/index.html') name = 'index.html'
  const types = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript',
    '.json': 'application/json',
    '.css': 'text/css',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.ico': 'image/x-icon',
    '.jpg': 'image/jpeg',
    '.woff2': 'font/woff2',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ttf': 'font/ttf',
    '.txt': 'text/plain; charset=utf-8',
  }
  const type = types[extname(name)]
  if (!type || !/^[a-zA-Z0-9_./-]+$/.test(name) || name.includes('..')) fail('找不到網頁', 404)
  let path
  try {
    const dir = realpathSync(root)
    path = realpathSync(join(dir, name))
    if (!path.startsWith(dir + sep) || !statSync(path).isFile()) fail('找不到網頁', 404)
  } catch {
    fail('尚未建置遊戲或找不到網頁', 404)
  }
  res.setHeader('Content-Type', type)
  if (req.method === 'HEAD') res.end()
  else
    createReadStream(path)
      .on('error', () => res.destroy())
      .pipe(res)
}
export function createCollector({ database, password, origins, staticDir }) {
  if (typeof password !== 'string' || password.length < 16)
    throw new Error('請設定至少 16 字元的 TIDEPORT_ADMIN_SECRET')
  const secret = digest(password)
  const db = new DatabaseSync(database)
  db.exec(`
    PRAGMA foreign_keys=ON;
    PRAGMA secure_delete=ON;
    CREATE TABLE IF NOT EXISTS activities (code TEXT PRIMARY KEY, config TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS participants (
      id TEXT PRIMARY KEY, code TEXT REFERENCES activities(code) ON DELETE CASCADE,
      arm TEXT NOT NULL, verifier BLOB NOT NULL, payload TEXT, received TEXT);
    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT REFERENCES participants(id) ON DELETE CASCADE, rater TEXT, value TEXT NOT NULL,
      PRIMARY KEY(id,rater));
  `)
  const sql = (str) => db.prepare(str)
  const sessions = new Map(),
    attempts = new Map()
  function call(path, body, auth, ip) {
    const now = Date.now()
    const timestamp = new Date(now).toISOString()
    if (path === '/v1/capabilities') return { supportedStudyDays, supportedDesigns, version: VERSION }
    if (path === '/v1/login' || path === '/v1/join') {
      for (const [k, a] of attempts) if (a.until <= now) attempts.delete(k)
      const key = path + ip
      const attemptsFor = attempts.get(key) ?? {
        remaining: path === '/v1/login' ? 10 : 100,
        until: now + 60000,
      }
      attempts.set(key, attemptsFor)
      if (--attemptsFor.remaining < 0) fail('嘗試次數過多，請稍後再試', 429)
    }
    if (path === '/v1/login') {
      if (body.version !== VERSION) fail('請更新研究工作站與資料服務後登入', 409)
      if (!shortText(body.password, 512) || !timingSafeEqual(secret, digest(body.password)))
        fail('研究者密碼錯誤', 401)
      const key = token()
      for (const [id, until] of sessions) if (until <= now) sessions.delete(id)
      sessions.set(key, now + 3600000)
      return { token: key, supportedStudyDays, supportedDesigns, version: VERSION }
    }
    const config = (code) =>
      identifier(code) ? parse(sql('SELECT config FROM activities WHERE code=?').get(code)?.config) : null
    if (path === '/v1/join') {
      const a = config(body.code)
      if (!a || a.closed) fail('活動不存在或已停止加入', 404)
      if (a.version !== VERSION || a.version !== body.version) fail('活動版本不同，請聯絡研究者', 409)
      if (!supportedDesigns.includes(designOf(a))) fail('研究設計不符', 409)
      const studyDays = studyDaysOf(a)
      if (!supportedStudyDays.includes(studyDays)) fail('活動天數設定無效', 409)
      if (studyDays === 10 && !supportsShort(body)) fail('請更新遊戲頁面後再加入 10 日活動', 409)
      const id = 'P' + randomBytes(9).toString('hex').toUpperCase()
      const arms = a.design === 'threeArm' ? ['A', 'B', 'C'] : ['A', 'B']
      const group = a.group === 'random' ? arms[randomInt(arms.length)] : a.group
      const key = token()
      sql('INSERT INTO participants(id,code,arm,verifier) VALUES(?,?,?,?)').run(
        id,
        a.code,
        group,
        digest(key),
      )
      return {
        activity: {
          participant: id,
          code: a.code,
          roleId: a.roleId,
          version: a.version,
          group,
          design: designOf(a),
          studyDays,
        },
        token: key,
      }
    }
    if (path === '/v1/sync') {
      const p = identifier(body.id) ? sql('SELECT * FROM participants WHERE id=?').get(body.id) : null
      if (!p || !auth || !timingSafeEqual(p.verifier, digest(auth))) fail('參與憑證無效', 403)
      validateRecord(body, p, config(p.code))
      const data = JSON.stringify(body)
      if (data !== p.payload)
        sql('UPDATE participants SET payload=?,received=? WHERE id=?').run(data, timestamp, p.id)
      return {
        received: data === p.payload ? p.received : timestamp,
        events: body.events.length,
        studyDays: studyDaysOf(body.activity),
        design: designOf(body.activity),
      }
    }
    if (path !== '/v1/research') fail('查無操作', 404)
    if (!(sessions.get(auth) > now)) fail('請重新登入研究者帳號', 401)
    if (body.op === 'logout') {
      sessions.delete(auth)
      return {}
    }
    if (body.op === 'create') {
      const a = body.activity
      if (
        !a ||
        !identifier(a.roleId) ||
        !supportedStudyDays.includes(studyDaysOf(a)) ||
        !supportedDesigns.includes(designOf(a)) ||
        a.version !== VERSION ||
        !shortText(a.name, 48) ||
        !a.name.trim() ||
        !['random', 'A', 'B', ...(a.design === 'threeArm' ? ['C'] : [])].includes(a.group)
      )
        fail('活動設定不完整')
      const studyDays = studyDaysOf(a)
      const nonce = randomBytes(5).toString('hex').toUpperCase()
      const code = studyDays === 10 ? 'T' + nonce.slice(1) : nonce
      sql('INSERT INTO activities VALUES(?,?)').run(
        code,
        JSON.stringify({
          code,
          name: a.name.trim(),
          roleId: a.roleId,
          group: a.group,
          design: designOf(a),
          studyDays,
          version: a.version,
          created: timestamp,
          closed: false,
        }),
      )
      return { code, studyDays, design: designOf(a) }
    }
    if (body.op === 'list')
      return {
        activities: sql('SELECT config FROM activities ORDER BY rowid DESC')
          .all()
          .map((a) => parse(a.config))
          .filter((a) => studyDaysOf(a) !== 10 || supportsShort(body)),
      }
    const a = config(body.code)
    if (!a) fail('查無此活動', 404)
    if (body.op === 'detail') {
      const records = [],
        waiting = []
      for (const p of sql('SELECT id,payload FROM participants WHERE code=? ORDER BY rowid').all(a.code)) {
        if (p.payload) records.push(parse(p.payload))
        else waiting.push(p.id)
      }
      const reviews = sql('SELECT value FROM reviews JOIN participants USING(id) WHERE code=?')
        .all(a.code)
        .map((r) => parse(r.value))
      return { records, waiting, reviews }
    }
    if (a.version !== VERSION) fail('已封存的活動僅供匯出', 409)
    if (body.op === 'close') {
      sql('UPDATE activities SET config=? WHERE code=?').run(
        JSON.stringify({ ...a, closed: !!body.closed }),
        a.code,
      )
      return {}
    }
    if (
      !identifier(body.id) ||
      !sql('SELECT id FROM participants WHERE id=? AND code=?').get(body.id, a.code)
    )
      fail('查無參與者', 404)
    if (body.op === 'withdraw') {
      sql('DELETE FROM participants WHERE id=?').run(body.id)
      return {}
    }
    if (body.op === 'review') {
      const { rater, scores, note } = body
      if (
        !['1', '2'].includes(rater) ||
        !Array.isArray(scores) ||
        scores.length !== 4 ||
        !scores.every((s) => Number.isInteger(s) && s >= 0 && s <= 2) ||
        !shortText(note, 1000)
      )
        fail('評閱欄位錯誤')
      sql('INSERT OR REPLACE INTO reviews VALUES(?,?,?)').run(
        body.id,
        rater,
        JSON.stringify({ id: body.id, rater, scores, note, at: timestamp }),
      )
      return {}
    }
    fail('查無操作', 404)
  }
  const server = createServer(async (req, res) => {
    const origin = req.headers.origin
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    try {
      if (staticDir && ['GET', 'HEAD'].includes(req.method)) return serveStatic(req, res, staticDir)
      if (origin && !origins.includes(origin)) fail('此來源未獲授權', 403)
      if (origin) {
        res.setHeader('Vary', 'Origin')
        res.setHeader('Access-Control-Allow-Origin', origin)
        res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
        res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
      }
      if (req.method === 'OPTIONS') {
        res.writeHead(204).end()
        return
      }
      if (req.method !== 'POST' || req.headers['content-type']?.split(';')[0] !== 'application/json')
        fail('請送出 JSON', 415)
      const chunks = []
      let size = 0
      for await (const bytes of req) {
        size += bytes.length
        if (size > 8 * 1024 * 1024) fail('紀錄超過 8 MiB', 413)
        chunks.push(bytes)
      }
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      if (!body || typeof body !== 'object') fail('輸入資料錯誤')
      const auth = /^Bearer ([a-zA-Z0-9_-]+)$/.exec(req.headers.authorization || '')?.[1]
      res.end(JSON.stringify(call(req.url, body, auth, req.socket.remoteAddress)))
    } catch (e) {
      res.statusCode = e.status || (e instanceof SyntaxError ? 400 : 500)
      res.end(JSON.stringify({ error: e.status ? e.message : '伺服器無法處理紀錄' }))
    }
  })
  server.once('close', () => db.close())
  return server
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const database = process.env.TIDEPORT_DB || join(homedir(), '.tideport', 'collector.sqlite')
  mkdirSync(dirname(database), { recursive: true, mode: 0o700 })
  const port = Number(process.env.PORT || 8787)
  const host = process.env.TIDEPORT_HOST || '127.0.0.1'
  const origins =
    process.env.TIDEPORT_ORIGINS?.split(',').map((s) => s.trim()) ??
    [5173, 4173, port].flatMap((p) => ['http://localhost:' + p, 'http://127.0.0.1:' + p])
  createCollector({
    database,
    password: process.env.TIDEPORT_ADMIN_SECRET,
    origins,
    staticDir: resolve('dist'),
  }).listen(port, host, () => console.log('研究資料服務已啟動 ' + host + ':' + port))
}
