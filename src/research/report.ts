import type { Answer, Code, StudyRecord } from '../contracts'
import type { Config, Data, Researcher } from './client'
import { sequences, sourceRates, type Observation, type Cell } from './lsa'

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
    .filter((r) => arm === 'all' || r.activity.group === arm)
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
export function issues(r: StudyRecord) {
  const issues = []
  if (r.events.some((e, i) => i && e.index !== r.events[i - 1].index + 1)) issues.push('序號不連續')
  if (!r.completed) issues.push('未完成')
  if (r.completed && new Set(r.decisions.map((d) => d.day)).size !== 36) issues.push('決策日不足或重複')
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
  const ids = ['activity', 'participant', 'group', 'role', 'version']
  const key = (r: StudyRecord) => [
    r.activity.code,
    r.id,
    r.activity.group,
    r.activity.roleId,
    r.activity.version,
  ]
  const { records } = data
  return {
    participants: csv([
      [
        ...ids,
        'start',
        'updated',
        'completed',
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
      ['participant', 'rater', 'source', 'integration', 'risk', 'revision', 'total', 'note', 'at'],
      ...data.reviews.map((r) => [
        r.id,
        r.rater,
        ...r.scores,
        r.scores.reduce((a, b) => a + b, 0),
        r.note,
        r.at,
      ]),
    ]),
  }
}
export function transitions(cells: Cell[][]) {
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

// The preview uses no local or remote participant data. All IDs and exports identify the examples.
export function demonstration(roleId: string): Researcher {
  const config: Config = {
    code: 'DEMO',
    version: 'demo-v1',
    roleId,
    name: '合成紀錄練習場',
    created: '2026-01-02',
    closed: true,
    group: 'random',
  }
  const data: Data = {
    waiting: [],
    reviews: [],
    records: Array.from({ length: 12 }, (_, i) => {
      const group = i % 2 ? 'B' : 'A'
      const id = 'DEMO-' + String(i + 1).padStart(2, '0')
      const started = '2026-01-02T00:00:00Z'
      const r: StudyRecord = {
        id,
        started,
        updated: '2026-01-02T01:00:00Z',
        activity: { code: 'DEMO', group, participant: id, roleId, version: config.version },
        completed: i < 10,
        events: [],
        pre: [],
        post: [],
        decisions: [],
        reflection: '',
        transfer: [],
      }
      for (let day = 0; day < (r.completed ? 36 : 3 * i - 24); day++) {
        const codes = ['NSMRPVT', 'NSMPW', 'NSRRPVT', 'NMPW', 'NNRSVPW', 'NMRPT', 'NSMRPW', 'NMPVT'][
          (day * 3 + i * i + (i % 2)) % 8
        ]
        const date = new Date(Date.UTC(2020, 0, 1 + day)).toISOString().slice(0, 10)
        for (const code of codes)
          r.events.push({
            day,
            date,
            at: new Date(Date.parse(started) + r.events.length * 9000).toISOString(),
            index: r.events.length + 1,
            chapter: Math.floor(day / 6),
            phase: 'play',
            code: code as Code,
            action: '模擬操作 ' + code,
            detail: '',
          })
        r.decisions.push({
          date,
          day,
          action: codes.at(-1) === 'W' ? '維持' : '買入',
          reason: '示例',
          confidence: 3,
          cash: 3000,
          assets: 5000,
          positions: {} as StudyRecord['decisions'][number]['positions'],
        })
      }
      const answer = (n: number, section: string) => ({
        id: section + n,
        question: '示例題 ' + (n + 1),
        answer: '合成作答',
        reason: '練習資料',
        confidence: 3,
        score: (i + n) % 3 ? 1 : 0,
      })
      r.pre = Array.from({ length: 5 }, (_, j) => answer(j, 'pre'))
      if (r.completed) {
        r.post = Array.from({ length: 5 }, (_, j) => answer(j + 1, 'post'))
        r.transfer = [
          {
            id: 'decision',
            question: '兩週後要付 3,000 元，目前現金 4,000 元。同學認為訂單已確定。',
            answer: '先保留現金',
            reason: '群組轉貼同一則報導，還沒看到公司公告。',
            confidence: 3,
          },
          {
            id: 'revision',
            question: '公司公告試產，仍未簽約。要調整金額嗎？',
            answer: '維持原案',
            reason: '試產有進展，但不等於已經簽約。繳費之前還有支出。',
            confidence: 4,
          },
        ]
      }
      return r
    }),
  }
  return {
    list: async () => [config],
    detail: async () => structuredClone(data),
    review: async (_, r) => {
      data.reviews = [...data.reviews.filter((v) => v.id !== r.id || v.rater !== r.rater), r]
    },
    create: async () => '',
    logout: async () => {},
    withdraw: async () => {},
    close: async () => {},
  }
}
