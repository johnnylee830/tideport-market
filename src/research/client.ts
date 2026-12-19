import {
  STUDY_VERSION,
  designOf,
  type StudyDesign,
  studyDaysOf,
  type Activity,
  type GeneralMode,
  type StudyDays,
  type StudyRecord,
} from '../contracts'
import { acceptsSchoolEvent, armsFor, designs, validDesign } from './design'
// Keep the vault key and original activities intact. Only this cohort can collect new observations.
export const VERSION = STUDY_VERSION
const supportedStudyDays: StudyDays[] = [10, 36]
type Capabilities = {
  supportedStudyDays?: StudyDays[]
  version?: string
  supportedDesigns?: StudyDesign[]
}
const upgrade = '回收主機尚未支援本期研究設計。請同步更新課堂程式與資料服務。'
function supportsStudies(c: Capabilities) {
  return (
    c.version === VERSION &&
    Array.isArray(c.supportedDesigns) &&
    Object.keys(designs).every((d) => c.supportedDesigns!.includes(d as StudyDesign)) &&
    supportedStudyDays.every((n) => c.supportedStudyDays?.includes(n))
  )
}
export function validStudyDays(a: { studyDays?: StudyDays }) {
  return a.studyDays === undefined || supportedStudyDays.includes(a.studyDays)
}
// Missing lengths belong to the original 36-day studies. Never infer length from progress.
export function validStudyProgress(record: StudyRecord) {
  if (
    !validStudyDays(record.activity) ||
    !validDesign(record.activity) ||
    (!armsFor(designOf(record.activity)).some((arm) => arm === record.activity.group) &&
      !(record.activity.general && record.activity.group === 'open')) ||
    record.activity.participant !== record.id
  )
    return false
  const { general, code } = record.activity
  if (
    code === 'GENERAL'
      ? !general || !['10', '36', 'free'].includes(general) || record.activity.design !== 'school'
      : !!general
  )
    return false
  if (general && (general === '10') !== (record.activity.studyDays === 10)) return false
  const free = general === 'free'
  const days = free ? 2000 : studyDaysOf(record.activity)
  return (
    record.decisions.length <= days &&
    (free || !record.completed || record.decisions.length === days) &&
    record.decisions.every((d, i) =>
      free ? Number.isInteger(d.day) && d.day >= 0 && d.day < days : d.day === i,
    ) &&
    record.events.every(
      (e) =>
        Number.isInteger(e.day) && e.day >= 0 && e.day < days && acceptsSchoolEvent(record.activity, e),
    )
  )
}
export type Config = {
  design?: StudyDesign
  studyDays?: StudyDays
  code: string
  name: string
  roleId: string
  group: 'random' | Activity['group']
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
export const CLOUD = 'https://tideport-study-830.peachy-mole-8499.chatgpt.site'
export function webCloud() {
  if (typeof location === 'undefined') return ''
  if (location.origin === CLOUD || location.hostname === 'johnnylee830.github.io') return CLOUD
  return import.meta.env.VITE_TEST_CLOUD === '1' && location.hostname === '127.0.0.1' ? location.origin : ''
}
export function defaultURL() {
  if (webCloud()) return webCloud()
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
  const payload = JSON.stringify(body)
  const res = await fetch(endpoint(url) + '/v1/' + method, {
    method: 'POST',
    mode: 'cors',
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    credentials: url === webCloud() && ['research', 'login'].includes(method) ? 'same-origin' : 'omit',
    body: payload,
    keepalive:
      method === 'sync' &&
      typeof document !== 'undefined' &&
      document.hidden &&
      new TextEncoder().encode(payload).length < 58000,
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

// Verify support before enrollment or sending a record, before any participant data leaves this device.
let verifiedUntil = 0
async function checkCollector(url: string) {
  if (url === webCloud() && Date.now() < verifiedUntil) return
  try {
    if (supportsStudies(await request<Capabilities>(url, 'capabilities', {}))) {
      if (url === webCloud()) verifiedUntil = Date.now() + 300000
      return
    }
  } catch (e) {
    if (e instanceof TypeError || (e instanceof Error && e.name === 'TimeoutError')) throw e
  }
  throw new Error(upgrade)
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
// Read prior registries only for authenticated archive exports.
const legacyKey = (days: StudyDays) => prefix + (days === 10 ? 'trials10' : 'trials')
const trialKey = (days: StudyDays) => legacyKey(days) + '/' + VERSION
const trialList = (days: StudyDays): Trial[] => JSON.parse(localStorage.getItem(trialKey(days)) || '[]')
const trials = () =>
  [
    ...trialList(36),
    ...trialList(10),
    ...supportedStudyDays.flatMap((days) =>
      (JSON.parse(localStorage.getItem(legacyKey(days)) || '[]') as Trial[]).filter(
        (t) => t.version !== VERSION,
      ),
    ),
  ].sort((a, b) => b.created.localeCompare(a.created))
const write = (days: StudyDays, list: Trial[]) => localStorage.setItem(trialKey(days), JSON.stringify(list))
const memberKey = (days: StudyDays, id: string) =>
  prefix + (days === 10 ? 'member10/' : 'member/') + VERSION + '/' + id
const trial = (code: string) => {
  const a = trials().find((a) => a.code === code)
  if (!a) throw new Error('找不到活動，請確認網址與代碼')
  return a
}
const update = (change: Trial) => {
  if (change.version !== VERSION) throw new Error('已封存的活動僅供匯出')
  const days = studyDaysOf(change)
  write(
    days,
    trialList(days).map((a) => (a.code === change.code ? change : a)),
  )
}
export async function login(url: string, password: string): Promise<Researcher> {
  if (url) {
    const session = await request<{ token: string } & Capabilities>(url, 'login', {
      password,
      version: VERSION,
    })
    if (!supportsStudies(session)) throw new Error(upgrade)
    const api = <T>(op: string, body = {}) =>
      request<T>(url, 'research', { op, supportedStudyDays, ...body }, session.token)
    const command = async (op: string, body = {}) => {
      await api(op, body)
    }
    return {
      list: async () => (await api<{ activities: Config[] }>('list')).activities,
      detail: async (code) => {
        const result: Data = { records: [], waiting: [], reviews: [] }
        let cursor = ''
        do {
          const page: Data & { cursor?: string } = await api('detail', { code, cursor })
          result.records.push(...page.records)
          result.reviews.push(...page.reviews)
          result.waiting.push(...page.waiting)
          cursor = page.cursor || ''
        } while (cursor)
        return result
      },
      create: async (activity) => {
        if (!validStudyDays(activity)) throw new Error('活動天數只能是 10 或 36 日')
        if (!validDesign(activity) || activity.version !== VERSION)
          throw new Error('研究設計或活動版本不符')
        const result = await api<{ code: string; studyDays?: StudyDays; design: StudyDesign }>('create', {
          activity: { ...activity, design: designOf(activity) },
        })
        if (studyDaysOf(result) !== studyDaysOf(activity) || result.design !== designOf(activity))
          throw new Error('回收主機回傳的活動天數或研究設計不符，請更新主機。')
        return result.code
      },
      close: (code, closed) => command('close', { code, closed }),
      withdraw: (code, id) => command('withdraw', { code, id }),
      review: (code, r) => command('review', { code, ...r }),
      logout: () => command('logout'),
    }
  }
  const key = await vault(password)
  return {
    list: async () => trials(),
    create: async (a) => {
      if (!validStudyDays(a)) throw new Error('活動天數只能是 10 或 36 日')
      if (!validDesign(a) || a.version !== VERSION) throw new Error('研究設計或活動版本不符')
      const days = studyDaysOf(a)
      const code = days === 10 ? 'T' + a.code.slice(1) : a.code
      if (trials().some((item) => item.code === code)) throw new Error('活動代碼重複，請重新建立')
      write(days, [
        { ...a, code, design: designOf(a), studyDays: days, participants: [] },
        ...trialList(days),
      ])
      return code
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
    review: async (code, r) => {
      const a = trial(code)
      if (a.version !== VERSION || !a.participants.includes(r.id))
        throw new Error('此活動已封存或查無參與者')
      await store('review/' + r.id + r.rater, { value: await seal(r) })
    },
    withdraw: async (code, id) => {
      const a = trial(code)
      if (a.version !== VERSION || !a.participants.includes(id)) throw new Error('此活動已封存或查無參與者')
      update({ ...a, participants: a.participants.filter((p) => p !== id) })
      localStorage.removeItem(memberKey(studyDaysOf(a), id))
      for (const path of ['record/' + id, 'review/' + id + '1', 'review/' + id + '2'])
        await store(path, { remove: true })
    },
    logout: async () => {},
  }
}
type Access = { url: string; token: string; activity: Activity }
export async function join(url: string, code: string, roleIds: string[], general?: GeneralMode) {
  if (webCloud() && url !== webCloud()) throw Error('請重新整理後再加入雲端活動')
  if ((code === 'GENERAL') !== !!general || (general && (!url || url !== webCloud())))
    throw Error('請使用研究者提供的活動代碼')
  let access: Access
  if (url) {
    await checkCollector(url)
    access = {
      ...(await request<Omit<Access, 'url'>>(url, 'join', {
        code,
        version: VERSION,
        ...(general ? { roleId: roleIds[0], accepted: true, general, access: 'open' } : {}),
        supportedStudyDays,
      })),
      url: endpoint(url),
    }
  } else {
    const a = trial(code)
    if (a.closed) throw new Error('活動已停止加入')
    if (a.version !== VERSION || !validStudyDays(a) || !validDesign(a))
      throw new Error('活動版本或研究設計不同')
    const participant = 'P' + uid()
    const arms = armsFor(designOf(a))
    const group = a.group === 'random' ? arms[Math.floor(Math.random() * arms.length)] : a.group
    access = {
      activity: {
        participant,
        group,
        roleId: a.roleId,
        code,
        version: VERSION,
        design: designOf(a),
        studyDays: studyDaysOf(a),
      },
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
    !validDesign(a) ||
    !a.design ||
    !validStudyDays(a) ||
    a.general !== general ||
    (general
      ? (general === '10') !== (a.studyDays === 10)
      : code.startsWith('T') !== (a.studyDays === 10)) ||
    (general ? a.group !== 'open' : !armsFor(designOf(a)).some((arm) => arm === a.group)) ||
    !/^P[A-F0-9]{18}$/.test(a.participant) ||
    a.code !== code
  )
    throw new Error('活動與遊戲設定不符')
  localStorage.setItem(memberKey(studyDaysOf(a), a.participant), JSON.stringify(access))
  return access.activity
}

// Enqueue before network I/O. A newer snapshot includes the entire event prefix.
const outboxKey = (days: StudyDays) => prefix + (days === 10 ? 'pending10/' : 'pending/') + VERSION + '/'
const sends = new Map<string, Promise<string>>()
const saves = new Map<string, Promise<void>>()
function accessFor(id: string): Access {
  const raw = localStorage.getItem(memberKey(36, id)) ?? localStorage.getItem(memberKey(10, id))
  if (!raw) throw new Error('缺少本機參與憑證')
  const access: Access = JSON.parse(raw)
  if (
    access.activity.version !== VERSION ||
    access.activity.participant !== id ||
    !validDesign(access.activity) ||
    !validStudyDays(access.activity)
  )
    throw new Error('此參與憑證不屬於目前活動版本')
  return access
}
// Older private saves lack consent for cloud collection. Never enroll them on resume.
export function hasCloudAccess(record: StudyRecord) {
  try {
    const access = accessFor(record.id)
    return (
      !!webCloud() &&
      access.url === webCloud() &&
      !!access.token &&
      access.activity.code === record.activity.code &&
      access.activity.general === record.activity.general &&
      record.activity.participant === record.id
    )
  } catch {
    return false
  }
}
function assertMatch(activity: Activity, record: StudyRecord) {
  if (
    activity.version !== VERSION ||
    record.activity.version !== VERSION ||
    activity.participant !== record.id ||
    record.activity.participant !== record.id ||
    activity.code !== record.activity.code ||
    activity.general !== record.activity.general ||
    activity.group !== record.activity.group ||
    designOf(activity) !== designOf(record.activity) ||
    studyDaysOf(activity) !== studyDaysOf(record.activity) ||
    activity.roleId !== record.activity.roleId
  )
    throw new Error('參與代號、活動天數、研究設計或版本不符')
  if (!validStudyProgress(record)) throw new Error('決策日或事件超出活動範圍，請聯絡研究者。')
}
async function sendPending(id: string): Promise<string> {
  if (sends.has(id)) return sends.get(id)!
  const send = async () => {
    const { url, token, activity } = accessFor(id)
    const days = studyDaysOf(activity)
    const outbox = outboxKey(days)
    await checkCollector(url)
    while (localStorage.getItem(outbox + id)) {
      const key = localStorage.getItem(outbox + id)!
      const record = await store<StudyRecord>(key)
      if (!record) {
        if (key !== localStorage.getItem(outbox + id)) continue
        throw new Error('找不到待傳資料')
      }
      assertMatch(activity, record)
      const res = await request<{ events: number; studyDays?: StudyDays; design?: StudyDesign }>(
        url,
        'sync',
        record,
        token,
      )
      if (res.design !== designOf(activity)) throw new Error('回收主機的研究設計不符')
      if (studyDaysOf(res) !== days) throw new Error('回收主機的活動天數不符')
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
    const days = studyDaysOf(activity)
    const outbox = outboxKey(days)
    const snapshot = structuredClone(record)
    if (activity.general) {
      snapshot.pre = []
      snapshot.post = []
      snapshot.transfer = []
      snapshot.reflection = ''
      for (const d of snapshot.decisions) d.reason = ''
    }
    const run = (saves.get(id) || Promise.resolve())
      .catch(() => {})
      .then(async () => {
        if (!url) {
          const config = trial(activity.code)
          if (
            config.version !== VERSION ||
            designOf(config) !== designOf(activity) ||
            (config.group !== 'random' && config.group !== activity.group) ||
            config.roleId !== activity.roleId ||
            !config.participants.includes(id) ||
            studyDaysOf(config) !== days
          )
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
  for (const days of supportedStudyDays) {
    const outbox = outboxKey(days)
    for (const k of Object.keys(localStorage))
      if (k.startsWith(outbox)) {
        void sendPending(k.slice(outbox.length)).catch(() => {})
      }
  }
}
if (typeof window !== 'undefined') {
  window.addEventListener('online', retryPending)
  window.addEventListener('pageshow', retryPending)
  window.setInterval(() => {
    if (navigator.onLine) retryPending()
  }, 60000)
}
