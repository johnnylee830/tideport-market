/** Lag +1, allowing self transitions. Every row in input is an independent unit. */
export const labels = {
  N: '閱讀消息',
  S: '查看來源',
  M: '市場比較',
  R: '風險試算',
  P: '擬定方案',
  V: '修改方案',
  T: '確認交易',
  W: '主動觀望',
  O: '其他操作',
  F: '查看預告',
  L: '主動進入學堂',
  K: '完成課程',
  Q: '回答檢核',
  I: '操作教材',
}
export const alphabet = Object.keys(labels) as (keyof typeof labels)[]
export const sharedAlphabet = alphabet.filter((c) => !['L', 'K', 'Q', 'I'].includes(c))
export type Observation = {
  participant: string
  session: string
  day: string
  phase: string
  code?: string | null
  id: string
  sequence: number
  boundary?: boolean
  exclude?: boolean
}
export type Segment = {
  participant: string
  session: string
  day: string
  phase: string
  codes: string[]
}

/** Break on missing records, day changes and reconnection. Passive events never create actions. */
export function sequences(records: Observation[], collapse = false): Segment[] {
  const sorted = [...records].sort(
    (a, b) =>
      a.participant.localeCompare(b.participant) ||
      a.session.localeCompare(b.session) ||
      a.sequence - b.sequence,
  )
  const seen = new Set<string>()
  const output: Segment[] = []
  let current: Segment | undefined
  let last = -1
  for (const e of sorted) {
    const key = JSON.stringify([e.participant, e.session, e.id])
    if (seen.has(key)) continue
    seen.add(key)
    if (
      e.boundary ||
      current?.day !== e.day ||
      current?.session !== e.session ||
      current?.participant !== e.participant ||
      current?.phase !== e.phase ||
      last + 1 !== e.sequence
    ) {
      current = undefined
    }
    last = e.sequence
    if (!e.code || e.exclude || !Object.hasOwn(labels, e.code)) continue
    if (!current) {
      current = { participant: e.participant, session: e.session, day: e.day, phase: e.phase, codes: [] }
      output.push(current)
    }
    if (!collapse || current.codes.at(-1) !== e.code) current.codes.push(e.code)
  }
  return output
}

export type Cell = {
  from: string
  to: string
  count: number
  probability: number | null
  expected: number | null
  z: number | null
  adjustedP: number | null
}

// Two-sided normal approximation via erfc. Only used for exploratory screening.
function twoTailed(z: number) {
  const x = Math.abs(z) / Math.SQRT2
  const t = 1 / (1 + 0.3275911 * x)
  return Math.min(
    1,
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-x * x),
  )
}

export function lagOne(units: string[][], codes: readonly string[] = alphabet) {
  const index = new Map(codes.map((name, i) => [name, i]))
  const counts = codes.map(() => codes.map(() => 0))
  const rows = codes.map(() => 0)
  const columns = [...rows]
  let total = 0
  for (const unit of units) {
    for (let j = 1; j < unit.length; j++) {
      const a = index.get(unit[j - 1]),
        b = index.get(unit[j])
      if (a === undefined || b === undefined) continue
      counts[a][b]++
      rows[a]++
      columns[b]++
      total++
    }
  }
  const cells = codes.map((from, i) =>
    codes.map((to, j): Cell => {
      const count = counts[i][j]
      const expected = total ? (rows[i] * columns[j]) / total : null
      const variance = expected ? expected * (1 - rows[i] / total) * (1 - columns[j] / total) : 0
      const z = variance > 0 && expected !== null ? (count - expected) / Math.sqrt(variance) : null
      return {
        from,
        to,
        count,
        expected,
        probability: rows[i] ? count / rows[i] : null,
        z,
        adjustedP: null,
      }
    }),
  )
  const estimated = cells.flat().filter((c) => c.z !== null)
  for (const c of estimated) c.adjustedP = Math.min(1, twoTailed(c.z!) * estimated.length)
  return { total, cells, rows, columns }
}

/** The denominator includes only N with a valid successor in the same segment. */
export function sourceRates(segments: Segment[]) {
  const grouped = new Map<string, { n: number; ns: number }>()
  for (const { participant, codes } of segments) {
    const v = grouped.get(participant) ?? { n: 0, ns: 0 }
    for (let i = 1; i < codes.length; i++)
      if (codes[i - 1] === 'N') {
        v.n++
        if (codes[i] === 'S') v.ns++
      }
    grouped.set(participant, v)
  }
  return Array.from(grouped, ([participant, v]) => ({
    participant,
    ...v,
    rate: v.n ? v.ns / v.n : null,
  }))
}

/** SDIS event data. One observational unit per uninterrupted decision day. */
export function sds(segments: Segment[], codes: readonly string[] = alphabet) {
  return [
    'Event',
    '($ Behavior = ' + codes.join(' ') + ');',
    '',
    ...segments
      .filter((s) => s.codes.length)
      .flatMap((s, i) => [
        '% Unit ' + (i + 1) + ' ' + [s.participant, s.day].join(' ').replace(/[^a-z0-9 _-]/gi, ''),
        s.codes.join(' ') + ';',
        '',
      ]),
  ].join('\r\n')
}
