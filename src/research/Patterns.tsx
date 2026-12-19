import { useMemo, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import { designOf, studyDaysOf, type StudyDesign, type StudyDays, type StudyRecord } from '../contracts'
import { alphabet, sharedAlphabet, labels, lagOne, sds, type Cell } from './lsa'
import { armsFor, designs, policyNames } from './design'
import { download, rateSummary, selected, transitions } from './report'

const metrics = {
  count: '轉換次數',
  probability: '條件機率',
  expected: '期望次數',
  z: '調整後殘差 Z',
  adjustedP: '校正後 p 值',
}
const pct = (n: number | null) => (n === null ? '—' : (100 * n).toFixed(1) + '%')
const fmt = (n: number | null) => (n === null ? '—' : n.toFixed(2))
const description = (c: Cell) =>
  c.from +
  ' → ' +
  c.to +
  '　' +
  c.count +
  ' 次　' +
  pct(c.probability) +
  '　期望 ' +
  fmt(c.expected) +
  '　Z ' +
  fmt(c.z)
const point = (code: string, codes: readonly string[]) => {
  const a = (codes.indexOf(code) * Math.PI * 2) / codes.length - Math.PI / 2
  return { x: 230 + Math.cos(a) * 157, y: 223 + Math.sin(a) * 157 }
}
function arrow(c: Cell, codes: readonly string[]) {
  const a = point(c.from, codes),
    b = point(c.to, codes)
  if (c.from === c.to) {
    return (
      <path
        d="M -15 -14 C -64 -66 64 -66 15 -16"
        transform={
          'translate(' +
          a.x +
          ' ' +
          a.y +
          ') rotate(' +
          ((Math.atan2(a.y - 223, a.x - 230) * 180) / Math.PI + 90) +
          ')'
        }
      />
    )
  }
  const length = Math.hypot(b.x - a.x, b.y - a.y),
    u = (b.x - a.x) / length,
    v = (b.y - a.y) / length
  const bend = Math.min(26, length / 6)
  return (
    <path
      d={[
        'M',
        a.x + u * 21 - v * 4,
        a.y + v * 21 + u * 4,
        'Q',
        (a.x + b.x) / 2 - v * bend,
        (a.y + b.y) / 2 + u * bend,
        b.x - u * 25 - v * 4,
        b.y - v * 25 + u * 4,
      ].join(' ')}
    />
  )
}
export function Patterns({
  records,
  code,
  studyDays,
  design = 'guidance',
  free = false,
  policy,
}: {
  records: StudyRecord[]
  code: string
  studyDays: StudyDays
  design?: StudyDesign
  free?: boolean
  policy?: keyof typeof policyNames
}) {
  const single = policy === 'open' || policy === 'resumed'
  const [arm, setArm] = useState('all'),
    [chapter, setChapter] = useState('all'),
    [merge, setMerge] = useState(false)
  const [metric, setMetric] = useState<keyof typeof metrics>('count')
  const [filter, setFilter] = useState('top')
  const [common, setCommon] = useState(false)
  const codes = common || design === 'guidance' ? sharedAlphabet : alphabet
  const svg = useRef<SVGSVGElement>(null)
  const { units, matrix, comparison } = useMemo(() => {
    const within = records.filter(
      (r) =>
        r.activity.code === code &&
        designOf(r.activity) === design &&
        (r.activity.general === 'free') === free &&
        studyDaysOf(r.activity) === studyDays,
    )
    const units = selected(within, arm, chapter, merge, common)
    if (!units.some((u) => u.codes.length >= 2)) return { units, matrix: null, comparison: [] }
    return {
      units,
      matrix: lagOne(
        units.map((u) => u.codes),
        codes,
      ),
      comparison: (single ? ['all'] : armsFor(design)).map((g) =>
        rateSummary(within, g, chapter, merge, common),
      ),
    }
  }, [records, arm, chapter, merge, common, codes, code, design, studyDays, free, single])
  const flat = matrix?.cells.flat() ?? []
  const edges = flat
    .filter(
      (c) =>
        c.count > 0 &&
        (filter === 'top' ||
          (filter === 'z'
            ? (c.z ?? 0) > 1.96
            : (c.adjustedP ?? 1) < 0.05 && (c.z ?? 0) > 0 && (c.expected ?? 0) >= 5)),
    )
    .sort((a, b) => b.count - a.count)
    .slice(0, filter === 'top' ? 9 : flat.length)
  const file = [
    code,
    free ? 'free' : studyDays + 'd',
    design,
    policy ? policy + '-' + arm : arm,
    chapter,
    common ? 'common' : 'all',
    merge ? 'merged' : 'raw',
  ].join('-')
  const max = Math.max(1, ...flat.map((c) => Math.abs(c[metric] ?? 0)))
  return (
    <>
      <div className="tp-r-box">
        <p>
          僅分析目前活動的 {free ? '自由遊玩' : studyDays + ' 日'}紀錄。其他活動與不同天數的資料分開計算。
        </p>
        <div className="tp-r-row">
          <label>
            學習階段
            <select value={chapter} onChange={(e) => setChapter(e.target.value)}>
              <option value="all">全六章</option>
              {[0, 1, 2, 3, 4, 5].map((c) => (
                <option key={c} value={c}>
                  第 {c + 1} 章
                </option>
              ))}
            </select>
          </label>
          {!single && (
            <>
              <label>
                矩陣與圖表分組
                <select value={arm} onChange={(e) => setArm(e.target.value)}>
                  <option value="all">所有組別</option>
                  <option value="A">A　{designs[design].A}</option>
                  <option value="B">B　{designs[design].B}</option>
                  {design === 'threeArm' && <option value="C">C　{designs[design].C}</option>}
                </select>
              </label>
              <label>
                分析範圍
                <select
                  value={common ? 'common' : 'all'}
                  onChange={(e) => setCommon(e.target.value === 'common')}
                >
                  <option value="all">所有主動操作</option>
                  <option value="common">只比較共同操作</option>
                </select>
              </label>
            </>
          )}
          <label className="tp-r-check">
            <input type="checkbox" checked={merge} onChange={(e) => setMerge(e.target.checked)} />
            合併連續同類
          </label>
        </div>
        <p>
          {common
            ? '學堂操作與停留紀錄會切開序列，前後兩步不會被視為相鄰。'
            : '強制進入、必答與必修完成會切開序列，保留自主操作。'}
        </p>
        {!matrix && (
          <>
            <h3>尚無可分析的行為轉換</h3>
            <p>
              {!records.length
                ? '等待真人操作紀錄。'
                : '目前篩選範圍內有 ' +
                  units.reduce((n, u) => n + u.codes.length, 0) +
                  ' 筆主動行為、0 次轉換。'}
              同一位參與者在同一決策日連續操作兩次後，請按「重新整理」。斷線或續玩會另起一段。
            </p>
          </>
        )}
        {comparison.some((a) => a.n > 0) && (
          <>
            <h3>閱讀消息後的下一步是查閱來源嗎？</h3>
            {design === 'threeArm' && (
              <p>
                {(
                  [
                    [0, 1],
                    [0, 2],
                    [1, 2],
                  ] as const
                )
                  .map(([left, right]) => {
                    const a = comparison[left]?.mean,
                      b = comparison[right]?.mean
                    const labels = armsFor(design)
                    return (
                      labels[left] +
                      ' − ' +
                      labels[right] +
                      '：' +
                      (a == null || b == null ? '—' : ((a - b) * 100).toFixed(1) + ' 個百分點')
                    )
                  })
                  .join('　／　')}
              </p>
            )}
            {comparison.map((a, i) =>
              a.mean === null ? null : (
                <div className="tp-r-compare" key={i}>
                  <span>
                    {single ? '通用組' : armsFor(design)[i] + ' ' + designs[design][armsFor(design)[i]]}
                  </span>
                  <div>
                    <i style={{ width: pct(a.mean) }} />
                  </div>
                  <b>{pct(a.mean)}</b>
                  <span>
                    {a.n} {policy ? '局' : '人'}
                  </span>
                </div>
              ),
            )}
            <p>
              {policy
                ? '按局計算閱讀消息後查閱來源的比例，再取平均。沒有後續操作的閱讀不列入分母。'
                : '按人計算 N → S 占所有有後續行為的 N 的比例，再取組內平均。沒有分母者不列入。各組沿用同一章節與合併設定。'}
            </p>
          </>
        )}
      </div>
      {matrix && (
        <div className="tp-r-grid">
          <div className="tp-r-box">
            <div className="tp-r-row">
              <h3>Lag +1　{matrix.total} 次</h3>
              <select
                aria-label="矩陣指標"
                value={metric}
                onChange={(e) => setMetric(e.target.value as keyof typeof metrics)}
              >
                {Object.entries(metrics).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <p>橫列是先發行為，直欄是下一步。共 {units.length} 段，跨日、讀檔或中斷後另起一段。</p>
            <div className="tp-r-scroll">
              <table className="tp-r-matrix">
                <thead>
                  <tr>
                    <th>↓ →</th>
                    {codes.map((c) => (
                      <th key={c}>{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {matrix.cells.map((row, i) => (
                    <tr key={i}>
                      <th>{codes[i]}</th>
                      {row.map((c) => {
                        const n = c[metric],
                          low = c.expected !== null && c.expected < 5 && c.expected > 0
                        return (
                          <td
                            key={c.to}
                            title={description(c)}
                            style={{
                              background:
                                'rgba(' +
                                ((n ?? 0) < 0 ? '244,129,128,' : '68,210,183,') +
                                (0.43 * Math.abs(n ?? 0)) / max +
                                ')',
                            }}
                          >
                            {n === null
                              ? '—'
                              : metric === 'count'
                                ? n
                                : metric === 'probability'
                                  ? pct(n)
                                  : metric === 'adjustedP' && n < 0.001
                                    ? '<.001'
                                    : fmt(n)}
                            {low && metric !== 'count' && metric !== 'probability' && <sup>*</sup>}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              — 無法估計　<sup>*</sup> 期望小於 5。p 值用常態近似，依本表可估格數做 Bonferroni 校正。
            </p>
            <div className="tp-r-key">
              {codes.map((c) => (
                <span key={c}>
                  <b>{c}</b> {labels[c]}
                </span>
              ))}
            </div>
            <div className="tp-r-row">
              <button
                onClick={() =>
                  download(
                    file + '-transitions.csv',
                    transitions(
                      matrix.cells,
                      free ? 'free' : studyDays,
                      design,
                      common,
                      code,
                      single ? policy : arm,
                      chapter,
                      merge,
                    ),
                  )
                }
              >
                <Download /> 矩陣 CSV
              </button>
              <button disabled={!units.length} onClick={() => download(file + '.sds', sds(units, codes))}>
                <Download /> GSEQ SDS
              </button>
            </div>
          </div>
          <div className="tp-r-box">
            <div className="tp-r-row">
              <h3>行為轉換圖</h3>
              <select aria-label="轉換圖篩選" value={filter} onChange={(e) => setFilter(e.target.value)}>
                <option value="top">最常見的 9 條</option>
                <option value="z">Z &gt; 1.96，未校正</option>
                <option value="strict">正向，校正 p &lt; .05 且期望 ≥ 5</option>
              </select>
            </div>
            {!edges.length ? (
              <p>尚無符合這項篩選條件的轉換。</p>
            ) : (
              <>
                <svg
                  ref={svg}
                  className="tp-r-network"
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 460 450"
                  role="img"
                  aria-label="行為轉換圖"
                >
                  <desc>
                    {free ? '自由遊玩' : studyDays + ' 日活動'}，
                    {policy ? policyNames[policy] : designs[design].title}，
                    {common ? '共同操作' : '主動操作'}，共 {matrix.total} 次轉換。
                  </desc>
                  <rect width="460" height="450" fill="#101c31" />
                  <defs>
                    <marker
                      id="tideportArrow"
                      markerWidth="8"
                      markerHeight="8"
                      refX="6"
                      refY="4"
                      orient="auto"
                      markerUnits="userSpaceOnUse"
                    >
                      <path d="M0 0L8 4L0 8Z" fill="#ffc36d" />
                    </marker>
                  </defs>
                  {edges.map((c) => (
                    <g
                      key={c.from + c.to}
                      stroke="#ffc36d"
                      fill="none"
                      markerEnd="url(#tideportArrow)"
                      strokeWidth={1 + (3 * c.count) / edges[0].count}
                    >
                      <title>{description(c)}</title>
                      {arrow(c, codes)}
                    </g>
                  ))}
                  {codes.map((c) => (
                    <g key={c}>
                      <circle
                        cx={point(c, codes).x}
                        cy={point(c, codes).y}
                        r="20"
                        fill="#172945"
                        stroke="#6ef1cd"
                        strokeWidth="2"
                      />
                      <text
                        x={point(c, codes).x}
                        y={point(c, codes).y + 7}
                        fill="#6ef1cd"
                        fontSize="21"
                        textAnchor="middle"
                        fontFamily="monospace"
                      >
                        {c}
                      </text>
                    </g>
                  ))}
                </svg>
                <p>線越粗次數越高。{!single && '不同組圖形僅供探索，不能據此認定組間差異。'}</p>
                <details>
                  <summary>查看 {edges.length} 條路徑</summary>
                  {edges.map((c) => (
                    <p key={c.from + c.to}>{description(c)}</p>
                  ))}
                </details>
                <button
                  disabled={!edges.length}
                  onClick={() => download(file + '-' + filter + '.svg', svg.current!.outerHTML)}
                >
                  <Download /> 下載 SVG
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </>
  )
}
