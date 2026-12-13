import { designOf, studyDaysOf, type StudyDesign, type StudyDays, type StudyRecord } from '../contracts'
import { condition, generalPolicy, forced, isSchoolEvent, validDesign } from './design'
import { cohortOf, learning, learningGroups, learningSummary, proportion, quiz } from './learning'
export { quiz } from './learning'
import { VERSION, validStudyDays, validStudyProgress, type Config, type Data } from './client'
import { sequences, sourceRates, type Observation, type Cell } from './lsa'

export function currentActivityData(activity: Config, data: Data): Data {
  if (activity.version !== VERSION || !validStudyDays(activity) || !validDesign(activity))
    return { records: [], waiting: [], reviews: [] }
  const records = data.records.filter(
    (r) =>
      r.activity.version === VERSION &&
      (activity.code === 'GENERAL'
        ? !!r.activity.general
        : !r.activity.general && studyDaysOf(r.activity) === studyDaysOf(activity)) &&
      designOf(r.activity) === designOf(activity) &&
      validStudyProgress(r) &&
      r.activity.code === activity.code &&
      r.activity.participant === r.id &&
      (activity.code === 'GENERAL' || r.activity.roleId === activity.roleId) &&
      (activity.code === 'GENERAL' || activity.group === 'random' || r.activity.group === activity.group),
  )
  const included = new Set(records.map((r) => r.id))
  return { records, waiting: data.waiting, reviews: data.reviews.filter((r) => included.has(r.id)) }
}

export function collectionCounts(data: Data) {
  const segments = selected(data.records, 'all', 'all', false)
  const actions = segments.reduce((n, s) => n + s.codes.length, 0)
  return { people: data.records.length + data.waiting.length, actions, pairs: actions - segments.length }
}

export function observe(record: StudyRecord, common = false): Observation[] {
  return record.events.map((e) => {
    const skip = forced(e) || (common && isSchoolEvent(e))
    return {
      participant: record.activity.participant,
      session: record.id,
      id: String(e.index),
      sequence: e.index,
      day: e.day + '-' + e.date,
      phase: e.phase,
      code: e.code,
      boundary: skip || /^(offline|online|resume|disconnect|reconnect)$/i.test(e.action),
      exclude: skip || e.phase !== 'play' || e.code === 'system',
    }
  })
}
function isolated(records: StudyRecord[]) {
  const rows = records.filter((r) => r.activity.version === VERSION && validStudyProgress(r))
  return new Set(rows.map(cohortOf)).size > 1 ? [] : rows
}
export function selected(
  records: StudyRecord[],
  arm: string,
  chapter: string,
  collapse: boolean,
  common = false,
) {
  return isolated(records)
    .filter((r) => arm === 'all' || r.activity.group === arm)
    .flatMap((r) => {
      const obs = observe(r, common)
      return sequences(
        obs.filter((_, i) => chapter === 'all' || r.events[i].chapter === Number(chapter)),
        collapse,
      )
    })
}

export function rateSummary(
  records: StudyRecord[],
  arm: string,
  chapter: string,
  collapse: boolean,
  common = false,
) {
  const units = selected(records, arm, chapter, collapse, common)
  const counts = sourceRates(units)
    .map((r) => r.rate)
    .filter((r): r is number => r !== null)
  return {
    n: counts.length,
    mean: counts.length ? counts.reduce((a, b) => a + b, 0) / counts.length : null,
    transitions: units.reduce((n, u) => n + u.codes.length - 1, 0),
  }
}

export function elapsedSeconds(record: StudyRecord): number | null {
  const elapsed = Date.parse(record.updated) - Date.parse(record.started)
  return record.completed && Number.isFinite(elapsed) && elapsed >= 0 ? elapsed / 1000 : null
}
export function issues(r: StudyRecord) {
  const issues = []
  if (r.events.some((e, i) => i && e.index !== r.events[i - 1].index + 1)) issues.push('序號不連續')
  if (!r.completed) issues.push('未完成')
  if (r.activity.general) return issues.join('、') || '已完成'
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
  const ids = ['activity', 'participant', 'group', 'role', 'version', 'studyDays', 'design', 'condition']
  const key = (r: StudyRecord) => [
    r.activity.code,
    r.id,
    r.activity.group,
    r.activity.roleId,
    r.activity.version,
    r.activity.general === 'free' ? 'free' : studyDaysOf(r.activity),
    designOf(r.activity),
    generalPolicy(r) === 'resumed' ? '舊版續玩後開放' : condition(r.activity),
  ]
  const records = isolated(data.records)
  const rows = records.map(learning)
  const totals = rows.map((r) => learningSummary([r]))
  const groups = learningGroups(rows)
  const learningHeader = [
    'schoolAccess',
    'schoolUsers',
    'visits',
    'voluntaryVisits',
    'requiredVisits',
    'completions',
    'completionRate',
    'timedVisits',
    'visibleSeconds',
    'interactions',
    'attempts',
    'correct',
    'accuracy',
    'editsBefore',
    'editsDuring',
    'editsAfter',
    'editsWithoutLesson',
    'sourceOpens',
    'pairedTests',
    'pairedPre',
    'pairedPost',
    'testChange',
  ]
  const metrics = (s: ReturnType<typeof learningSummary>) => [
    s.access,
    s.access ? s.users : null,
    s.access ? s.visits : null,
    s.access ? s.optional : null,
    s.access ? s.required : null,
    s.access ? s.completed : null,
    s.completionRate,
    s.access ? s.timed : null,
    s.seconds,
    s.access ? s.interactions : null,
    s.access ? s.attempts : null,
    s.access ? s.correct : null,
    s.accuracy,
    s.visits ? s.before : null,
    s.visits ? s.during : null,
    s.visits ? s.after : null,
    s.other,
    s.readings,
    s.paired,
    s.pre,
    s.post,
    s.change,
  ]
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
        ...learningHeader,
      ],
      ...records.map((r, i) => {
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
          ...metrics(totals[i]),
        ]
      }),
    ]),
    events: csv([
      [...ids, 'index', 'at', 'day', 'date', 'chapter', 'phase', 'code', 'action', 'detail', 'forced'],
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
          forced(e),
        ]),
      ),
    ]),
    groups: csv([
      [
        'activity',
        'group',
        'role',
        'version',
        'studyDays',
        'design',
        'condition',
        'participants',
        ...learningHeader,
      ],
      ...groups.map((s) => {
        const r = rows.find((r) => r.record.activity.group === s.group)!.record
        const fields = key(r).slice(2)
        if (r.activity.general) fields[1] = '各角色'
        return [r.activity.code, ...fields, s.count, ...metrics(s)]
      }),
    ]),
    lessons: csv([
      [
        ...ids,
        'topicId',
        'title',
        'visits',
        'requiredVisits',
        'completed',
        'completionRate',
        'timedVisits',
        'visibleSeconds',
        'interactions',
        'attempts',
        'correct',
        'accuracy',
      ],
      ...rows.flatMap((r, i) =>
        totals[i].topics.map((t) => [
          ...key(r.record),
          t.id,
          t.title,
          t.visits,
          t.forced,
          t.completed,
          proportion(t.completed, t.visits),
          t.timed,
          t.timed ? t.seconds : null,
          t.interactions,
          t.attempts,
          t.correct,
          proportion(t.correct, t.attempts),
        ]),
      ),
    ]),
    visits: csv([
      [
        ...ids,
        'day',
        'date',
        'index',
        'topicId',
        'title',
        'required',
        'completed',
        'visibleSeconds',
        'interactions',
        'attempts',
        'correct',
      ],
      ...rows.flatMap((r) =>
        r.visits.map((v) => [
          ...key(r.record),
          v.day,
          v.date,
          v.index,
          v.id,
          v.title,
          v.required,
          v.completed,
          v.seconds,
          v.interactions,
          v.attempts,
          v.correct,
        ]),
      ),
    ]),
    sources: csv([
      [...ids, 'channel', 'label', 'count', 'totalOpens', 'share'],
      ...rows.flatMap((r, i) =>
        totals[i].sources.map((s) => [
          ...key(r.record),
          s.channel,
          s.name,
          s.count,
          totals[i].readings,
          s.share,
        ]),
      ),
    ]),
    revisions: csv([
      [
        ...ids,
        'day',
        'date',
        'index',
        'learningStage',
        'topic',
        'code',
        'previousPlan',
        'action',
        'detail',
      ],
      ...rows.flatMap((r) =>
        r.orders.map((o) => [
          ...key(r.record),
          o.day,
          o.date,
          o.index,
          o.stage,
          o.topic,
          o.code,
          o.previous,
          o.action,
          o.detail,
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
      [...ids, 'rater', 'source', 'integration', 'risk', 'revision', 'total', 'note', 'at'],
      ...data.reviews
        .filter((r) => byId.has(r.id))
        .map((r) => [
          ...key(byId.get(r.id)!),
          r.rater,
          ...r.scores,
          r.scores.reduce((a, b) => a + b, 0),
          r.note,
          r.at,
        ]),
    ]),
  }
}
export function transitions(
  cells: Cell[][],
  studyDays: StudyDays | 'free' = 36,
  design: StudyDesign = 'guidance',
  common = false,
  activity = '',
  group = 'all',
  chapter = 'all',
  merge = false,
) {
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
      'activity',
      'group',
      'chapter',
      'merged',
      'design',
      'scope',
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
        activity,
        group,
        chapter,
        merge,
        design,
        common ? 'common' : 'all',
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
