import { useMemo } from 'react'
import { designOf, type StudyDesign } from '../contracts'
import { type Data, validStudyProgress, VERSION } from './client'
import { designs, generalPolicy } from './design'
import { cohortOf, learning, learningGroups, percentage, proportion } from './learning'

const score = (n: number | null) => (n === null ? '—' : n.toFixed(2))
const seconds = (n: number | null) =>
  n === null ? '—' : n.toLocaleString('zh-TW', { maximumFractionDigits: 1 }) + ' 秒'
const label = { before: '學習前', during: '學習中', after: '學習後', noLesson: '未進入或已中斷' }
export function StudyMetrics({ data, design }: { data: Data; design: StudyDesign }) {
  const rows = useMemo(() => {
    const valid = data.records.filter(
      (r) => r.activity.version === VERSION && designOf(r.activity) === design && validStudyProgress(r),
    )
    return new Set(valid.map(cohortOf)).size > 1 ? [] : valid.map(learning)
  }, [data, design])
  const groups = learningGroups(rows)
  const policy = rows.length ? generalPolicy(rows[0].record) : undefined
  const groupTitle = (group: 'A' | 'B' | 'C' | 'open') =>
    group === 'open'
      ? '通用組 · 全面開放'
      : policy === 'resumed'
        ? '原 ' + group + ' 組 · 續玩後開放'
        : group + '　' + designs[design][group]
  if (!rows.length)
    return (
      <section className="tp-r-box">
        <h2>等待學習紀錄</h2>
        <p>收到參與者的操作與作答後，這裡會整理學習歷程。</p>
      </section>
    )
  return (
    <>
      {rows[0].record.activity.general ? (
        <p>通用組依每局遊玩紀錄統計，沒有研究前後測。此頁的人數以遊戲局數計。</p>
      ) : (
        <section className="tp-r-box">
          <h2>前後測變化</h2>
          <p>
            {designs[design].description}　目前只計算此活動已收到的紀錄，含未完成者。—
            表示沒有可計算的資料。
          </p>
          <div className="tp-r-scroll">
            <table>
              <thead>
                <tr>
                  {['組別', '收到紀錄', '可配對', '前測平均', '後測平均', '平均變化'].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <tr key={g.group}>
                    <th>{groupTitle(g.group)}</th>
                    <td>{g.count} 人</td>
                    <td>{g.paired} 人</td>
                    <td>{score(g.pre)}</td>
                    <td>{score(g.post)}</td>
                    <td>{score(g.change)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <small>
            僅配對同一人已提交的等題數前後測。平均變化為後測分數減前測分數，無法單獨推論教學效果。
          </small>
        </section>
      )}
      {design !== 'guidance' && (
        <section className="tp-r-box">
          <h2>小學堂使用情形</h2>
          {groups.map((g) => (
            <article className="tp-r-response" key={g.group}>
              <b>{groupTitle(g.group)}</b>
              {!g.access ? (
                <p>這一組沒有小學堂，不列入課程指標。</p>
              ) : !g.visits ? (
                <p>尚無開課紀錄。</p>
              ) : (
                <>
                  <p>
                    {g.users} {policy ? '局' : '人'}進入　·　主動 {g.optional} 次　·　必修 {g.required}{' '}
                    次　·　互動 {g.interactions} 次
                  </p>
                  <p>
                    完成 {g.completed} / {g.visits} 次（{percentage(g.completionRate)}）　·　
                    {g.attempts
                      ? '答對 ' + g.correct + ' / ' + g.attempts + ' 題（' + percentage(g.accuracy) + '）'
                      : '尚無檢核作答'}
                  </p>
                  <div className="tp-r-scroll">
                    <table>
                      <thead>
                        <tr>
                          {['主題', '進入', '完成率', '有計時', '總停留', '答對率'].map((s) => (
                            <th key={s}>{s}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {g.topics.map((t) => (
                          <tr key={t.id}>
                            <td>{t.title}</td>
                            <td>{t.visits} 次</td>
                            <td>{percentage(proportion(t.completed, t.visits))}</td>
                            <td>{t.timed} 次</td>
                            <td>{seconds(t.timed ? t.seconds : null)}</td>
                            <td>{percentage(proportion(t.correct, t.attempts))}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p>
                    同日改單　學習前 {g.before} 次　·　學習後 {g.after} 次
                  </p>
                </>
              )}
            </article>
          ))}
          <small>
            完成率以進入課程的次數為分母，僅完成課程才算一次。答對率以實際作答次數為分母。停留時間只加總有回傳的時段，不能判斷專注程度。
          </small>
        </section>
      )}
      <section className="tp-r-box">
        <h2>閱讀管道</h2>
        <div className="tp-r-grid">
          {groups.map((g) => (
            <div key={g.group}>
              <h3>{groupTitle(g.group)}</h3>
              {!g.readings ? (
                <p>等待主動閱讀紀錄。</p>
              ) : (
                g.sources.map((s) => (
                  <div className="tp-r-compare" key={s.channel}>
                    <span>{s.name}</span>
                    <div>
                      <i style={{ width: percentage(s.share) }} />
                    </div>
                    <b>{percentage(s.share)}</b>
                    <span>{s.count} 次</span>
                  </div>
                ))
              )}
            </div>
          ))}
        </div>
        <small>
          各管道的主動開啟次數除以組內所有新聞、原始來源與事件預告的主動開啟次數。重讀會再次計入。
        </small>
      </section>
      {design !== 'guidance' && (
        <section className="tp-r-box">
          <h2>學習前後的委託修改</h2>
          <p>
            只比較有開課的決策日。同日第一次進入前列為學習前，完成或關閉後列為學習後。未觀察到改單，也可能是尚未擬單。
          </p>
          {!rows.some((r) => r.visits.length) ? (
            <p>尚無可對照的學習紀錄。</p>
          ) : (
            rows
              .filter((r) => r.visits.length)
              .map((r) => (
                <details key={r.record.id}>
                  <summary>
                    {groupTitle(r.record.activity.group)}　{r.record.id}　·　進入 {r.visits.length} 次
                  </summary>
                  <div className="tp-r-scroll">
                    <table>
                      <thead>
                        <tr>
                          {['決策日', '階段', '最近主題', '前次方案', '本次操作'].map((s) => (
                            <th key={s}>{s}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {r.orders
                          .filter((o) => o.stage !== 'noLesson')
                          .map((o) => (
                            <tr key={o.index}>
                              <td>{o.day + 1}</td>
                              <td>{label[o.stage]}</td>
                              <td>{o.topic || '—'}</td>
                              <td className="tp-r-detail">{o.previous || '—'}</td>
                              <td className="tp-r-detail">
                                {o.code}　{o.action}　{o.detail}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                  {!r.orders.some((o) => o.stage !== 'noLesson') && (
                    <p>開課當日尚無可對照的委託或觀望紀錄。</p>
                  )}
                </details>
              ))
          )}
        </section>
      )}
    </>
  )
}
