import { designOf, type Activity, type EventRow, type StudyDesign, type StudyRecord } from '../contracts'

export const armsFor = (design: StudyDesign) =>
  design === 'threeArm' ? (['A', 'B', 'C'] as const) : (['A', 'B'] as const)
export const designs: Record<
  StudyDesign,
  { title: string; A: string; B: string; C?: string; description: string }
> = {
  threeArm: {
    title: '小學堂介入程度（三組）',
    A: '必修學堂',
    B: '可選學堂',
    C: '無學堂',
    description: 'A 組須完成指定課程，B 組可自行選讀，C 組不顯示小學堂。其餘教學一致。',
  },
  school: {
    title: '小學堂開放與否',
    A: '可選學堂',
    B: '無學堂',
    description: 'A 組可自行選讀相關教材，B 組不顯示小學堂。其餘教學一致。',
  },
  required: {
    title: '必修與自由選讀',
    A: '必修學堂',
    B: '可選學堂',
    description: '兩組皆可使用小學堂。A 組須完成指定課程，B 組自行選擇是否學習。',
  },
  guidance: {
    title: '示範式與提問式引導',
    A: '示範式',
    B: '提問式',
    description: 'A 組看判斷示範，B 組看引導問題。兩組都不開放小學堂。',
  },
}
export function validDesign(a: { design?: StudyDesign }) {
  return a.design === undefined || (typeof a.design === 'string' && Object.hasOwn(designs, a.design))
}
export const accessChange = 'general-content-open'
export function generalPolicy(r: StudyRecord) {
  if (!r.activity.general) return undefined
  if (r.activity.group === 'open') return 'open'
  return r.events.some((e) => e.code === 'system' && e.action === accessChange) ? 'resumed' : 'legacy'
}
export const policyNames = { open: '全面開放', legacy: '舊版隨機分組', resumed: '舊版續玩後開放' }
export function condition(a: Activity) {
  return a.group === 'open' ? '全面開放' : designs[designOf(a)][a.group]
}
export function hasSchool(a: Activity) {
  if (a.general && a.code === 'GENERAL') return true
  const d = designOf(a)
  return (d === 'threeArm' && a.group !== 'C') || d === 'required' || (d === 'school' && a.group === 'A')
}
export const schoolCodes = new Set(['L', 'K', 'Q', 'I'])
export const isSchoolEvent = (e: EventRow) =>
  schoolCodes.has(e.code) || e.action === 'lesson-time' || e.action === '開啟課程目錄'
type Details = {
  id?: string
  title?: string
  required?: boolean
  correct?: boolean
  answer?: number
  seconds?: number
  channel?: string
  value?: number
}
export function detailOf(e: EventRow): Details {
  if (!e.detail?.startsWith('{')) return {}
  try {
    return JSON.parse(e.detail) as Details
  } catch {
    return {}
  }
}
export function forced(e: EventRow) {
  return (
    e.action.startsWith('forced:') || (['L', 'K', 'Q'].includes(e.code) && detailOf(e).required === true)
  )
}
export function acceptsSchoolEvent(a: Activity, e: EventRow) {
  if (!isSchoolEvent(e)) return true
  if (!hasSchool(a) || e.phase !== 'play') return false
  if (e.action === '開啟課程目錄') return e.code === 'system'
  const meta = detailOf(e)
  if (
    typeof meta.id !== 'string' ||
    !meta.id ||
    meta.id.length > 150 ||
    typeof meta.title !== 'string' ||
    !meta.title ||
    meta.title.length > 500
  )
    return false
  if (
    (forced(e) || meta.required === true) &&
    (!['required', 'threeArm'].includes(designOf(a)) || a.group !== 'A')
  )
    return false
  if (e.action === 'lesson-time')
    return (
      e.code === 'system' &&
      typeof meta.seconds === 'number' &&
      Number.isFinite(meta.seconds) &&
      meta.seconds >= 0
    )
  if (e.code === 'I') return Number.isFinite(meta.value)
  if (e.code === 'Q') return typeof meta.correct === 'boolean' && Number.isInteger(meta.answer)
  return typeof meta.required === 'boolean'
}
