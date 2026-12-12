import { studyDaysOf, type Answer, type StudyDays, type StudyRecord } from '../contracts'
import { VERSION, validStudyDays, validStudyProgress, type Config, type Data } from './client'
import { sequences, sourceRates, type Observation, type Cell } from './lsa'

export function currentActivityData(activity: Config, data: Data): Data {
  if (activity.version !== VERSION || !validStudyDays(activity))
    return { records: [], waiting: [], reviews: [] }
  const records = data.records.filter(
    (r) =>
      r.activity.version === VERSION &&
      studyDaysOf(r.activity) === studyDaysOf(activity) &&
      validStudyProgress(r) &&
      r.activity.code === activity.code &&
      r.activity.participant === r.id &&
      r.activity.roleId === activity.roleId &&
      (activity.group === 'random' || r.activity.group === activity.group),
  )
  const included = new Set(records.map((r) => r.id))
  return { records, waiting: data.waiting, reviews: data.reviews.filter((r) => included.has(r.id)) }
}

export function collectionCounts(data: Data) {
  const segments = selected(data.records, 'all', 'all', false)
  const actions = segments.reduce((n, s) => n + s.codes.length, 0)
  return { people: data.records.length + data.waiting.length, actions, pairs: actions - segments.length }
}

export function observe(record: StudyRecord): Observation[] {
  return record.events.map((e) => ({
    participant: record.activity.participant,
    session: record.id,
    id: String(e.index),
    sequence: e.index,
    day: e.day + '-' + e.date,
    phase: e.phase,
    code: e.code,
    boundary: /^(offline|online|resume|disconnect|reconnect)$/i.test(e.action),
    exclude: e.phase !== 'play' || e.code === 'system' || e.action.startsWith('forced:'),
  }))
}

export function selected(records: StudyRecord[], arm: string, chapter: string, collapse: boolean) {
  return records
    .filter(
      (r) =>
        r.activity.version === VERSION &&
        validStudyProgress(r) &&
        (arm === 'all' || r.activity.group === arm),
    )
    .flatMap((r) => {
      const obs = observe(r)
      return sequences(
        obs.filter((_, i) => chapter === 'all' || r.events[i].chapter === Number(chapter)),
        collapse,
      )
    })
}

export function rateSummary(records: StudyRecord[], arm: string, chapter: string, collapse: boolean) {
  const units = selected(records, arm, chapter, collapse)
  const counts = sourceRates(units)
    .map((r) => r.rate)
    .filter((r): r is number => r !== null)
  return {
    n: counts.length,
    mean: counts.length ? counts.reduce((a, b) => a + b, 0) / counts.length : null,
    transitions: units.reduce((n, u) => n + u.codes.length - 1, 0),
  }
}

export function quiz(answers: Answer[]) {
  const marked = answers.filter((a) => Number.isFinite(a.score))
  return marked.length ? marked.reduce((n, a) => n + a.score!, 0) : null
}
export function elapsedSeconds(record: StudyRecord): number | null {
  const elapsed = Date.parse(record.updated) - Date.parse(record.started)
  return record.completed && Number.isFinite(elapsed) && elapsed >= 0 ? elapsed / 1000 : null
}
export function issues(r: StudyRecord) {
  const issues = []
  if (r.events.some((e, i) => i && e.index !== r.events[i - 1].index + 1)) issues.push('序號不連續')
  if (!r.completed) issues.push('未完成')
  if (!validStudyProgress(r) || (r.completed && r.decisions.length !== studyDaysOf(r.activity)))
    issues.push('決策日不足、重複或超出範圍')
  if (r.completed && (!r.pre.length || !r.post.length)) issues.push('缺測驗')
  if (r.completed && r.transfer.length < 2) issues.push('缺遷移任務')
  return issues.join('、') || '已完成'
}
export function csv(rows: unknown[][]) {
  return (
    '\uFEFF' +
    rows
      .map((row) =>
        row
          .map((value) => {
            let s =
              typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value ?? '')
            if (typeof value === 'string' && /^\s*[=+@-]|^[\t\r\n]/.test(s)) s = "'" + s
            return '"' + s.replaceAll('"', '""') + '"'
          })
          .join(','),
      )
      .join('\r\n') +
    '\r\n'
  )
}
export function exportRows(data: Data) {
  const ids = ['activity', 'participant', 'group', 'role', 'version', 'studyDays']
  const key = (r: StudyRecord) => [
    r.activity.code,
    r.id,
    r.activity.group,
    r.activity.roleId,
    r.activity.version,
    studyDaysOf(r.activity),
  ]
  const records = data.records.filter((r) => r.activity.version === VERSION && validStudyProgress(r))
  const byId = new Map(records.map((r) => [r.id, r]))
  return {
    participants: csv([
      [
        ...ids,
        'start',
        'updated',
        'completed',
        'elapsedSeconds',
        'pre',
        'post',
        'decisions',
        'events',
        'N_with_next',
        'NS',
        'NS_rate',
        'quality',
      ],
      ...records.map((r) => {
        const c = sourceRates(sequences(observe(r)))[0]
        return [
          ...key(r),
          r.started,
          r.updated,
          r.completed,
          elapsedSeconds(r),
          quiz(r.pre),
          quiz(r.post),
          r.decisions.length,
          r.events.length,
          c?.n ?? 0,
          c?.ns ?? 0,
          c?.rate,
          issues(r),
        ]
      }),
    ]),
    events: csv([
      [...ids, 'index', 'at', 'day', 'date', 'chapter', 'phase', 'code', 'action', 'detail'],
      ...records.flatMap((r) =>
        r.events.map((e) => [
          ...key(r),
          e.index,
          e.at,
          e.day,
          e.date,
          e.chapter,
          e.phase,
          e.code,
          e.action,
          e.detail,
        ]),
      ),
    ]),
    decisions: csv([
      [...ids, 'day', 'date', 'action', 'reason', 'confidence', 'cash', 'assets', 'positions'],
      ...records.flatMap((r) =>
        r.decisions.map((d) => [
          ...key(r),
          d.day,
          d.date,
          d.action,
          d.reason,
          d.confidence,
          d.cash,
          d.assets,
          d.positions,
        ]),
      ),
    ]),
    responses: csv([
      [...ids, 'section', 'question_id', 'question', 'answer', 'reason', 'confidence', 'score'],
      ...records.flatMap((r) => [
        ...(['pre', 'post', 'transfer'] as const).flatMap((section) =>
          r[section].map((a) => [
            ...key(r),
            section,
            a.id,
            a.question,
            a.answer,
            a.reason,
            a.confidence,
            a.score,
          ]),
        ),
        [...key(r), 'reflection', '', '', r.reflection, '', '', ''],
      ]),
    ]),
    reviews: csv([
      [
        'participant',
        'studyDays',
        'rater',
        'source',
        'integration',
        'risk',
        'revision',
        'total',
        'note',
        'at',
      ],
      ...data.reviews
        .filter((r) => byId.has(r.id))
        .map((r) => [
          r.id,
          studyDaysOf(byId.get(r.id)!.activity),
          r.rater,
          ...r.scores,
          r.scores.reduce((a, b) => a + b, 0),
          r.note,
          r.at,
        ]),
    ]),
  }
}
export function transitions(cells: Cell[][], studyDays: StudyDays = 36) {
  return csv([
    [
      'from',
      'to',
      'frequency',
      'probability',
      'expected',
      'adjusted_residual',
      'bonferroni_p',
      'low_expected',
      'studyDays',
    ],
    ...cells
      .flat()
      .map((c) => [
        c.from,
        c.to,
        c.count,
        c.probability,
        c.expected,
        c.z,
        c.adjustedP,
        c.expected !== null && c.expected < 5,
        studyDays,
      ]),
  ])
}
export function download(name: string, value: string) {
  const link = document.createElement('a')
  link.download = name
  const mime = name.endsWith('.svg')
    ? 'image/svg+xml'
    : name.endsWith('.json')
      ? 'application/json'
      : name.endsWith('.csv')
        ? 'text/csv'
        : 'text/plain'
  link.href = URL.createObjectURL(new Blob([value], { type: mime + ';charset=utf-8' }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10000)
}
