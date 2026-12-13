import { useEffect, useState, useRef, type ReactNode } from 'react'
import {
  Volume2,
  VolumeX,
  Route,
  Play,
  ArrowRight,
  ChevronLeft,
  Anchor,
  BookOpen,
  SquareUserRound,
  SlidersHorizontal,
  Sunset,
  ClipboardList,
  Download,
  FolderOpen,
  FileClock,
  ChevronRight,
  X,
} from 'lucide-react'
import { studyDaysOf, type StudyDays, type Mode, type Day, type Activity, type Quote } from './contracts'
import { createMarket, exportHistoryTemplate, importHistory } from './market'
import { roles, money, append, newGame, submitted, type Game, timeNow } from './game'
import { sound, chime } from './audio'
import { JoinStudy, ResearchPanel, saveStudy, VERSION } from './research'
import { Assessment, Guide, Reflection, Debrief } from './education'
import { join as enroll, webCloud } from './research/client'
import { PlayGame } from './PlayGame'
const prefix = 'tp-save-1:'
const shortPrefix = 'tp-save-10:'
const saveKey = (g: Game) => (studyDaysOf(g.record.activity) === 10 ? shortPrefix : prefix) + g.record.id
function saves() {
  return Object.keys(localStorage)
    .filter((k) => k.startsWith(prefix) || k.startsWith(shortPrefix))
    .flatMap((k) => {
      try {
        const g = JSON.parse(localStorage.getItem(k)!) as Game
        if (g?.mode === 'study' && g.record?.activity?.version !== VERSION) return []
        return g?.record?.activity && saveKey(g) === k ? [g] : []
      } catch {
        return []
      }
    })
    .sort((a, b) => b.record.updated.localeCompare(a.record.updated))
}
const names: Record<Mode, string> = { story: '歷史戰役', free: '自由遊玩', study: '研究活動' }
function gameTitle(g: Game) {
  if (g.mode === 'free') return names.free
  const n = studyDaysOf(g.record.activity)
  if (g.mode === 'study') return '研究活動 · ' + n + ' 日'
  return n === 10 ? '歷史戰役 · 10 日試玩' : '歷史戰役 · 36 日'
}
function downloadTemplate() {
  const a = document.createElement('a'),
    url = URL.createObjectURL(new Blob([exportHistoryTemplate()], { type: 'text/csv' }))
  a.href = url
  a.download = 'tideport-template.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
export function Avatar({ i }: { i: number }) {
  return <span className={'avatar person' + i} aria-hidden="true" />
}
export function Overlay({ children, close }: { children: ReactNode; close?: () => void }) {
  useEffect(() => {
    const back = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close?.()
    }
    window.addEventListener('keydown', back)
    return () => window.removeEventListener('keydown', back)
  }, [close])
  return (
    <div className="shade" role="dialog" aria-modal="true">
      <div className="modal paper pad">
        {close && (
          <button className="square dismiss" aria-label="關閉" onClick={close}>
            <X />
          </button>
        )}
        {children}
      </div>
    </div>
  )
}
type View = 'menu' | 'campaign' | 'setup' | 'load' | 'study' | 'research' | 'running'
function entryView(): View {
  if (/^#join(?:=[A-Z0-9]{5,20})?$/i.test(location.hash)) return 'study'
  if (location.hash === '#research') return 'research'
  if (location.hash === '#campaign') return 'campaign'
  if (location.hash === '#pilot') return 'setup'
  return 'menu'
}
function Campaign({
  choose,
  back,
  join,
}: {
  choose: (days: StudyDays) => void
  back: () => void
  join: () => void
}) {
  return (
    <main className="setup shell campaign">
      <button className="plain" onClick={back}>
        <ChevronLeft /> 返回主畫面
      </button>
      <header>
        <small>歷史戰役　/　2019 — 2026</small>
        <h1>選擇戰役天數</h1>
        <p>兩版都走過六章。每天做一次決定，睡覺後跳到下一個歷史事件。</p>
      </header>
      <div className="campaign-options">
        {([10, 36] as const).map((n) => {
          const name = n === 10 ? '10 日試玩版' : '36 日完整版'
          return (
            <button
              key={n}
              className={'paper campaign-card length-' + n}
              aria-label={name}
              aria-describedby={'days-info-' + n}
              onClick={() => choose(n)}
            >
              <span className="campaign-art" aria-hidden="true" />
              <span className="campaign-copy">
                <strong>
                  {name} <ArrowRight />
                </strong>
                <span id={'days-info-' + n}>
                  {n === 10
                    ? '精選 10 個轉折，從疫情到 AI 熱潮。結算後可直接看回顧。'
                    : '每章 6 個決策日。追蹤消息的後續發展，逐步調整投資與生活計畫。'}
                </span>
              </span>
            </button>
          )
        })}
      </div>
      <div className="campaign-note">
        <span>有活動代碼請選「加入研究」。無代碼可直接選角遊玩。</span>
        <button onClick={join} className="pilot-join">
          <ClipboardList /> 加入研究 <ChevronRight />
        </button>
      </div>
    </main>
  )
}
function Setup({
  mode,
  studyDays,
  fromCampaign,
  join,
  begin,
  back,
}: {
  mode: Mode
  studyDays: StudyDays
  fromCampaign: boolean
  join: () => void
  begin: (i: number, seed: number, start: string, quotes?: Quote[], activity?: Activity) => void
  back: () => void
}) {
  const [which, setRole] = useState(0),
    [variant, variantSet] = useState(false),
    [date, setDate] = useState('2019-10-01'),
    [custom, setData] = useState<Quote[]>(),
    [error, warn] = useState('')
  const [joining, joiningSet] = useState(false),
    [privatePlay, privateSet] = useState(false),
    [issue, setIssue] = useState('')
  const cloud = webCloud() && !custom
  const share = !!cloud && !privatePlay
  const r = roles[which]
  async function start() {
    if (joining) return
    setIssue('')
    joiningSet(true)
    try {
      const activity = share
        ? await enroll(
            webCloud(),
            'GENERAL',
            [r.id],
            mode === 'free' ? 'free' : studyDays === 10 ? '10' : '36',
          )
        : undefined
      begin(which, variant ? Math.floor(Math.random() * 1000000) + 1 : 0, date, custom, activity)
    } catch {
      setIssue('無法連上通用組。可重試，或選擇「僅在本機遊玩」。研究活動請用代碼加入。')
    } finally {
      joiningSet(false)
    }
  }
  const pilot = mode === 'story' && studyDays === 10
  return (
    <div className="setup shell">
      <button className="plain" onClick={back}>
        <ChevronLeft /> {fromCampaign ? '重選戰役天數' : '返回'}
      </button>
      <header>
        <small>
          {mode === 'free'
            ? 'FREE PLAY　/　逐日推進'
            : pilot
              ? '歷史戰役　/　10 日試玩版'
              : '歷史戰役　/　36 日完整版'}
        </small>
        <h1>你想從誰的人生出發？</h1>
        {pilot ? (
          <p>用 10 次決策走過 2019 到 2026 年。有活動代碼請先加入研究。</p>
        ) : (
          <p>每個人都有自己的積蓄和要守住的約定。金額皆為模擬美元。</p>
        )}
        {pilot && (
          <button className="pilot-join" onClick={join}>
            <ClipboardList /> 有活動代碼？加入研究並記錄試玩 <ChevronRight />
          </button>
        )}
      </header>
      <div className="roles">
        {roles.map((role, i) => (
          <button
            key={role.id}
            className={'role paper ' + (i === which ? 'chosen' : '')}
            aria-pressed={i === which}
            onClick={() => setRole(i)}
          >
            <Avatar i={i} />
            <span>
              <small>
                0{i + 1}　{['STUDENT', 'ROOKIE', 'TRADER', 'FAMILY'][i]}
              </small>
              <strong>{role.name}</strong>
              <b>{money(role.cash, 0)}</b>
              <span>{role.description}</span>
            </span>
          </button>
        ))}
      </div>
      <section className="paper pad setupbar">
        {mode === 'free' && (
          <>
            <div className="pair">
              <label>
                開始日期（順延至交易日）
                <input
                  type="date"
                  min="2019-10-01"
                  max="2026-12-10"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </label>
              <label>
                市場劇本
                <select
                  value={variant ? 'random' : 'base'}
                  disabled={!!custom}
                  onChange={(e) => variantSet(e.target.value === 'random')}
                >
                  <option value="base">{custom ? '自備日線' : '歷史事件與固定模擬行情'}</option>
                  <option value="random">假設情境・隨機波動</option>
                </select>
              </label>
            </div>
            <details>
              <summary>進階選項　/　匯入有權使用的日線資料</summary>
              <p>
                需完整日期、七個標的、美元計價、已按拆股調整的開盤及收盤價。僅留在本次分頁，不會上傳。匯入遊戲不留永久存檔。
              </p>
              <button onClick={downloadTemplate}>
                <Download size={16} /> 下載範本
              </button>
              <input
                aria-label="匯入 CSV"
                type="file"
                accept=".csv"
                onChange={async (e) => {
                  const f = e.target.files?.[0]
                  if (!f) return
                  try {
                    if (f.size > 8000000) throw Error('請選擇 8 MB 以下的行情檔。')
                    setData(importHistory(await f.text()))
                    warn('')
                    variantSet(false)
                  } catch (err) {
                    setData(undefined)
                    warn((err as Error).message)
                  }
                }}
              />
              {custom && <button onClick={() => setData(undefined)}>取消匯入</button>}
              <span className="negative">{error}</span>
            </details>
          </>
        )}
        {cloud && (
          <div className="sharing-panel">
            <strong>{privatePlay ? '僅在本機遊玩' : '通用組 · 不需代碼'}</strong>
            <p>
              同意後，本局會隨機分派有或無小學堂，並以匿名代號上傳操作時間、閱讀、學堂作答、交易與進度供主持人分析。不傳手記與反思文字。可憑遊戲選單內的代號聯絡主持人撤回。
            </p>
            <div className="links">
              <label>
                <input
                  type="checkbox"
                  checked={privatePlay}
                  disabled={joining}
                  onChange={(e) => {
                    privateSet(e.target.checked)
                    setIssue('')
                  }}
                />{' '}
                僅在本機遊玩，不上傳
              </label>
              <button type="button" onClick={join} disabled={joining}>
                有代碼，加入研究
              </button>
            </div>
            {issue && (
              <p className="negative" role="alert">
                {issue}
              </p>
            )}
          </div>
        )}
        <div className="go">
          <div>
            <small>PERSONAL GOALS　/　生活計畫</small>
            <p>
              {r.bills
                .filter((b) => b.date > (mode === 'free' ? date : '2019-12-11'))
                .map((b) => b.title + ' ' + money(b.amount, 0))
                .join('　·　') || '本期無到期支出。'}{' '}
            </p>
          </div>
          <button
            className="primary"
            disabled={joining || (mode === 'free' && (!date || date < '2019-10-01' || date > '2026-12-10'))}
            onClick={start}
          >
            {joining ? '連線中…' : share ? '同意記錄並' : ''}
            {fromCampaign
              ? '開始 ' + studyDays + ' 日戰役'
              : pilot
                ? '開始 10 日試玩'
                : '開始' + names[mode]}{' '}
            <ArrowRight />
          </button>
        </div>
      </section>
    </div>
  )
}
export function App() {
  const [view, V] = useState<View>(entryView),
    [invitation, setInvitation] = useState(location.hash),
    [fromCampaign, setFromCampaign] = useState(false),
    [studyDays, setStudyDays] = useState<StudyDays>(() => (location.hash === '#pilot' ? 10 : 36)),
    [mode, M] = useState<Mode>('story'),
    [g, G] = useState<Game | null>(null),
    [days, setDays] = useState<Day[]>([]),
    [on, toggle] = useState(false),
    [about, info] = useState(false),
    [status, notify] = useState(''),
    [storageError, storageFlag] = useState(false)
  const syncSeq = useRef(0)
  const [games, setGames] = useState(saves)
  // A link to another screen in the same tab changes only the URL fragment.
  useEffect(() => {
    function followLink() {
      const target = entryView()
      if (target === 'setup') {
        M('story')
        setStudyDays(10)
        setFromCampaign(false)
      }
      if (target === 'menu') setGames(saves())
      setInvitation(location.hash)
      info(false)
      V(target)
    }
    window.addEventListener('hashchange', followLink)
    return () => window.removeEventListener('hashchange', followLink)
  }, [])
  useEffect(() => {
    let hash = ''
    if (view === 'research') hash = '#research'
    if (view === 'study') hash = entryView() === 'study' ? location.hash : '#join'
    if (view === 'campaign' || (view === 'setup' && fromCampaign)) hash = '#campaign'
    if (view === 'setup' && !fromCampaign && mode === 'story') hash = '#pilot'
    if (hash !== location.hash) history.replaceState(null, '', location.pathname + location.search + hash)
  }, [view, fromCampaign, mode])
  const home = () => {
    if (g && !g.record.completed && (g.mode === 'study' || g.record.activity.general))
      void saveStudy(g.record)
    setGames(saves())
    V('menu')
    window.scrollTo(0, 0)
  }
  const open = (game: Game, list: Day[]) => {
    setDays(list)
    G(game)
    notify('')
    V('running')
    window.scrollTo(0, 0)
  }
  const setup = (m: Mode, length: StudyDays = 36, campaign = false) => {
    setFromCampaign(campaign)
    setStudyDays(length)
    M(m)
    V('setup')
    window.scrollTo(0, 0)
  }
  const join = (a: Activity) => {
    const list = createMarket('study', 0, undefined, studyDaysOf(a))
    open(
      newGame(
        'study',
        Math.max(
          0,
          roles.findIndex((r) => r.id === a.roleId),
        ),
        list,
        0,
        a,
      ),
      list,
    )
  }
  const resume = (game: Game) => {
    if (game.mode !== 'study' && game.record.activity.version !== VERSION && !game.record.completed) {
      if (
        game.ledger.orders.length &&
        !window.confirm(
          '新版以當日畫面報價成交。要保留舊版待成交委託，改用當日價並在睡前再次確認嗎？取消會返回存檔列表。',
        )
      )
        return
      game = {
        ...game,
        record: { ...game.record, activity: { ...game.record.activity, version: VERSION } },
      }
    }
    const list = createMarket(game.mode, game.seed, undefined, studyDaysOf(game.record.activity))
    open(game.record.completed ? game : append(game, list[game.i], 'system', 'resume'), list)
  }
  useEffect(() => {
    if (!g || g.custom) return
    try {
      localStorage.setItem(saveKey(g), JSON.stringify(g))
      storageFlag(false)
    } catch {
      storageFlag(true)
    }
  }, [g])
  useEffect(() => {
    if (!g || (g.mode !== 'study' && !g.record.activity.general)) return
    const record = g.record
    const seq = ++syncSeq.current
    const run = () =>
      void saveStudy(record).then((t) => {
        if (syncSeq.current === seq) notify(t)
        if (g.mode === 'study' && record.completed && t.startsWith('已')) {
          localStorage.removeItem(saveKey(g))
          setGames(saves())
        }
      })
    notify(record.completed ? '正在儲存本次完整資料…' : '同步中…')
    const id = window.setTimeout(run, record.completed ? 0 : 320)
    const flush = () => {
      if (document.hidden) {
        window.clearTimeout(id)
        run()
      }
    }
    document.addEventListener('visibilitychange', flush)
    window.addEventListener('pagehide', run)
    return () => {
      window.clearTimeout(id)
      document.removeEventListener('visibilitychange', flush)
      window.removeEventListener('pagehide', run)
    }
  }, [g?.record])
  useEffect(() => {
    const event = (e: Event) =>
      G((old) =>
        old && old.phase === 'play' && view === 'running'
          ? append(old, days[old.i], 'system', e.type)
          : old,
      )
    window.addEventListener('online', event)
    window.addEventListener('offline', event)
    return () => {
      window.removeEventListener('online', event)
      window.removeEventListener('offline', event)
    }
  }, [days, view])
  useEffect(() => {
    if (g?.phase || view) window.scrollTo(0, 0)
  }, [view, g?.phase])
  const volume = (
    <button
      className="square"
      aria-label={on ? '靜音' : '開啟音樂'}
      title={on ? '靜音' : '開啟音樂'}
      onClick={() => {
        toggle(!on)
        sound(!on)
      }}
    >
      {on ? <Volume2 /> : <VolumeX />}
    </button>
  )
  const update = (fn: (prev: Game) => Game) => G((prev) => (prev ? fn(prev) : prev))
  const patch = (data: Partial<Game>) => update((prev) => ({ ...prev, ...data }))
  return (
    <div
      className={'tp ' + (view === 'menu' ? 'is-title' : '')}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button')) chime()
      }}
    >
      {view === 'menu' && (
        <main className="title-screen">
          <header className="mast">
            <span>
              <Anchor size={22} />
              　TIDEPORT　/　港町通信
            </span>
            <div>
              {volume}
              <button className="square" aria-label="遊戲說明" onClick={() => info(true)}>
                <BookOpen />
              </button>
            </div>
          </header>
          <div className="menu-area">
            <div className="titlemark">
              <div className="region">
                <i /> 2019 — 2026 ・ 海港市 <i />
              </div>
              <h1>潮港交易室</h1>
              <div className="sublogo">收盤之前</div>
              <div className="roman">BEFORE THE CLOSING BELL</div>
            </div>
            <div className="menu-buttons">
              <button className="mainstart" onClick={() => setup('story', 10)}>
                <Play fill="currentColor" /> 10 日試玩 <span>{webCloud() ? '免代碼' : '個人練習'}</span>
                <ChevronRight />
              </button>
              <button onClick={() => V('campaign')}>
                <Route /> 歷史戰役 <span>10 或 36 日</span>
                <ChevronRight />
              </button>
              <button onClick={() => setup('free')}>
                <Sunset /> 自由遊玩 <span>逐日探索</span>
                <ChevronRight />
              </button>
              {games.length > 0 && (
                <button onClick={() => V('load')}>
                  <FolderOpen /> 繼續遊戲 <span>{games.length} 個存檔</span>
                  <ChevronRight />
                </button>
              )}
              <button onClick={() => V('study')}>
                <ClipboardList /> 加入研究 <span>活動代碼</span>
                <ChevronRight />
              </button>
            </div>
          </div>
          <footer>
            <span>V 1.4.0　/　歷史事件 × 模擬行情</span>
            <button className="plain" onClick={() => V('research')}>
              <SlidersHorizontal size={17} /> 研究者後台
            </button>
          </footer>
        </main>
      )}
      {about && (
        <Overlay close={() => info(false)}>
          <small>HOW TO PLAY</small>
          <h2>歡迎來到潮港</h2>
          <p>
            「歷史戰役」可先選 10 日試玩版或 36 日完整版，再選角色。首頁「10
            日試玩」會直接進入短版選角。「自由遊玩」可以逐日探索市場。
            參與研究請選「加入研究」，由活動代碼指定決策日數。
          </p>
          <p>
            股價、銀行條款與人物對話用於教學模擬。歷史新聞附查核摘要，價格不等同真實歷史報價。模擬零股以美元計價，不含手續費、稅及股息。
          </p>
          <p>
            進度自動保存在這台裝置。通用組和研究活動會分開回收去識別化的遊玩紀錄。請使用私人裝置。測驗與評分規準仍待預試。
          </p>
          <p>
            原創港景與角色使用 AI 繪製。像素字型{' '}
            <a href="./OFL.txt" target="_blank">
              俐方體 11 號
            </a>
            。
          </p>
          <button className="primary wide" onClick={() => info(false)}>
            知道了
          </button>
        </Overlay>
      )}
      {view === 'campaign' && (
        <Campaign choose={(length) => setup('story', length, true)} back={home} join={() => V('study')} />
      )}
      {view === 'setup' && (
        <Setup
          key={mode + studyDays}
          mode={mode}
          studyDays={studyDays}
          fromCampaign={fromCampaign}
          join={() => V('study')}
          back={fromCampaign ? () => V('campaign') : home}
          begin={(role, seed, date, quotes, activity) => {
            const list = createMarket(mode, seed, quotes, studyDays),
              start =
                mode === 'free'
                  ? Math.max(
                      0,
                      list.findIndex((d) => d.date >= date),
                    )
                  : 0
            open(newGame(mode, role, list, seed, activity, start, !!quotes), list)
          }}
        />
      )}
      {view === 'study' && (
        <JoinStudy
          key={invitation}
          roles={roles}
          onJoin={join}
          onClose={home}
          onResearch={() => V('research')}
        />
      )}
      {view === 'research' && <ResearchPanel roles={roles} onClose={home} />}
      {view === 'load' && (
        <div className="stage">
          <section className="paper pad narrow">
            <button className="plain" onClick={home}>
              <ChevronLeft />
              返回
            </button>
            <h2>
              <FileClock /> 選擇存檔
            </h2>
            {games.map((game) => (
              <div className="slot" key={game.record.id}>
                <button onClick={() => resume(game)}>
                  <Avatar i={game.roleIndex} />
                  <span>
                    {gameTitle(game)}　{roles[game.roleIndex].name}
                    <sub>
                      {game.record.activity.general && '通用組 · '}
                      {game.ledger.date}　·　
                      {game.phase === 'end'
                        ? '完成'
                        : game.mode === 'study'
                          ? game.record.activity.code + ' · 第 ' + (game.i + 1) + ' 日'
                          : '第 ' + (game.i + 1) + ' 日'}
                    </sub>
                  </span>
                  <ChevronRight />
                </button>
                {game.mode !== 'study' && (
                  <button
                    className="plain"
                    aria-label="刪除此存檔"
                    onClick={() => {
                      if (
                        window.confirm(
                          game.record.activity.general
                            ? '刪除本機存檔不會刪除通用組紀錄。要撤回請先記下個人代號 ' +
                                game.record.id +
                                '。確定刪除本機存檔嗎？'
                            : '確定要刪除這個本機遊戲存檔嗎？',
                        )
                      ) {
                        localStorage.removeItem(saveKey(game))
                        setGames(saves())
                      }
                    }}
                  >
                    <X size={15} />
                  </button>
                )}
              </div>
            ))}
          </section>
        </div>
      )}
      {view === 'running' && g && (
        <>
          {storageError && (
            <div role="alert" className="warning">
              本機空間不足，無法儲存進度。
            </div>
          )}
          {g.phase === 'play' ? (
            <PlayGame
              key={g.record.id}
              game={g}
              days={days}
              update={update}
              patch={patch}
              home={home}
              volume={volume}
              sync={status}
            />
          ) : (
            <>
              <div className="upper">
                <button className="plain" onClick={home}>
                  <SquareUserRound /> 主畫面
                </button>
                <span>
                  {gameTitle(g)}
                  {(g.mode === 'study' || g.record.activity.general) && status ? ' · ' + status : ''}
                </span>
                {volume}
              </div>
              <div className="stage">
                {g.phase === 'guide' && <Guide g={g} onStart={() => patch({ phase: 'play' })} />}
                {(g.phase === 'pre' || g.phase === 'post' || g.phase === 'transfer') && (
                  <Assessment
                    key={g.phase}
                    kind={g.phase}
                    skipPractice={
                      g.mode === 'story' && days.length === 10 && g.phase === 'transfer'
                        ? () =>
                            patch({
                              phase: 'end',
                              record: { ...g.record, completed: true, updated: timeNow() },
                            })
                        : undefined
                    }
                    onFinish={(answers) => {
                      const kind = g.phase as 'pre' | 'post' | 'transfer'
                      update((prev) => submitted(append(prev, days[prev.i], 'system', kind), kind, answers))
                    }}
                  />
                )}
                {g.phase === 'reflect' && (
                  <Reflection
                    finalRound={g.mode === 'free' ? g.receipts.at(-1) : undefined}
                    mandatory={g.mode === 'study'}
                    onFinish={(reflection) =>
                      patch({
                        phase: 'end',
                        record: { ...g.record, reflection, completed: true, updated: timeNow() },
                      })
                    }
                  />
                )}
                {g.phase === 'end' && <Debrief g={g} days={days} home={home} />}
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}
