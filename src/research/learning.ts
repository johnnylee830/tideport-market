import { designOf, studyDaysOf, type Answer, type EventRow, type StudyRecord } from '../contracts'
import { detailOf, forced, generalPolicy, hasSchool, isSchoolEvent } from './design'

const names = {
  headline: '頭條',
  news: '新聞',
  phone: '手機',
  friend: '朋友對話',
  calendar: '事件日曆',
  archive: '消息回顧',
  source: '原始來源',
  other: '未註明管道',
}
type Channel = keyof typeof names
type Visit = {
  id: string
  title: string
  day: number
  date: string
  index: number
  required: boolean
  completed: boolean
  seconds: number | null
  attempts: number
  correct: number
  interactions: number
}
type Stage = 'before' | 'during' | 'after' | 'noLesson'
export type OrderPoint = {
  day: number
  date: string
  index: number
  stage: Stage
  topic: string
  code: string
  action: string
  detail: string
  previous: string
}
type Topic = {
  id: string
  title: string
  visits: number
  forced: number
  completed: number
  timed: number
  seconds: number
  attempts: number
  correct: number
  interactions: number
}
export const proportion = (n: number, d: number) => (d ? n / d : null)
export const percentage = (v: number | null) => (v === null ? '—' : (v * 100).toFixed(1) + '%')
export function quiz(answers: Answer[]) {
  const marked = answers.filter((a) => Number.isFinite(a.score))
  return marked.length && marked.length === answers.length ? marked.reduce((n, a) => n + a.score!, 0) : null
}
function channel(e: EventRow): Channel {
  const source = detailOf(e).channel
  if (source && Object.hasOwn(names, source)) return source as Channel
  if (e.code === 'S') return 'source'
  if (e.code === 'F') return 'calendar'
  return 'other'
}

/** The grouping key also guards direct export/analysis calls made outside the activity picker. */
export function cohortOf(r: StudyRecord) {
  const a = r.activity
  if (a.general) return JSON.stringify([a.code, a.version, a.general, designOf(a), generalPolicy(r)])
  return JSON.stringify([a.code, a.version, studyDaysOf(a), designOf(a), a.roleId])
}

function priorOrder(e: EventRow, previous: string) {
  // A different security may have been edited in between. Prefer the actual prior order.
  if (e.code === 'V' && e.detail.startsWith('{')) {
    const order = detailOf(e) as { before?: unknown; after?: unknown }
    if (order.after) return order.before ? JSON.stringify(order.before) : ''
    if (e.action === '取消委託') return e.detail
  }
  return e.code === 'P' ? '' : previous
}

export function learning(record: StudyRecord) {
  const visits: Visit[] = [],
    orders: OrderPoint[] = [],
    reads: Channel[] = []
  const seen = new Set<number>()
  const events = [...record.events]
    .sort((a, b) => a.index - b.index)
    .filter((e) => {
      if (e.phase !== 'play' || seen.has(e.index)) return false
      seen.add(e.index)
      return true
    })
  const daysWithLessons = new Set(events.filter((e) => e.code === 'L').map((e) => e.day))
  let day = -1,
    stage: Stage = 'noLesson',
    previous = ''
  let current: Visit | undefined
  for (const e of events) {
    if (e.day !== day) {
      day = e.day
      previous = ''
      current = undefined
      stage = daysWithLessons.has(day) ? 'before' : 'noLesson'
    }
    if (/^(offline|online|resume|disconnect|reconnect)$/i.test(e.action)) {
      // No inference about revision of a plan across an interrupted observation.
      previous = ''
      if (e.action === 'resume') {
        current = undefined
        stage = 'noLesson'
      }
    }
    if (isSchoolEvent(e)) {
      const meta = detailOf(e)
      if (e.code === 'L') {
        current = {
          id: meta.id!,
          title: meta.title!,
          day,
          date: e.date,
          index: e.index,
          required: forced(e),
          completed: false,
          seconds: null,
          attempts: 0,
          correct: 0,
          interactions: 0,
        }
        visits.push(current)
        stage = 'during'
      } else if (current && current.id === meta.id) {
        if (e.code === 'Q' && current.attempts === 0 && typeof meta.correct === 'boolean') {
          current.attempts++
          if (meta.correct) current.correct++
        } else if (e.code === 'I') current.interactions++
        else if (e.code === 'K') {
          current.completed = true
          stage = 'after'
        } else if (
          e.action === 'lesson-time' &&
          current.seconds === null &&
          typeof meta.seconds === 'number'
        ) {
          current.seconds = meta.seconds
          stage = 'after'
        }
      }
      continue
    }
    if (forced(e)) continue
    if (['N', 'S', 'F'].includes(e.code)) reads.push(channel(e))
    if (['P', 'V', 'T', 'W'].includes(e.code)) {
      orders.push({
        day,
        date: e.date,
        index: e.index,
        stage,
        topic: current?.title || '',
        code: e.code,
        action: e.action,
        detail: e.detail,
        previous: priorOrder(e, previous),
      })
      previous =
        (e.code === 'P' || e.code === 'V') && e.action !== '取消委託'
          ? [e.action, e.detail].filter(Boolean).join(' · ')
          : ''
    }
  }
  const pre = quiz(record.pre),
    post = quiz(record.post)
  const change =
    pre !== null && post !== null && record.pre.length === record.post.length ? post - pre : null
  return {
    record,
    visits,
    orders,
    reads,
    pre,
    post,
    change,
    access: generalPolicy(record) === 'legacy' ? record.activity.group === 'A' : hasSchool(record.activity),
  }
}
export type Learning = ReturnType<typeof learning>
export function learningSummary(rows: Learning[]) {
  const visits = rows.flatMap((r) => r.visits)
  const topics = new Map<string, Topic>()
  const sources = new Map<Channel, number>()
  for (const r of rows) for (const source of r.reads) sources.set(source, (sources.get(source) ?? 0) + 1)
  for (const v of visits) {
    const bucket = topics.get(v.id) ?? {
      id: v.id,
      title: v.title,
      visits: 0,
      forced: 0,
      completed: 0,
      timed: 0,
      seconds: 0,
      attempts: 0,
      correct: 0,
      interactions: 0,
    }
    bucket.visits++
    if (v.required) bucket.forced++
    if (v.completed) bucket.completed++
    if (v.seconds !== null) {
      bucket.timed++
      bucket.seconds += v.seconds
    }
    bucket.correct += v.correct
    bucket.attempts += v.attempts
    bucket.interactions += v.interactions
    topics.set(v.id, bucket)
  }
  const readings = rows.reduce((n, r) => n + r.reads.length, 0)
  const paired = rows.filter((r) => r.change !== null)
  const orders = rows.flatMap((r) => r.orders)
  const revisions = (stage: Stage) => orders.filter((o) => o.code === 'V' && o.stage === stage).length
  const attempts = visits.reduce((n, v) => n + v.attempts, 0),
    correct = visits.reduce((n, v) => n + v.correct, 0)
  const timed = visits.filter((v) => v.seconds !== null)
  const completed = visits.filter((v) => v.completed).length
  const required = visits.filter((v) => v.required).length
  return {
    count: rows.length,
    access: rows.some((r) => r.access),
    users: rows.filter((r) => r.visits.length).length,
    visits: visits.length,
    required,
    optional: visits.length - required,
    completed,
    completionRate: proportion(completed, visits.length),
    timed: timed.length,
    seconds: timed.length ? timed.reduce((n, v) => n + v.seconds!, 0) : null,
    interactions: visits.reduce((n, v) => n + v.interactions, 0),
    attempts,
    correct,
    accuracy: proportion(correct, attempts),
    before: revisions('before'),
    during: revisions('during'),
    after: revisions('after'),
    other: revisions('noLesson'),
    readings,
    topics: Array.from(topics.values()),
    sources: Array.from(sources, ([channel, count]) => ({
      channel,
      name: names[channel],
      count,
      share: count / readings,
    })),
    paired: paired.length,
    pre: proportion(
      paired.reduce((n, r) => n + r.pre!, 0),
      paired.length,
    ),
    post: proportion(
      paired.reduce((n, r) => n + r.post!, 0),
      paired.length,
    ),
    change: proportion(
      paired.reduce((n, r) => n + r.change!, 0),
      paired.length,
    ),
  }
}
export function learningGroups(rows: Learning[]) {
  return (['A', 'B', 'C', 'open'] as const).flatMap((group) => {
    const members = rows.filter((r) => r.record.activity.group === group)
    return members.length ? [{ group, ...learningSummary(members) }] : []
  })
}
