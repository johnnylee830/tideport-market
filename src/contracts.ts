export const STUDY_VERSION = 'tideport-v3'
export type StudyDesign = 'guidance' | 'school' | 'required' | 'threeArm'
export const designOf = (x: { design?: StudyDesign }): StudyDesign => x.design ?? 'guidance'
export type LessonId =
  | 'stock'
  | 'etf'
  | 'split'
  | 'rates'
  | 'inflation'
  | 'fx'
  | 'profit'
  | 'report'
  | 'growth'
  | 'diversify'
  | 'sector'
  | 'risk'
  | 'reserve'
  | 'deposit'
  | 'loan'
  | 'credibility'
  | 'rumor'
  | 'verify'
  | 'short'
export type StudyDays = 10 | 36
// Activities and saves created before the short form used all 36 decisions.
export const studyDaysOf = (x: { studyDays?: StudyDays }): StudyDays => x.studyDays ?? 36
export const symbols = ['AAPL', 'NVDA', 'TSM', 'KO', 'JPM', 'PFE', 'SPY'] as const
export type Sym = (typeof symbols)[number]
export type Prices = Record<Sym, number>
export type Mode = 'story' | 'free' | 'study'
export type Group = 'A' | 'B' | 'C'
export type Code = 'N' | 'S' | 'M' | 'R' | 'P' | 'V' | 'T' | 'W' | 'O' | 'F' | 'L' | 'K' | 'Q' | 'I'
export type Log = (code: Code | 'system', action: string, detail?: string) => void
export type Quote = { date: string; open: Prices; close: Prices }
export type Story = {
  title: string
  body: string
  source: string
  url?: string
  sourceText: string
  chat: string
  focus: Sym
}
export type Day = Quote & {
  chapter: number // 0..5
  news: Story
  history: Quote[] // up to ~60 recent actual days through THIS day
  nextOpen: Prices // next session open, for historical context only
  settleDate: string // next trading date, not the order fill date
  nextClose: Prices // closing quote on next decision date, last day uses next session close
  nextDate: string // date of next decision, last day uses next session date
  trail: Quote[] // every trading day after today through nextDate
}
export type Stock = { name: string; alias: string; sector: string; description: string }
export type Role = {
  id: string
  name: string
  description: string
  cash: number
  bills: { date: string; title: string; amount: number }[]
}
export type Order = { sym: Sym; side: 'buy' | 'sell' | 'short' | 'cover'; value: number } // USD buy/short, shares sell/cover
export type Account = {
  cash: number
  positions: Record<Sym, { shares: number; cost: number }> // cost=average per share
  orders: Order[]
  // other fields defined in finance module using extended type
}
export type GeneralMode = '10' | '36' | 'free'
export type Activity = {
  general?: GeneralMode
  design?: StudyDesign
  studyDays?: StudyDays
  code: string
  group: Group | 'open'
  roleId: string
  participant: string
  version: string
}
export type EventRow = {
  index: number
  at: string
  day: number
  date: string
  chapter: number
  phase: string
  code: Code | 'system'
  action: string
  detail: string
}
export type Answer = {
  id: string
  question: string
  answer: string
  reason: string
  confidence: number
  score?: number
}
export type StudyRecord = {
  activity: Activity
  id: string
  started: string
  updated: string
  completed: boolean
  events: EventRow[]
  pre: Answer[]
  post: Answer[]
  transfer: Answer[]
  reflection: string
  decisions: {
    date: string
    day: number
    action: string
    reason: string
    confidence: number
    cash: number
    assets: number
    positions: Account['positions']
  }[]
}
