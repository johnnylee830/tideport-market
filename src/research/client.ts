import { STUDY_VERSION, type Activity, type StudyRecord } from '../contracts'
// Keep the vault key and original activities intact. Only this cohort can collect new observations.
export const VERSION = STUDY_VERSION
export type Config = {
  code: string
  name: string
  roleId: string
  group: 'random' | 'A' | 'B'
  version: string
  created: string
  closed: boolean
}
export type Review = { id: string; rater: string; scores: number[]; note: string; at: string }
export type Data = { records: StudyRecord[]; reviews: Review[]; waiting: string[] }
export type Researcher = {
  list: () => Promise<Config[]>
  detail: (code: string) => Promise<Data>
  create: (a: Config) => Promise<string>
  close: (code: string, closed: boolean) => Promise<void>
  withdraw: (code: string, id: string) => Promise<void>
  review: (code: string, r: Review) => Promise<void>
  logout: () => Promise<void>
}
export const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(9)), (n) => n.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()
const prefix = 'tideport-study-v1/'
const initializedKey = prefix + 'vault'
export function localReady() {
  return localStorage.getItem(initializedKey) !== null
}
export function defaultURL() {
  const env = import.meta.env.VITE_RESEARCH_URL
  return env === 'same-origin' || location.port === '8787' ? location.origin : env || ''
}
function endpoint(value: string) {
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    throw new Error('請輸入完整服務網址')
  }
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)))
  )
    throw new Error('遠端服務請使用 HTTPS 網址')
  return url.href.replace(/\/+$/, '')
}
async function request<T>(url: string, method: string, body: unknown, token?: string): Promise<T> {
  const res = await fetch(endpoint(url) + '/v1/' + method, {
    method: 'POST',
    mode: 'cors',
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    credentials: 'omit',
    body: JSON.stringify(body),
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    signal: AbortSignal.timeout(20000),
  })
  if (!res.headers.get('content-type')?.includes('application/json'))
    throw new Error('請確認研究資料服務網址')
  const data = await res.json()
  if (!res.ok) throw new Error(data.error || '無法連線')
  return data
}

// Keys in the trial vault are separate from the game's private-device saves.
async function store<T>(key: string, change?: { value: T } | { remove: true }): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('tideport-studies', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('data')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction('data', change ? 'readwrite' : 'readonly')
      const table = tx.objectStore('data')
      const q = change
        ? 'remove' in change
          ? table.delete(key)
          : table.put(change.value, key)
        : table.get(key)
      tx.oncomplete = () => {
        db.close()
        resolve(q.result)
      }
      tx.onabort = () => {
        db.close()
        reject(tx.error)
      }
    }
  })
}
const encoder = new TextEncoder()
const dec = new TextDecoder()
const iv = () => crypto.getRandomValues(new Uint8Array(12))
const unpack = (s: string) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0))
const pack = (a: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(a)))
const rsa = { name: 'RSA-OAEP', hash: 'SHA-256' }
const aes = { name: 'AES-GCM', length: 256 }
type Envelope = { key: ArrayBuffer; iv: Uint8Array<ArrayBuffer>; body: ArrayBuffer }
async function seal(value: unknown): Promise<Envelope> {
  const box = JSON.parse(localStorage.getItem(initializedKey)!)
  const c = crypto.subtle
  const publicKey = await c.importKey('spki', unpack(box.publicKey), rsa, false, ['encrypt'])
  const key = await c.generateKey(aes, true, ['encrypt'])
  const nonce = iv()
  return {
    key: await c.encrypt(rsa, publicKey, await c.exportKey('raw', key)),
    iv: nonce,
    body: await c.encrypt({ ...aes, iv: nonce }, key, encoder.encode(JSON.stringify(value))),
  }
}
async function unlock<T>(key: CryptoKey, box: Envelope): Promise<T> {
  const raw = await crypto.subtle.decrypt(rsa, key, box.key)
  const aesKey = await crypto.subtle.importKey('raw', raw, aes, false, ['decrypt'])
  return JSON.parse(dec.decode(await crypto.subtle.decrypt({ ...aes, iv: box.iv }, aesKey, box.body)))
}
async function vault(password: string) {
  if (!crypto.subtle) throw new Error('本機模式需要 HTTPS 或 localhost')
  if (password.length < 10) throw new Error('本機研究密碼至少 10 字元')
  const c = crypto.subtle
  const saved = localStorage.getItem(initializedKey)
  const box = saved ? JSON.parse(saved) : { salt: pack(iv().buffer), iv: pack(iv().buffer) }
  const material = await c.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey'])
  const key = await c.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: unpack(box.salt), iterations: 600000 },
    material,
    aes,
    false,
    ['encrypt', 'decrypt'],
  )
  const cipher = { ...aes, iv: unpack(box.iv) }
  if (!saved) {
    const pair = await c.generateKey(
      { ...rsa, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) },
      true,
      ['encrypt', 'decrypt'],
    )
    box.publicKey = pack(await c.exportKey('spki', pair.publicKey))
    box.privateKey = pack(await c.encrypt(cipher, key, await c.exportKey('pkcs8', pair.privateKey)))
    if (localReady()) throw new Error('本機密碼已建立，請重新登入')
    localStorage.setItem(initializedKey, JSON.stringify(box))
  }
  try {
    return await c.importKey('pkcs8', await c.decrypt(cipher, key, unpack(box.privateKey)), rsa, false, [
      'decrypt',
    ])
  } catch {
    throw new Error('本機密碼不正確')
  }
}
type Trial = Config & { participants: string[] }
const trials = (): Trial[] => JSON.parse(localStorage.getItem(prefix + 'trials') || '[]')
const write = (list: Trial[]) => localStorage.setItem(prefix + 'trials', JSON.stringify(list))
const trial = (code: string) => {
  const a = trials().find((a) => a.code === code)
  if (!a) throw new Error('找不到活動，請確認網址與代碼')
  return a
}
const update = (change: Trial) => write(trials().map((a) => (a.code === change.code ? change : a)))
export async function login(url: string, password: string): Promise<Researcher> {
  if (url) {
    const { token } = await request<{ token: string }>(url, 'login', { password })
    const api = <T>(op: string, body = {}) => request<T>(url, 'research', { op, ...body }, token)
    return {
      list: async () => (await api<{ activities: Config[] }>('list')).activities,
      detail: (code) => api<Data>('detail', { code }),
      create: async (activity) => (await api<{ code: string }>('create', { activity })).code,
      close: (code, closed) => api('close', { code, closed }),
      withdraw: (code, id) => api('withdraw', { code, id }),
      review: (code, r) => api('review', { code, ...r }),
      logout: () => api('logout'),
    }
  }
  const key = await vault(password)
  return {
    list: async () => trials(),
    create: async (a) => {
      write([{ ...a, participants: [] }, ...trials()])
      return a.code
    },
    close: async (code, closed) => update({ ...trial(code), closed }),
    detail: async (code) => {
      const data: Data = { records: [], reviews: [], waiting: [] }
      for (const id of trial(code).participants) {
        const box = await store<Envelope>('record/' + id)
        if (box) data.records.push(await unlock<StudyRecord>(key, box))
        else data.waiting.push(id)
        for (const rater of ['1', '2']) {
          const r = await store<Envelope>('review/' + id + rater)
          if (r) data.reviews.push(await unlock<Review>(key, r))
        }
      }
      return data
    },
    review: async (_, r) => {
      await store('review/' + r.id + r.rater, { value: await seal(r) })
    },
    withdraw: async (code, id) => {
      const a = trial(code)
      update({ ...a, participants: a.participants.filter((p) => p !== id) })
      localStorage.removeItem(prefix + 'member/' + id)
      for (const path of ['record/' + id, 'review/' + id + '1', 'review/' + id + '2'])
        await store(path, { remove: true })
    },
    logout: async () => {},
  }
}
type Access = { url: string; token: string; activity: Activity }
export async function join(url: string, code: string, roleIds: string[]) {
  let access: Access
  if (url) {
    access = {
      ...(await request<Omit<Access, 'url'>>(url, 'join', { code, version: VERSION })),
      url: endpoint(url),
    }
  } else {
    const a = trial(code)
    if (a.closed) throw new Error('活動已停止加入')
    if (a.version !== VERSION) throw new Error('活動版本不同')
    const participant = 'P' + uid()
    const group = a.group === 'random' ? (iv()[0] % 2 ? 'A' : 'B') : a.group
    access = {
      activity: { participant, group, roleId: a.roleId, code, version: VERSION },
      url: '',
      token: uid(),
    }
    update({ ...a, participants: [...a.participants, participant] })
  }
  const a = access.activity
  if (
    !a ||
    !roleIds.includes(a.roleId) ||
    a.version !== VERSION ||
    !['A', 'B'].includes(a.group) ||
    !/^P[A-F0-9]{18}$/.test(a.participant) ||
    a.code !== code
  )
    throw new Error('活動與遊戲設定不符')
  localStorage.setItem(prefix + 'member/' + a.participant, JSON.stringify(access))
  return access.activity
}

// Enqueue before network I/O. A newer snapshot includes the entire event prefix.
const outbox = prefix + 'pending/' + VERSION + '/'
const sends = new Map<string, Promise<string>>()
const saves = new Map<string, Promise<void>>()
function accessFor(id: string): Access {
  const raw = localStorage.getItem(prefix + 'member/' + id)
  if (!raw) throw new Error('缺少本機參與憑證')
  const access: Access = JSON.parse(raw)
  if (access.activity.version !== VERSION || access.activity.participant !== id)
    throw new Error('此參與憑證不屬於目前活動版本')
  return access
}
function assertMatch(activity: Activity, record: StudyRecord) {
  if (
    activity.version !== VERSION ||
    record.activity.version !== VERSION ||
    activity.participant !== record.id ||
    record.activity.participant !== record.id ||
    activity.code !== record.activity.code ||
    activity.group !== record.activity.group ||
    activity.roleId !== record.activity.roleId
  )
    throw new Error('參與代號、活動或版本不符')
}
async function sendPending(id: string): Promise<string> {
  if (sends.has(id)) return sends.get(id)!
  const send = async () => {
    const { url, token, activity } = accessFor(id)
    while (localStorage.getItem(outbox + id)) {
      const key = localStorage.getItem(outbox + id)!
      const record = await store<StudyRecord>(key)
      if (!record) {
        if (key !== localStorage.getItem(outbox + id)) continue
        throw new Error('找不到待傳資料')
      }
      assertMatch(activity, record)
      const res = await request<{ events: number }>(url, 'sync', record, token)
      if (record.events.length !== res.events) throw new Error('回收筆數不符')
      if (key === localStorage.getItem(outbox + id)) localStorage.removeItem(outbox + id)
      await store(key, { remove: true })
    }
    return '已同步至研究中心'
  }
  const open = send().finally(() => sends.delete(id))
  sends.set(id, open)
  return open
}
export async function saveStudy(record: StudyRecord): Promise<string> {
  const id = record.id
  try {
    const { url, activity } = accessFor(id)
    assertMatch(activity, record)
    const snapshot = structuredClone(record)
    const run = (saves.get(id) || Promise.resolve())
      .catch(() => {})
      .then(async () => {
        if (!url) {
          const config = trial(activity.code)
          if (config.version !== VERSION || !config.participants.includes(id))
            throw new Error('此紀錄已撤回或封存')
          await store('record/' + id, { value: await seal(snapshot) })
        } else {
          const key = 'queue/' + id + '/' + uid()
          await store(key, { value: snapshot })
          const old = localStorage.getItem(outbox + id)
          localStorage.setItem(outbox + id, key)
          if (old) await store(old, { remove: true })
        }
      })
    saves.set(id, run)
    await run
    if (!url) return '已存於本機研究資料庫'
    try {
      return await sendPending(id)
    } catch (e) {
      return (
        '待補送 · ' +
        (e instanceof Error && !['TypeError', 'TimeoutError'].includes(e.name) ? e.message : '連線中斷')
      )
    }
  } catch (e) {
    return '研究紀錄未儲存 · ' + (e instanceof Error ? e.message : '請檢查裝置空間')
  }
}
export function retryPending() {
  for (const k of Object.keys(localStorage))
    if (k.startsWith(outbox)) {
      void sendPending(k.slice(outbox.length)).catch(() => {})
    }
}
if (typeof window !== 'undefined') {
  window.addEventListener('online', retryPending)
  window.addEventListener('pageshow', retryPending)
  window.setInterval(() => {
    if (navigator.onLine) retryPending()
  }, 60000)
}
