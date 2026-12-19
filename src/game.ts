import {
  symbols,
  STUDY_VERSION,
  studyDaysOf,
  type Role,
  type Activity,
  type StudyRecord,
  type Mode,
  type Day,
  type EventRow,
  type Sym,
  type Answer,
  type Prices,
} from './contracts'
import { detailOf } from './research/design'
import { lessonForDay } from './history/intel'
import { createLedger, netWorth, settle, orderText, type Ledger } from './finance'

const role = (
  id: string,
  name: string,
  description: string,
  cash: number,
  schedule: [string, string, number][],
): Role => ({
  id,
  name,
  description,
  cash,
  bills: schedule.map(([date, title, amount]) => ({ date, title, amount })),
})
export const roles = [
  role('student', '大學生', '打工存下第一筆錢。春季學費快到了，畢業後想出國交換。', 10000, [
    ['2020-03-02', '春季學費', 3000],
    ['2021-08-20', '海外交換', 1500],
    ['2023-03-06', '證照課程', 800],
    ['2025-07-01', '租屋押金', 1200],
  ]),
  role('worker', '職場新人', '搬到港口工作，準備買一台小車，也要為未來轉職留一筆錢。', 18000, [
    ['2020-03-20', '新居押金', 2400],
    ['2021-05-04', '二手小車', 4200],
    ['2022-11-15', '進修學費', 2100],
    ['2025-04-03', '轉職預備支出', 2500],
  ]),
  role('trader', '獨立交易員', '靠自己管理積蓄。即使遇到空頭，工作室的營運費用也不能中斷。', 30000, [
    ['2020-06-01', '工作室租金', 4200],
    ['2021-12-10', '設備汰換', 3500],
    ['2022-09-01', '工作室續租', 4200],
    ['2024-07-08', '軟體授權', 2300],
    ['2026-02-02', '場地費', 4200],
  ]),
  role('family', '家庭支柱', '一家人的計畫交到你手上，修繕、醫療和教育費需要按時到位。', 24000, [
    ['2020-03-12', '家人照護', 3400],
    ['2021-07-02', '住宅修繕', 3200],
    ['2022-04-01', '學期註冊', 2900],
    ['2023-09-05', '社區分攤費', 2200],
    ['2025-03-18', '家庭旅費', 2200],
    ['2026-06-10', '教育基金', 3100],
  ]),
]
export const money = (n: number, digits = 2) =>
  (n < 0 ? '−' : '') +
  '$' +
  Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
export const pct = (n: number) => (n >= 0 ? '+' : '') + n.toFixed(2) + '%'
export const num = (n: number) => String(n).padStart(2, '0')
export const dateShort = (s: string) => s.replaceAll('-', '.')
export const rel = (a: number, b: number) => (b ? 100 * (a / b - 1) : 0)
export const timeNow = () => new Date().toISOString()
export type Phase = 'pre' | 'guide' | 'play' | 'transfer' | 'post' | 'reflect' | 'end'
export type Round = {
  date: string
  lines: string[]
  start: number
  end: number
  index: number
  count: number
  summary: string
  destination?: string
  triggered?: Sym
}
export type Game = {
  mode: Mode
  seed: number
  custom: boolean
  roleIndex: number
  phase: Phase
  i: number
  ledger: Ledger
  record: StudyRecord
  receipts: Round[]
  seen: number[]
  checked: number[]
  note: string
  confidence: number
  pinned: number[]
  seconds: number
  speed: number
  alert: { sym: Sym; pct: number } | null
}
export function newGame(
  mode: Mode,
  roleIndex: number,
  days: Day[],
  seed = 0,
  activity?: Activity,
  start = 0,
  custom = false,
): Game {
  const role = roles[roleIndex],
    t = timeNow()
  const id = activity?.participant || crypto.randomUUID()
  if (mode === 'study' && activity && studyDaysOf(activity) !== days.length)
    throw new Error('研究活動與決策日數不符，請重新確認活動。')
  const a: Activity = activity || {
    code: '',
    group: 'A',
    roleId: role.id,
    participant: id,
    version: STUDY_VERSION,
    ...(mode === 'free' ? {} : { studyDays: days.length === 10 ? 10 : 36 }),
  }
  const record: StudyRecord = {
    activity: a,
    id,
    started: t,
    updated: t,
    completed: false,
    events: [],
    pre: [],
    post: [],
    transfer: [],
    reflection: '',
    decisions: [],
  }
  const g: Game = {
    mode,
    seed,
    custom,
    roleIndex,
    phase: mode === 'study' ? 'pre' : 'guide',
    i: start,
    ledger: createLedger(
      { ...role, bills: role.bills.filter((b) => b.date > days[start].date) },
      days[start].date,
    ),
    record,
    receipts: [],
    seen: [],
    checked: [],
    note: '',
    confidence: 3,
    pinned: [],
    speed: 0,
    seconds: 0,
    alert: null,
  }
  return append(g, days[start], 'system', 'start')
}
export function append(g: Game, d: Day, code: EventRow['code'], action: string, detail = ''): Game {
  const record = g.record,
    at = timeNow()
  const row: EventRow = {
    index: (record.events.at(-1)?.index ?? -1) + 1,
    at,
    day: g.i,
    date: d.date,
    chapter: d.chapter,
    phase: g.phase,
    code,
    action,
    detail,
  }
  return { ...g, record: { ...record, updated: at, events: [...record.events, row] } }
}
export function submitted(g: Game, key: 'pre' | 'post' | 'transfer', answers: Answer[]): Game {
  const phase: Phase =
    key === 'pre' ? 'guide' : key === 'transfer' ? (g.mode === 'study' ? 'post' : 'reflect') : 'reflect'
  return { ...g, phase, record: { ...g.record, [key]: answers, updated: timeNow() } }
}
// A target equal to days.length is the final settlement, after the last playable day.
export function skipTarget(days: Day[], i: number, until: string): number {
  if (
    !days[i] ||
    !/^\d{4}-\d{2}-\d{2}$/.test(until) ||
    until <= days[i].date ||
    until > days.at(-1)!.nextDate
  )
    return -1
  const date = new Date(until + 'T00:00:00Z')
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== until) return -1
  const index = days.findIndex((day) => day.date >= until)
  return index < 0 ? days.length : index
}
export function finishedCourses(game: Game) {
  return new Set(
    game.record.events
      .filter((e) => e.code === 'K')
      .map((e) => detailOf(e).id)
      .filter((id): id is string => !!id),
  )
}
export function mandatoryLesson(game: Game, d: Day) {
  const { design, group } = game.record.activity
  return (
    game.mode === 'study' &&
    (design === 'required' || design === 'threeArm') &&
    group === 'A' &&
    !finishedCourses(game).has(lessonForDay(d))
  )
}

export function move(
  g: Game,
  days: Day[],
  target: number,
  how: 'sleep' | 'timer' | 'skip' | 'wait',
  pauseOnEvents = true,
): Game {
  if (!days[g.i] || g.ledger.date !== days[g.i].date || !Number.isInteger(target)) return g
  if (how === 'skip' && (target <= g.i || target > days.length)) return g
  const d = days[g.i],
    prices = d.close
  if (mandatoryLesson(g, d)) return g
  const orders = g.ledger.orders
  const action = orders.length
    ? orders
        .map((o) =>
          [g.mode === 'study' ? '公司' + (symbols.indexOf(o.sym) + 1) : o.sym, orderText(o, prices)].join(
            ' ',
          ),
        )
        .join('、')
    : how === 'wait'
      ? '主動觀望'
      : how === 'timer'
        ? '自動過日'
        : how === 'skip'
          ? '快轉'
          : '休息'
  let game = append(
    g,
    d,
    orders.length ? 'T' : how === 'wait' ? 'W' : 'system',
    orders.length ? 'trade' : how,
    action,
  )
  game = append(game, d, 'system', 'advance', how)
  const start = netWorth(g.ledger, prices)
  const decision = {
    day: g.i,
    date: d.date,
    action,
    reason: g.note,
    confidence: g.confidence,
    cash: g.ledger.cash,
    assets: start,
    positions: g.ledger.positions,
  }
  let ledger = g.ledger
  const lines: string[] = []
  let count = 0,
    summary = ''
  let triggered: Sym | undefined
  const stop = g.mode === 'free' ? Math.min(Math.max(g.i + 1, target), days.length) : g.i + 1
  // A later article can cite the same announcement. Only pause at its first appearance.
  const pastSources =
    how === 'skip' && pauseOnEvents ? new Set(days.slice(0, g.i + 1).map((day) => day.news.url)) : null
  for (let k = g.i; k < stop; k++) {
    const r = settle(ledger, days[k], k === days.length - 1)
    if (g.mode === 'study') {
      for (const trade of r.ledger.trades.slice(ledger.trades.length)) {
        if (!trade.reason) continue
        game = append(
          game,
          d,
          'system',
          'auto-cover',
          JSON.stringify({
            date: trade.date,
            reason: trade.reason,
            company: symbols.indexOf(trade.order.sym) + 1,
            price: trade.price,
            shares: trade.shares,
            pnl: trade.pnl,
          }),
        )
      }
    }
    ledger = r.ledger
    lines.push(...r.lines)
    count++
    const alert = g.alert
    if (k + 1 >= days.length) break
    if (how === 'skip' && !pauseOnEvents) continue
    if (alert && Math.abs(rel(days[k].nextClose[alert.sym], days[k].close[alert.sym])) >= alert.pct) {
      summary = alert.sym + ' 已觸發單日漲跌提醒'
      triggered = alert.sym
      break
    }
    if (k + 1 < stop) {
      const source = days[k + 1].news.url
      if ((source && !pastSources?.has(source)) || days[k + 1].chapter !== days[k].chapter) {
        summary = '新的市場事件已到達'
        break
      }
      if (ledger.bills.some((b) => b.date > days[k].date && b.date <= days[k].nextDate)) {
        summary = '生活支出已到期'
        break
      }
    }
  }
  const last = days[g.i + count - 1],
    end = netWorth(ledger, last.nextClose)
  const receipt: Round = { date: last.nextDate, lines, index: g.i, count, start, end, summary }
  if (how === 'skip') receipt.destination = days[stop - 1].nextDate
  if (triggered) receipt.triggered = triggered
  const done = g.i + count >= days.length
  const result: Game = {
    ...game,
    ledger,
    receipts: [...game.receipts, receipt],
    phase: done ? (g.mode === 'free' ? 'reflect' : 'transfer') : 'play',
    i: done ? days.length - 1 : g.i + count,
    note: '',
    confidence: 3,
    seconds: 0,
    record: { ...game.record, decisions: [...game.record.decisions, decision], updated: timeNow() },
  }
  return result
}
export function marks(g: Game) {
  const list = [...g.record.events.filter((e) => e.phase === 'play').map((e) => e.code)]
  return [
    { name: '追根究柢', ok: list.includes('S'), desc: '開啟一則原始資料' },
    { name: '多看一眼', ok: list.includes('M'), desc: '比較其他標的' },
    { name: '未雨綢繆', ok: list.includes('R'), desc: '做一次資金試算' },
    { name: '靜待時機', ok: list.includes('W'), desc: '主動觀望一次' },
    { name: '想法轉彎', ok: list.includes('V'), desc: '更改委託計畫' },
    { name: '寫給明天', ok: g.record.decisions.some((d) => d.reason), desc: '留下當時的判斷' },
  ]
}
export function positionsValue(g: Game, p: Prices) {
  return symbols.reduce((v, s) => v + g.ledger.positions[s].shares * p[s], 0)
}
export function isCheckpoint(g: Game) {
  if (g.mode === 'free') return false
  return studyDaysOf(g.record.activity) === 10 ? g.i === 2 || g.i === 6 : g.i % 6 === 2
}
