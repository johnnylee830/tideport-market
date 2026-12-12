import { useEffect, useState, type ReactNode } from 'react'
import {
  House,
  Newspaper,
  Landmark,
  ChartCandlestick,
  Wallet,
  BookOpen,
  Sun,
  Moon,
  Clock3,
  ChevronRight,
  Archive,
  Pin,
  MessageSquare,
  FileSearch,
  FastForward,
  ArrowRight,
  BookmarkCheck,
  Pause,
  Menu,
  Play,
  Check,
} from 'lucide-react'
import {
  type Game,
  move,
  skipTarget,
  append,
  isCheckpoint,
  num,
  roles,
  money,
  dateShort,
  rel,
} from './game'
import { type Day, type Log, type Sym, symbols } from './contracts'
import { company, ticker, Color, moveToday, Trading, Portfolio } from './Trading'
import { chapters } from './market'
import { Confidence, LessonBook, support } from './education'
import { overview, forecast, FinancePanel, type Ledger } from './finance'
import { Avatar, Overlay } from './App'
import { chime } from './audio'

type Props = {
  game: Game
  days: Day[]
  update: (fn: (p: Game) => Game) => void
  patch: (p: Partial<Game>) => void
  home: () => void
  volume: ReactNode
  sync: string
}
type Dialog =
  | 'sleep'
  | 'skip'
  | 'report'
  | 'help'
  | 'timer'
  | 'saved'
  | 'archive'
  | 'message'
  | 'source'
  | 'pause'
  | null
const tabs = [
  ['書桌', House],
  ['市場', ChartCandlestick],
  ['銀行', Landmark],
  ['資產', Wallet],
  ['剪報', Newspaper],
  ['講堂', BookOpen],
] as const
export function PlayGame({ game: g, days, update, patch, home, volume, sync }: Props) {
  const d = days[g.i],
    { ledger: l, mode } = g,
    study = mode === 'study',
    free = mode === 'free',
    ch = chapters[d.chapter],
    r = roles[g.roleIndex],
    o = overview(l, d.close),
    plan = forecast(l, d.close)
  const [sym, choose] = useState<Sym>(d.news.focus),
    [tab, active] = useState(0),
    [dialog, set] = useState<Dialog>(null),
    [issue, read] = useState(g.i)
  const [until, to] = useState(''),
    [pauseOnEvents, setPauseOnEvents] = useState(false),
    [filter, only] = useState(false),
    [wait, setWait] = useState(false),
    [auto, continuous] = useState(false)
  const log: Log = (code, action, detail = '') => update((p) => append(p, days[p.i], code, action, detail))
  const receipt = g.receipts.at(-1)
  const finalDate = days.at(-1)!.nextDate
  const nextDay = new Date(Date.parse(d.date) + 86400000).toISOString().slice(0, 10)
  const targetIndex = dialog === 'skip' ? skipTarget(days, g.i, until) : -1
  const arrival = targetIndex > g.i ? days[targetIndex - 1].nextDate : ''
  const resumeDate = receipt?.destination && receipt.destination > d.date ? receipt.destination : ''
  function openCalendar() {
    if (skipTarget(days, g.i, until) < 0)
      to(resumeDate || days[Math.min(days.length - 1, g.i + 19)].nextDate)
    set('skip')
  }
  const actions = g.record.events.filter((e) => e.day === g.i && e.code !== 'system').length
  const night =
    dialog === 'sleep' || dialog === 'timer' || (g.speed ? g.seconds / g.speed >= 0.72 : actions >= 3)
  const progress = g.speed ? Math.min(g.seconds / g.speed, 1) : 0
  const time =
    dialog === 'sleep'
      ? '23:00'
      : free && g.speed
        ? num(Math.floor(8 + progress * 15)) + ':' + num(Math.floor(progress * 900) % 60)
        : night
          ? '21:30'
          : actions
            ? '17:30'
            : '16:00'
  const focus = d.news.focus,
    selected = days[issue] ?? d,
    news = selected.news
  const hint = support[d.chapter]?.[g.record.activity.group === 'A' ? 0 : 1]
  function nav(i: number) {
    set(null)
    active(i)
    window.scrollTo(0, 0)
    if (i === 4) log('O', '開啟剪報')
    if (i === 5) log('O', '開啟講堂')
  }
  function stock(s: Sym) {
    if (s !== sym || tab !== 1) log('M', '查看行情', ticker(s, study))
    choose(s)
    nav(1)
  }
  function article(i: number, kind: Dialog = 'archive') {
    read(i)
    set(kind)
    if (kind === 'source') {
      log('S', '查閱來源', days[i].date)
      patch({ checked: [...new Set([...g.checked, i])] })
    } else {
      log('N', kind === 'message' ? '閱讀對話' : '閱讀新聞', days[i].date)
      patch({ seen: [...new Set([...g.seen, i])] })
    }
  }
  function advance(
    how: 'sleep' | 'skip' | 'timer' | 'wait',
    target = g.i + 1,
    quiet = false,
    pause = pauseOnEvents,
  ) {
    const future = move(g, days, target, how, pause)
    if (future === g) return
    const last = future.receipts.at(-1)!
    patch(future)
    if (how !== 'skip') {
      choose(days[future.i].news.focus)
      active(0)
    }
    setWait(false)
    read(future.i)
    set(
      future.phase === 'play' && (!quiet || last.summary || last.lines.length || days[future.i].news.url)
        ? 'report'
        : null,
    )
    if (!quiet) chime(true)
    window.scrollTo(0, 0)
  }
  useEffect(() => {
    if (!free || !g.speed || dialog) return
    if (g.seconds >= g.speed) {
      if (auto && !l.orders.length && !g.note && tab === 0) advance('timer', g.i + 1, true)
      else set('timer')
      return
    }
    const t = window.setTimeout(() => {
      if (!document.hidden) update((p) => ({ ...p, seconds: p.seconds + 1 }))
      else patch({ speed: 0, seconds: 0 })
    }, 1000)
    return () => window.clearTimeout(t)
  }, [free, g.seconds, g.speed, dialog, auto, g.i])
  const updateLedger = (ledger: Ledger) => patch({ ledger })
  const pickSpeed = (speed: number) => {
    if (!speed) continuous(false)
    patch({ speed, seconds: 0 })
    log('system', 'clock', String(speed))
  }
  const counter = free ? '自由日曆' : num(g.i + 1) + ' / ' + days.length
  const nextBill = plan.next
  const tickers = (
    <div className="ticker">
      {symbols.map((s) => (
        <button key={s} onClick={() => stock(s)}>
          <b>{ticker(s, study)}</b> <Color n={moveToday(d, s)} />
        </button>
      ))}
    </div>
  )
  const must = isCheckpoint(g) && study
  const done = () => {
    if (dialog === 'timer' || (g.seconds >= g.speed && g.speed > 0)) {
      pickSpeed(0)
    }
    setWait(false)
    set(null)
  }
  return (
    <div className="game">
      <header className="hud">
        <div className="hud-in">
          <button className="brand" onClick={() => set('pause')} title="遊戲選單">
            <Menu /> <span>潮港交易室</span>
          </button>
          <div className="dateblock">
            <b>{dateShort(d.date)}</b>
            <span>
              {night ? <Moon /> : <Sun />} {time}
            </span>
          </div>
          <div className="hud-money">
            <span>
              淨資產<b>{money(o.worth, 0)}</b>
            </span>
            <span>
              可用現金<b>{money(o.available, 0)}</b>
            </span>
          </div>
          <div className="actions">
            {volume}
            {free && (
              <button className="square" aria-label="時間設定與快轉" onClick={openCalendar}>
                <FastForward />
              </button>
            )}
            <button
              className="primary sunset"
              onClick={() => {
                setWait(false)
                set('sleep')
              }}
            >
              <Moon size={18} /> 睡覺{l.orders.length > 0 ? '・' + l.orders.length : ''}
            </button>
          </div>
        </div>
      </header>
      {free && (
        <div className="timebar">
          <span>
            <Clock3 size={15} /> {g.speed ? '本日剩 ' + (g.speed - g.seconds) + ' 秒' : '回合制'}
          </span>
          {[0, 60, 180, 300].map((t) => (
            <button key={t} className={t === g.speed ? 'mint' : ''} onClick={() => pickSpeed(t)}>
              {t ? t / 60 + ' 分鐘' : <Pause size={15} />}
            </button>
          ))}
          <button onClick={openCalendar}>
            快轉設定 <FastForward size={14} />
          </button>
        </div>
      )}
      <div className="shell play">
        <div className="navrow">
          <nav>
            {tabs.map(([t, Icon], i) =>
              study && i === 5 ? null : (
                <button className={tab === i ? 'here' : ''} onClick={() => nav(i)} key={t}>
                  <Icon />
                  {t}
                </button>
              ),
            )}
          </nav>
          <span className="muted">
            {study
              ? sync || '準備同步'
              : g.custom
                ? '自備日線・本次分頁'
                : g.seed
                  ? '假設情境・隨機行情'
                  : '歷史事件・教學模擬行情'}
          </span>
        </div>
        {tab === 0 && (
          <>
            <div className="deskgrid">
              <div className="deskcol">
                <section className={'scene ' + (night ? 'night' : progress > 0.52 ? 'sunset-bg' : '')}>
                  <div className="chap">
                    <span>CH.{num(d.chapter + 1)}</span>
                    <b>{ch.title}</b>
                    <span>{counter}</span>
                  </div>
                  <button className="hot computer" onClick={() => stock(focus)}>
                    <ChartCandlestick /> 行情終端
                  </button>
                  <button className="hot phone" onClick={() => article(g.i, 'message')}>
                    <MessageSquare /> 朋友訊息
                  </button>
                  <button className="hot cat" onClick={() => set('help')}>
                    喵？
                  </button>
                </section>
                {tickers}
                <section className="paper pad brief">
                  <div className="row">
                    <small>今日焦點　 /　{company(focus, study)}</small>
                    <span>
                      {money(d.close[focus])}　<Color n={moveToday(d, focus)} />
                    </span>
                  </div>
                  <h2>{d.news.title}</h2>
                  <p>{d.news.body}</p>
                  <div className="links">
                    <button onClick={() => article(g.i)}>
                      <Newspaper /> 閱讀快訊
                    </button>
                    <button onClick={() => article(g.i, 'source')}>
                      <FileSearch /> {g.checked.includes(g.i) ? '再看來源' : '查閱來源'}
                    </button>
                    <button className="primary" onClick={() => stock(focus)}>
                      查看走勢 <ArrowRight />
                    </button>
                  </div>
                </section>
              </div>
              <aside className="sidebar">
                <section className="paper pad account">
                  <div className="profile">
                    <Avatar i={g.roleIndex} />
                    <div>
                      <small>我的生活計畫</small>
                      <h3>{r.name}</h3>
                    </div>
                    <button className="plain" aria-label="查看資產" onClick={() => nav(3)}>
                      <ChevronRight />
                    </button>
                  </div>
                  {nextBill ? (
                    <>
                      <div className="row">
                        <b>{nextBill.title}</b>
                        <b className="gold">{money(nextBill.amount, 0)}</b>
                      </div>
                      <progress
                        value={Math.max(0, Math.min(plan.cash, nextBill.amount))}
                        max={nextBill.amount}
                      />
                      <div className="row muted">
                        <span>{nextBill.date} 到期</span>
                        <span>{plan.cash >= nextBill.amount ? '預估足額' : '預估不足'}</span>
                      </div>
                    </>
                  ) : (
                    <p>沒有下一筆預定支出。</p>
                  )}
                  {o.arrears > 0 && <p className="negative">尚欠 {money(o.arrears)}，可至銀行補繳。</p>}
                  <button className="barlink" onClick={() => nav(2)}>
                    <span>
                      <Landmark /> 銀行與預算
                    </span>
                    <ChevronRight />
                  </button>
                </section>
                <section className="paper pad mailbox">
                  <div className="row">
                    <small>港邊來信</small>
                    <span className="tag">角色觀點</span>
                  </div>
                  <button className="chat" onClick={() => article(g.i, 'message')}>
                    <Avatar i={(g.roleIndex + 1) % 4} />
                    <span>{d.news.chat}</span>
                  </button>
                </section>
                <section className="paper pad">
                  <div className="row">
                    <small>
                      {study ? '研究手記' : '今日手記'}
                      {must ? ' · 今日必填' : ''}
                    </small>
                    {g.note && <BookmarkCheck size={17} />}
                  </div>
                  {hint && !free && <p className="coach">{hint}</p>}
                  <textarea
                    aria-label="今日手記"
                    rows={2}
                    maxLength={500}
                    value={g.note}
                    placeholder="今天想怎麼做？寫下你的依據…"
                    onChange={(e) => patch({ note: e.target.value })}
                  />
                  <div className="row muted">
                    <span>{l.orders.length} 筆待成交</span>
                    <button className="plain gold" onClick={() => set('sleep')}>
                      睡前確認 <ChevronRight />
                    </button>
                  </div>
                </section>
                {receipt && (
                  <button onClick={() => set('report')} className="barlink paper pad">
                    查看上次結算 <ChevronRight />
                  </button>
                )}
              </aside>
            </div>
          </>
        )}
        {tab === 1 && (
          <Trading
            game={g}
            day={d}
            log={log}
            sym={sym}
            select={stock}
            update={updateLedger}
            patch={patch}
          />
        )}
        {tab === 2 && <FinancePanel ledger={l} day={d} role={r} onChange={updateLedger} log={log} />}
        {tab === 3 && <Portfolio game={g} day={d} select={stock} />}
        {tab === 4 && (
          <section className="paper pad">
            <div className="row">
              <h2>
                <Archive /> 潮港剪報
              </h2>
              <button
                aria-pressed={filter}
                className={filter ? 'picked' : ''}
                onClick={() => only(!filter)}
              >
                <Pin /> 只看收藏
              </button>
            </div>
            {filter && !g.pinned.length && <p>開啟一則快訊，按「收藏」就能留在這裡。</p>}
            {days
              .slice(0, g.i + 1)
              .map((a, i) => ({ a, i }))
              .reverse()
              .filter(({ i }) => !filter || g.pinned.includes(i))
              .map(({ a, i }) => (
                <button key={i} className="barlink" onClick={() => article(i)}>
                  <span>
                    <sub>
                      {a.date}　{company(a.news.focus, study)} {g.checked.includes(i) ? '・已查來源' : ''}
                    </sub>
                    {a.news.title}
                  </span>
                  {g.pinned.includes(i) ? <Pin /> : <ChevronRight />}
                </button>
              ))}
          </section>
        )}
        {tab === 5 && !study && <LessonBook day={d} game={g} />}
        <div className="playfoot">
          <span>
            {g.custom ? '已匯入自備價格' : g.seed ? '假設情境' : '教學模擬行情'}　·　USD　 /　{counter}
          </span>
          <button onClick={() => set('pause')} className="plain">
            存檔與選單 <Menu size={15} />
          </button>
        </div>
      </div>
      {dialog && (
        <Overlay key={dialog + '-' + g.i} close={done}>
          {dialog === 'pause' && (
            <>
              <small>PAUSE　 /　已暫停</small>
              <h2>遊戲選單</h2>
              <p>
                {g.custom
                  ? '自備行情不會儲存，離開後需重新匯入。'
                  : '進度自動保存在這個瀏覽器。請使用私人裝置。'}{' '}
                {study && sync}
              </p>
              <p>{ch.description}</p>
              <button className="primary wide" onClick={done}>
                繼續遊戲 <PlayIcon />
              </button>
              <button className="wide" onClick={() => set('help')}>
                操作說明
              </button>
              <button
                className="wide"
                onClick={() => {
                  if (!g.custom || window.confirm('自備行情模式離開後不保留進度，確定離開？')) home()
                }}
              >
                {g.custom ? '結束本局' : '儲存並回主畫面'}
              </button>
            </>
          )}
          {dialog === 'help' && (
            <>
              <small>桌邊小助手　/　阿橘</small>
              <h2>今天想做什麼？</h2>
              <p>
                在書桌讀消息，按「市場」選個股或
                ETF。買進填美元金額，賣出填股數。儲存委託後，按「睡覺」才會在下一個交易日開盤模擬成交。
              </p>
              <p>銀行可做定存、買公債、借款及安排預算。生活支出會自動扣，未付金額會列為欠款。</p>
              <p>
                {free
                  ? '開啟時間設定可選每回合長度，也能快轉至公告。'
                  : '每個決策日之間完整結算。跨越數月前，留意在此期間的所有到期支出。'}
              </p>
              <p>遊戲採收盤後決策。時鐘是遊戲內作息，沒有盤中價格。美元模擬零股，不計稅費和股息。</p>
              <button className="wide primary" onClick={done}>
                回到遊戲
              </button>
            </>
          )}
          {dialog === 'archive' && (
            <>
              <small>{selected.date}　/　市場剪報</small>
              <h2>{news.title}</h2>
              <p>{news.body}</p>
              <aside>{news.source}</aside>
              <div className="links">
                <button
                  onClick={() => {
                    const exists = g.pinned.includes(issue)
                    patch({ pinned: exists ? g.pinned.filter((i) => i !== issue) : [...g.pinned, issue] })
                    log('O', exists ? '取消收藏' : '收藏', selected.date)
                  }}
                >
                  <Pin />
                  {g.pinned.includes(issue) ? '取消收藏' : '收藏'}
                </button>
                <button onClick={() => article(issue, 'source')}>查閱來源</button>
                <button className="primary" onClick={() => stock(news.focus)}>
                  看目前行情
                </button>
              </div>
            </>
          )}
          {dialog === 'source' && (
            <>
              <small>{selected.date}　/　查核資料</small>
              <h2>{news.source}</h2>
              <p>{news.sourceText}</p>
              {!study && news.url && (
                <a target="_blank" rel="noreferrer" href={news.url}>
                  開啟原始出處 ↗
                </a>
              )}
              <button className="wide primary" onClick={done}>
                回到桌面
              </button>
            </>
          )}
          {dialog === 'message' && (
            <>
              <small>朋友訊息　/　虛構對話</small>
              <div className="profile">
                <Avatar i={(g.roleIndex + 1) % 4} />
                <h2>{['小夏', '阿凱', '彤姐', '哲叔'][(g.roleIndex + 1) % 4]}</h2>
              </div>
              <aside>{news.chat}</aside>
              <button className="wide" onClick={() => article(issue, 'source')}>
                對照原始消息
              </button>
              <button className="wide primary" onClick={done}>
                收起手機
              </button>
            </>
          )}
          {dialog === 'report' && receipt && (
            <>
              <div className="calendar-content">
                <div className="morning" aria-hidden="true"></div>
                <small>
                  {days[receipt.index].date}　→　{receipt.date}
                </small>
                <h2>{receipt.summary || (receipt.destination ? '已抵達指定日期' : '新的早晨')}</h2>
                {receipt.destination && (
                  <p className="mint">
                    已快轉 {receipt.count} 個交易日{resumeDate && '，原訂抵達 ' + resumeDate}
                  </p>
                )}
                {receipt.triggered && (
                  <aside>
                    {receipt.triggered} 單日　{money(days[g.i - 1].close[receipt.triggered])} →{' '}
                    {money(d.close[receipt.triggered])}
                    {'　'}
                    <Color n={rel(d.close[receipt.triggered], days[g.i - 1].close[receipt.triggered])} />
                  </aside>
                )}
                {days[receipt.index].chapter !== d.chapter && (
                  <aside>
                    CH.{d.chapter + 1}　{ch.title} <p>{ch.description}</p>
                  </aside>
                )}
                <div className="row">
                  <span>期間淨值變化</span>
                  <strong>
                    <Color n={receipt.end - receipt.start} value={money(receipt.end - receipt.start)} />
                  </strong>
                </div>
                <div className="overnight">
                  {[
                    ...new Set([
                      ...(receipt.triggered ? [receipt.triggered] : []),
                      days[receipt.index].news.focus,
                      ...l.trades
                        .filter((t) => t.date === days[receipt.index].settleDate)
                        .map((t) => t.order.sym),
                      'SPY' as Sym,
                    ]),
                  ].map((s) => (
                    <div key={s} className="row">
                      <span>{company(s, study)}</span>
                      <span>
                        {money(days[receipt.index].close[s])} → {money(d.close[s])}
                      </span>
                      <Color n={rel(d.close[s], days[receipt.index].close[s])} />
                    </div>
                  ))}
                </div>
                {g.record.decisions.at(-1)?.reason && (
                  <p className="muted">上次的你寫下「{g.record.decisions.at(-1)?.reason}」</p>
                )}
                <p>
                  {receipt.lines.length
                    ? receipt.lines.map((s, i) => (
                        <span key={i} className="statement">
                          {s}
                        </span>
                      ))
                    : '期間沒有成交或到期收支，原有持股照常計價。'}
                </p>
                <p className="muted">
                  區間漲跌按兩次收盤價比較。新買入部位從實際開盤成交時計算，淨值另含生活收支。
                </p>
                <aside>今日快訊　·　{d.news.title}</aside>
              </div>
              <div className="calendar-actions">
                {free && resumeDate && !l.orders.length && (
                  <button
                    className="wide"
                    onClick={() => advance('skip', skipTarget(days, g.i, resumeDate), false, false)}
                  >
                    直接抵達 {resumeDate} <FastForward />
                  </button>
                )}
                <button className="primary wide" onClick={done}>
                  開始今天 <ArrowRight />
                </button>
              </div>
            </>
          )}
          {dialog === 'timer' && (
            <>
              <small>23:00</small>
              <h2>夜深了</h2>
              <p>還有時間檢查安排。尚未儲存的草稿不會自動成交。</p>
              <button
                className="wide primary"
                onClick={() => {
                  setWait(false)
                  set('sleep')
                }}
              >
                睡前確認
              </button>
              <button className="wide" onClick={done}>
                暫停時間，繼續查看
              </button>
            </>
          )}
          {dialog === 'skip' && (
            <>
              <div className="calendar-content">
                <small>自由遊玩　/　今天 {d.date}</small>
                <h2>快轉日曆</h2>
                <label>
                  睡到指定日期
                  <input
                    type="date"
                    min={nextDay}
                    max={finalDate}
                    value={until}
                    onChange={(e) => to(e.target.value)}
                  />
                </label>
                <div className="calendar-presets">
                  {[5, 20, 60].map((n) => (
                    <button
                      key={n}
                      disabled={g.i + n > days.length}
                      onClick={() => to(days[g.i + n - 1].nextDate)}
                    >
                      +{n} 日
                    </button>
                  ))}
                  <button onClick={() => to(finalDate)}>結算日</button>
                </div>
                <aside aria-live="polite">
                  {arrival ? (
                    <>
                      {arrival !== until && '休市順延　'}
                      <b className="mint">{arrival}</b>　共 {targetIndex - g.i} 個交易日
                      {arrival === finalDate && <sub>這是最後結算日。抵達後遊戲結束，進入回顧。</sub>}
                    </>
                  ) : (
                    <>
                      請選擇 {nextDay} 至 {finalDate} 之間的日期。
                    </>
                  )}
                </aside>
                <label className="calendar-check">
                  <input
                    type="checkbox"
                    checked={pauseOnEvents}
                    onChange={(e) => setPauseOnEvents(e.target.checked)}
                  />
                  遇到重要事件時暫停
                </label>
                <sub>
                  {pauseOnEvents
                    ? '有新公告、章節切換、生活支出或價格提醒時先停下。'
                    : '直接抵達，途中不暫停。收支、利息與持股照常逐日結算。'}
                </sub>
                {g.alert && (
                  <div className="row">
                    <span>
                      {g.alert.sym} 單日 ±{g.alert.pct}%
                    </span>
                    <button className="plain" onClick={() => patch({ alert: null })}>
                      清除提醒
                    </button>
                  </div>
                )}
                {l.orders.length > 0 && (
                  <aside>
                    已存委託將於 {d.settleDate} 開盤處理一次。
                    {l.orders.map((a) => (
                      <div key={a.sym} className="row">
                        <b>{a.sym}</b>
                        {a.side === 'buy' ? '買進 ' + money(a.value) : '賣出 ' + a.value + ' 股'}
                      </div>
                    ))}
                  </aside>
                )}
                <label className="calendar-check">
                  <input
                    type="checkbox"
                    checked={auto}
                    onChange={(e) => {
                      continuous(e.target.checked)
                      if (e.target.checked && !g.speed) pickSpeed(60)
                    }}
                  />
                  倒數結束後自動過日
                </label>
                <sub>
                  {g.speed ? '每天 ' + g.speed / 60 + ' 分鐘' : '勾選後啟用每天 1 分鐘'}
                  ，只在書桌且無委託和手記時生效。
                </sub>
              </div>
              <div className="calendar-actions">
                {arrival && (
                  <sub className="calendar-arrival">
                    {arrival === finalDate ? '最終結算' : '預計抵達'}　{arrival}
                    {l.orders.length ? '　·　委託 ' + l.orders.length + ' 筆' : ''}
                  </sub>
                )}
                <button
                  className="primary wide"
                  disabled={!arrival}
                  onClick={() => advance('skip', targetIndex)}
                >
                  {l.orders.length ? '確認委託並快轉' : '開始快轉'} <FastForward />
                </button>
              </div>
            </>
          )}
          {dialog === 'sleep' && (
            <>
              <div className="bedtime" aria-hidden="true"></div>
              <small>GOOD NIGHT　/　{d.date}</small>
              <h2>今天就到這裡？</h2>
              <p>
                {l.orders.length
                  ? '已存委託將於 ' + d.settleDate + ' 開盤價成交。'
                  : '今天沒有待成交的委託。'}
              </p>
              {l.orders.map((a) => (
                <div className="row" key={a.sym}>
                  {company(a.sym, study)}
                  <b>{a.side === 'buy' ? '買進 ' + money(a.value) : '賣出 ' + a.value + ' 股'}</b>
                </div>
              ))}
              {!l.orders.length && (
                <button
                  className={'wide ' + (wait ? 'picked' : '')}
                  aria-pressed={wait}
                  onClick={() => setWait(!wait)}
                >
                  {wait ? <Check /> : null} 我決定主動觀望
                </button>
              )}
              <aside>
                下次抵達　{d.nextDate}　·　預估成交後現金 {money(plan.cash)}
                {l.bills
                  .filter((b) => b.date > d.date && b.date <= d.nextDate)
                  .map((b) => (
                    <p className="gold" key={b.date}>
                      {b.date} 將扣 {b.title} {money(b.amount)}
                    </p>
                  ))}
                {plan.buffer < 0 && (
                  <p className="negative">預估現金低於預備金、下筆帳單、欠款及貸款合計。</p>
                )}
              </aside>
              <label>
                {must ? '第 ' + (g.i + 1) + ' 日，請用一句話說明決策理由。' : '留下判斷依據（選填）'}
                <textarea
                  aria-label="睡前理由"
                  maxLength={500}
                  rows={2}
                  value={g.note}
                  onChange={(e) => patch({ note: e.target.value })}
                />
              </label>
              {(isCheckpoint(g) || g.note) && (
                <Confidence value={g.confidence} change={(confidence) => patch({ confidence })} />
              )}
              <button
                disabled={must && !g.note.trim()}
                className="primary wide"
                onClick={() => advance(wait && !l.orders.length ? 'wait' : 'sleep')}
              >
                <Moon /> 確認並睡覺
              </button>
              <button className="wide" onClick={done}>
                繼續查看
              </button>
            </>
          )}
        </Overlay>
      )}
    </div>
  )
}
function PlayIcon() {
  return <Play size={18} />
}
