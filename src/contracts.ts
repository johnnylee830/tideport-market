export const STUDY_VERSION = 'tideport-v2'
export type StudyDays = 10 | 36
// Activities and saves created before the short form used all 36 decisions.
export const studyDaysOf = (x: { studyDays?: StudyDays }): StudyDays => x.studyDays ?? 36
export const symbols = ['AAPL', 'NVDA', 'TSM', 'KO', 'JPM', 'PFE', 'SPY'] as const
export type Sym = (typeof symbols)[number]
export type Prices = Record<Sym, number>
export type Mode = 'story' | 'free' | 'study'
export type Group = 'A' | 'B'
export type Code = 'N' | 'S' | 'M' | 'R' | 'P' | 'V' | 'T' | 'W' | 'O'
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
  nextOpen: Prices // immediate next trading day open for order
  settleDate: string // immediate next trading date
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
export type Order = { sym: Sym; side: 'buy' | 'sell'; value: number } // USD buy, shares sell
export type Account = {
  cash: number
  positions: Record<Sym, { shares: number; cost: number }> // cost=average per share
  orders: Order[]
  // other fields defined in finance module using extended type
}
export type Activity = {
  studyDays?: StudyDays
  code: string
  group: Group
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
