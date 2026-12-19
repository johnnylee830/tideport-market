import { useState } from 'react'
import { BookOpen, ArrowRight, Lightbulb, Check, Flag, SquareArrowOutUpRight } from 'lucide-react'
import { company } from './Trading'
import { symbols, studyDaysOf, type Answer, type Day } from './contracts'
import { roles, money, type Game, type Round, marks } from './game'
import { chapters } from './market'
import { overview } from './finance'

export const statementText = (line: string, study: boolean) =>
  line.replace(/公司([1-7])/g, (_, n) => company(symbols[Number(n) - 1], study))
export const support = [
  [
    '我會先扣掉最近到期的帳單，再估算能放在市場多久。若三檔公司都靠同一條供應鏈，持股看起來分散，收入卻可能一起受影響。',
    '下一筆支出何時到期？扣掉它之後，能投入多少？不同公司會不會受同一條供應鏈影響？',
  ],
  [
    '我會找出消息最早的出處，區分已發生的事和發言者的猜測。兩篇報導若引用同一份公告，只能算一份證據。',
    '消息源頭是誰？哪些是已發生的事？若兩篇報導引用同一份公告，你有幾份獨立證據？',
  ],
  [
    '我會用相同期間的漲跌幅比較個股和大盤，再查公司有沒有新的營運資料。',
    '個股和大盤在同一段時間怎麼走？有沒有新的公司資料可以解釋差異？',
  ],
  ['我會對照存款到期日與付款日，並算提前解約的代價。', '存款先到期還是先繳費？提早解約的代價是多少？'],
  ['我會檢查 ETF 和個股是否重複持有。', 'ETF 與個股的風險有重疊嗎？'],
]
export const lessons = [
  [
    '資金有期限',
    '列出哪一筆錢最早會用到。現金 5,000 元，兩週內要繳 3,000 元，若全部投入市場，屆時可能被迫賣出。把 2,000 元投入後，若跌 10%，持股市值少 200 元。想想這會改變哪個計畫。',
  ],
  [
    '證據也有來源',
    '轉述、評論與原始公告是三種線索。回到第一份公告，核對日期與範圍。短暫缺貨能否推論全年營收？先列出還沒有答案的部分。',
  ],
  [
    '看懂兩條曲線',
    '本頁以第一天為 0%。個股上漲 5%，同期間市場上漲 4%，差距是 1 個百分點。兩條線同方向不能單獨證明公司出了好消息。',
  ],
  [
    '比較資金成本',
    '本金乘年利率再乘實際年數，才是單利利息。貸款也有利息，而且不論投資盈虧都要償還。遊戲中定存若提前解約將失去利息，公債提前賣出則依當時利率估價。',
  ],
  [
    '檢查持股重疊',
    'ETF 是一籃子資產，可能包含你已持有的公司。若某股占基金 10%，手中有該股 1,000 元和 ETF 2,000 元，合計約有 1,200 元受這家公司影響。',
  ],
  [
    '改變主意的條件',
    '下單前留下一個可核對的條件，例如「若下一份公告只有試產，重新估算投入金額」。回顧時先讀當時的資料，再看結果，避免用後來才知道的事情評斷自己。',
  ],
]
export function Guide({ g, onStart }: { g: Game; onStart: () => void }) {
  const role = roles[g.roleIndex],
    bill = g.ledger.bills[0]
  return (
    <article className="paper guide">
      <div className="guide-art" />
      <div className="pad">
        <small>
          潮港市　/　{g.ledger.date}　·　{role.name}
        </small>
        <h2>今天，從這張書桌開始。</h2>
        <p>
          你手上有 <b>{money(role.cash, 0)}</b>。
          {bill ? '下一筆是 ' + bill.date + ' 的' + bill.title + ' ' + money(bill.amount, 0) + '。' : ''}
          試著按時完成生活計畫，並照顧剩下的錢。
        </p>
        <div className="steps">
          {[
            '讀今天的快訊，到「情報」看事件日曆和手機消息，查核原始出處。',
            '到「市場」比較個股與大盤，或到「銀行」規劃存款。',
            '儲存買賣、放空或回補委託，也可以觀望。睡前確認時按當日畫面報價成交，再推進時間。',
          ].map((s, i) => (
            <p key={s}>
              <b>0{i + 1}</b>
              {s}
            </p>
          ))}
        </div>
        <p className="muted">
          {g.mode === 'free'
            ? '自由日曆逐日推進，可選速度或快轉。'
            : '六章共 ' +
              studyDaysOf(g.record.activity) +
              ' 個決策日。睡覺後跳到下一幕，期間的資產與帳單照常結算。'}{' '}
          {g.custom ? '價格來自本機匯入。' : '市場採教學模擬報價。'} 皆以美元計價，無真實交易。
        </p>
        {g.mode === 'study' &&
          (g.record.activity.design === 'required' || g.record.activity.design === 'threeArm') &&
          g.record.activity.group === 'A' && (
            <aside className="pilot-brief">
              首次遇到當日指定主題，請在睡前完成小學堂的檢核並閱讀解說。已完成的主題免重修。
            </aside>
          )}
        {g.mode === 'study' && studyDaysOf(g.record.activity) === 10 && (
          <aside className="pilot-brief">
            第 3、7 日睡前請寫下決策理由。第 10 日之後，還有兩次獨立任務、後測和反思。
          </aside>
        )}
        <button className="primary wide" onClick={onStart}>
          坐到書桌前 <ArrowRight />
        </button>
      </div>
    </article>
  )
}
type Question = { q: string; a: string[]; correct: number; why: string }
export const pre: Question[] = [
  {
    q: '兩篇報導都引述同一份新聞稿。手上有幾份獨立來源？',
    a: ['兩份', '一份', '要看股價有沒有上漲'],
    correct: 1,
    why: '追溯到同一份原稿，證據並未增加。',
  },
  {
    q: '某公司股價上漲 3%，大盤也上漲 3%。目前可以判斷什麼？',
    a: ['大盤變動也可能有影響', '新訂單已經證實', '一定是公司的利多'],
    correct: 0,
    why: '同步漲跌仍需其他證據才可判斷原因。',
  },
  {
    q: '三週後要付 2,500 元，手中 4,000 元。若不能動用繳費款，最多能承擔多少投入本金？',
    a: ['4,000 元', '2,500 元', '1,500 元'],
    correct: 2,
    why: '先扣掉有期限的支出。',
  },
  {
    q: '買了三家同一產業的公司，還可能面臨什麼風險？',
    a: ['完全沒有風險', '共同的原料成本上升', '股價必然完全一致'],
    correct: 1,
    why: '不同公司仍可能共同暴露於同一產業風險。',
  },
  {
    q: '存入 1,000 元，年單利 4%，半年約有多少利息？',
    a: ['20 元', '40 元', '400 元'],
    correct: 0,
    why: '半年只計半年的利息。',
  },
]
export const post: Question[] = [
  {
    q: '朋友發來三張截圖，都轉貼同一場訪談。怎麼判讀？',
    a: ['有三位不同證人', '看按讚數就夠了', '同源轉載，需另查證'],
    correct: 2,
    why: '先確認消息有幾個獨立來源。',
  },
  {
    q: '某股和大盤都跌了 4%，群組說產品被退貨。現在能判斷什麼？',
    a: ['一定已退貨', '市場可能有影響，退貨說法待核實', '公司一定沒有問題'],
    correct: 1,
    why: '要用公司相關的獨立證據核對傳言。',
  },
  {
    q: '下月房租要 1,800 元，另留 500 元急用。手上 5,000 元，最多可投入多少？',
    a: ['2,700 元', '3,200 元', '5,000 元'],
    correct: 0,
    why: '兩項限制都需要納入。',
  },
  {
    q: '已買一檔 ETF，又買進其最大成分股。哪個判斷合理？',
    a: ['一定更分散', '沒有任何共同風險', '資金可能更集中在同一家企業'],
    correct: 2,
    why: '要看基金實際組成。',
  },
  {
    q: '借入 2,000 元，年單利 6%，三個月約須付多少利息？',
    a: ['120 元', '30 元', '12 元'],
    correct: 1,
    why: '2,000 × 6% × 3/12 = 30。',
  },
]
const transfer = [
  '群組說海風食品失去最大客戶。兩家媒體都引用同一張未具名截圖。公司只說正在協商，股價下跌 5%，同日大盤下跌 4%。你會如何處理手上的錢？',
  '隔天，公司公告已續約一年，但採購量減少 20%。股價反彈 3%，大盤上漲 1%。昨天的委託尚未送出，現在可以維持或修改計畫。',
]
export function Assessment({
  kind,
  skipPractice,
  onFinish,
}: {
  kind: 'pre' | 'post' | 'transfer'
  skipPractice?: () => void
  onFinish: (a: Answer[]) => void
}) {
  const [answers, set] = useState<Answer[]>([]),
    [choice, choose] = useState(''),
    [reason, write] = useState(''),
    [confidence, rate] = useState(3)
  const independent = kind === 'transfer'
  const questions = kind === 'pre' ? pre : post,
    i = answers.length,
    length = independent ? 2 : questions.length
  const question = independent ? transfer[i] : questions[i].q
  const options = independent ? ['保留全部現金', '投入 $500', '投入 $2,000', '投入 $4,000'] : questions[i].a
  function next() {
    const list = [
      ...answers,
      {
        id: kind + (i + 1),
        question,
        answer: choice,
        reason,
        confidence,
        score: independent ? undefined : Number(questions[i].correct === options.indexOf(choice)),
      },
    ]
    if (list.length === length) onFinish(list)
    else {
      set(list)
      choose('')
      write('')
      rate(3)
    }
  }
  return (
    <article className="paper pad narrow">
      {skipPractice && !i && (
        <aside>
          <b className="mint">10 日試玩完成</b>
          <p>接下來可以試做兩題獨立任務，或直接回看十天的決定。</p>
          <button onClick={skipPractice}>
            直接查看試玩結果 <ArrowRight />
          </button>
        </aside>
      )}
      <small>
        {independent ? '獨立任務　/　海風食品' : kind === 'pre' ? '出發之前　/　前測' : '航程結束　/　後測'}
        　　 {i + 1} / {length}
      </small>
      <progress max={length} value={i + 1} />
      {independent && (
        <aside>
          全新帳戶有 $5,000 現金，兩週後必須繳 $3,000 課程費，沒有其他收入。
          {i === 1 && <p>你昨天選擇「{answers[0].answer}」。</p>}
        </aside>
      )}
      <h3>{question}</h3>
      <div className="choices">
        {options.map((o, j) => (
          <button
            aria-pressed={choice === o}
            className={'choice ' + (choice === o ? 'picked' : '')}
            key={o}
            onClick={() => choose(o)}
          >
            <i>{'ABCD'[j]}</i>
            {o}
          </button>
        ))}
      </div>
      {independent && (
        <label>
          {i ? '說明維持或修正判斷的理由。' : '哪項資料和資金限制影響你的選擇？'}
          <textarea
            maxLength={500}
            value={reason}
            onChange={(e) => write(e.target.value)}
            placeholder="請勿填寫個人資料"
          />
        </label>
      )}
      <Confidence value={confidence} change={rate} />
      <button disabled={!choice || (independent && !reason.trim())} className="primary wide" onClick={next}>
        {i + 1 === length ? '確認提交' : '下一題'}
        <ArrowRight />
      </button>
    </article>
  )
}
export function Confidence({ value, change }: { value: number; change: (n: number) => void }) {
  return (
    <div className="confidence">
      判斷信心　
      {[1, 2, 3, 4, 5].map((v) => (
        <button
          key={v}
          aria-pressed={v === value}
          className={v === value ? 'picked' : ''}
          onClick={() => change(v)}
        >
          {v}
        </button>
      ))}{' '}
      <span>{['很低', '偏低', '一般', '偏高', '很高'][value - 1]}</span>
    </div>
  )
}
export function Reflection({
  onFinish,
  mandatory,
  finalRound,
}: {
  onFinish: (s: string) => void
  mandatory: boolean
  finalRound?: Round
}) {
  const [v, set] = useState('')
  return (
    <article className="paper pad narrow">
      <small>潮港手記　 /　最後一頁</small>
      {finalRound && (
        <aside>
          <strong className="mint">{finalRound.date}　已完成最終結算</strong>
          <div>
            {finalRound.destination && '已快轉 ' + finalRound.count + ' 個交易日。'}期末淨資產{' '}
            {money(finalRound.end)}
          </div>
          {finalRound.lines.length > 0 && (
            <details>
              <summary>查看本次成交與收支</summary>
              {finalRound.lines.map((line, i) => (
                <span className="statement" key={i}>
                  {statementText(line, mandatory)}
                </span>
              ))}
            </details>
          )}
        </aside>
      )}
      <h2>哪個決定值得再想一次？</h2>
      <label>
        當時你看了哪些消息？哪一件事讓你改變或維持原本的判斷？
        <textarea
          value={v}
          maxLength={800}
          rows={5}
          placeholder="留下你的想法，不要填寫個人資料。"
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <button disabled={mandatory && !v.trim()} className="primary wide" onClick={() => onFinish(v)}>
        完成航程 <Flag />
      </button>
    </article>
  )
}
export function Debrief({ g, days, home }: { g: Game; days: Day[]; home: () => void }) {
  const [j, select] = useState(g.receipts.length - 1)
  const receipt = g.receipts[j],
    decision = g.record.decisions[j]
  const [reveal, see] = useState(false)
  const [fraction, size] = useState(100)
  const d = days[receipt.index],
    l = g.ledger,
    m = overview(l, days.at(-1)!.nextClose)
  const score = (answers: Answer[]) => answers.reduce((sum, a) => sum + (a.score || 0), 0)
  const trial = (decision.cash * fraction) / 100,
    alt =
      trial * (days[receipt.index + receipt.count - 1].nextClose[d.news.focus] / d.close[d.news.focus] - 1)
  return (
    <div className="shell debrief">
      <section className="paper pad">
        <small>
          {g.mode === 'free' ? '航程回顧' : days.length + ' 日回顧'}　/　{roles[g.roleIndex].name}　·　
          {l.date}
        </small>
        <h1>收盤之後</h1>
        <div className="statistics">
          <div>
            期末淨值<b>{money(m.worth)}</b>
          </div>
          <div>
            累計到期支出<b>{money(m.expenses)}</b>
          </div>
          <div>
            準時付清
            <b>
              {l.bills.filter((b) => !b.late && b.paid >= b.amount).length} / {l.bills.length}
            </b>
          </div>
          {g.mode === 'study' && (
            <div>
              知識前測 → 後測
              <b>
                {score(g.record.pre)} → {score(g.record.post)} / 5
              </b>
            </div>
          )}
        </div>
        <p>
          淨值已扣除負債及到期欠款。
          {g.mode === 'study'
            ? '交易損益與學習表現分開記錄，獨立任務須另行評閱。'
            : g.record.activity.general
              ? '本局依同意設定同步至通用組，代號 ' + g.record.id + '。手記與反思留在本機。'
              : '這次遊玩只保留個人進度，不列入研究資料。'}
        </p>
        <div className="badges">
          {marks(g).map((b) => (
            <span title={b.desc} className={b.ok ? 'achieved' : ''} key={b.name}>
              {b.ok ? '★' : '☆'} {b.name}
            </span>
          ))}
        </div>
        {g.record.reflection && <aside>{g.record.reflection}</aside>}
        <button onClick={home} className="primary">
          回到主畫面
        </button>
      </section>
      <section className="paper pad">
        <small>DECISION REPLAY</small>
        <h2>重返那一天</h2>
        <select
          aria-label="回顧日期"
          value={j}
          onChange={(e) => {
            select(+e.target.value)
            see(false)
          }}
        >
          {g.receipts.map((r, k) => (
            <option value={k} key={r.index}>
              {g.record.decisions[k].date}　{days[r.index].news.title}
            </option>
          ))}
        </select>
        <h3>{d.news.title}</h3>
        <p>{d.news.body}</p>
        <aside>
          {decision.action}　·　當時現金 {money(decision.cash)}
          <br />
          {decision.reason || '當時沒有留下筆記。'}
        </aside>
        {receipt.lines.length > 0 && (
          <details>
            <summary>結算明細（{receipt.lines.length} 筆）</summary>
            {receipt.lines.map((line, i) => (
              <span className="statement" key={i}>
                {statementText(line, g.mode === 'study')}
              </span>
            ))}
          </details>
        )}
        {!reveal ? (
          <button className="primary" onClick={() => see(true)}>
            揭曉之後的變化
          </button>
        ) : (
          <>
            <p>
              到 {receipt.date} 淨值變動 {money(receipt.end - receipt.start)}，包含期間的生活支出和利息。
            </p>
            <label>
              假設只用當時現金的 {fraction}% 買入當日焦點標的
              <input type="range" value={fraction} onChange={(e) => size(+e.target.value)} />
            </label>
            <p>
              以 {d.date} 當日報價投入 {money(trial)}，至 {receipt.date} 單筆損益為{' '}
              <strong>{money(alt)}</strong>。此試算只隔離該筆交易，未扣生活費，不改變原始答案。
            </p>
          </>
        )}
        {g.record.post.length > 0 && (
          <details>
            <summary>查看測驗解析</summary>
            {[pre, post].map((qs, t) =>
              qs.map((q, k) => (
                <p key={q.q}>
                  {q.q}
                  <br />
                  你選擇了「{(t ? g.record.post : g.record.pre)[k]?.answer}」。{q.why}
                </p>
              )),
            )}
          </details>
        )}
      </section>
    </div>
  )
}
export function LessonBook({ day, game }: { day: Day; game: Game }) {
  return (
    <section className="paper pad">
      <small>INVESTOR’S NOTES</small>
      <h2>
        <BookOpen /> 港邊講堂
      </h2>
      {lessons.map(([h, info], i) => (
        <details key={h} open={i === day.chapter}>
          <summary>
            0{i + 1}　{h}
          </summary>
          <p>{info}</p>
        </details>
      ))}
      <h3>
        <Lightbulb /> 我的探索
      </h3>
      <div className="quests">
        {marks(game).map((a) => (
          <p key={a.name}>
            <Check opacity={a.ok ? 1 : 0.25} />
            {a.name}　<span>{a.desc}</span>
          </p>
        ))}
      </div>
      <h3>章節日曆</h3>
      {chapters.map((c, i) => (
        <p key={c.title} className={i === day.chapter ? 'mint' : ''}>
          {i === day.chapter ? '▶ ' : '　'}
          {c.period}　{c.title}
        </p>
      ))}
      <a href="https://www.mdpi.com/1911-8074/16/4/223" target="_blank" rel="noreferrer">
        評量架構參考文獻 <SquareArrowOutUpRight size={15} />
      </a>
    </section>
  )
}
