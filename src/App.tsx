import { useEffect, useState, useRef, type ReactNode } from 'react'
import {
  Volume2,
  VolumeX,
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
import type { Mode, Day, Activity, Quote } from './contracts'
import { createMarket, exportHistoryTemplate, importHistory } from './market'
import { roles, money, append, newGame, submitted, type Game, timeNow } from './game'
import { sound, chime } from './audio'
import { JoinStudy, ResearchPanel, saveStudy, VERSION } from './research'
import { Assessment, Guide, Reflection, Debrief } from './education'
import { PlayGame } from './PlayGame'
const prefix = 'tp-save-1:'
function saves() {
  return Object.keys(localStorage)
    .filter((k) => k.startsWith(prefix))
    .flatMap((k) => {
      try {
        const g = JSON.parse(localStorage.getItem(k)!) as Game
        if (g?.mode === 'study' && g.record?.activity?.version !== VERSION) return []
        return g?.record ? [g] : []
      } catch {
        return []
      }
    })
    .sort((a, b) => b.record.updated.localeCompare(a.record.updated))
}
const names: Record<Mode, string> = { story: '歷史戰役', free: '自由遊玩', study: '研究活動' }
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
type View = 'menu' | 'setup' | 'load' | 'study' | 'research' | 'running'
function Setup({
  mode,
  begin,
  back,
}: {
  mode: Mode
  begin: (i: number, seed: number, start: string, quotes?: Quote[]) => void
  back: () => void
}) {
  const [which, setRole] = useState(0),
    [variant, variantSet] = useState(false),
    [date, setDate] = useState('2019-10-01'),
    [custom, setData] = useState<Quote[]>(),
    [error, warn] = useState('')
  const r = roles[which]
  return (
    <div className="setup shell">
      <button className="plain" onClick={back}>
        <ChevronLeft /> 返回
      </button>
      <header>
        <small>
          {mode === 'free' ? 'FREE PLAY　/　逐日推進' : 'HISTORICAL CAMPAIGN　/　六章・36 個決策日'}
        </small>
        <h1>你想從誰的人生出發？</h1>
        <p>每個人都有自己的積蓄和要守住的約定。金額皆為模擬美元。</p>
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
            disabled={mode === 'free' && (!date || date < '2019-10-01' || date > '2026-12-10')}
            onClick={() =>
              begin(which, variant ? Math.floor(Math.random() * 1000000) + 1 : 0, date, custom)
            }
          >
            開始{names[mode]} <ArrowRight />
          </button>
        </div>
      </section>
    </div>
  )
}
export function App() {
  const [view, V] = useState<View>('menu'),
    [mode, M] = useState<Mode>('story'),
    [g, G] = useState<Game | null>(null),
    [days, setDays] = useState<Day[]>([]),
    [on, toggle] = useState(false),
    [about, info] = useState(false),
    [status, notify] = useState(''),
    [storageError, storageFlag] = useState(false)
  const syncSeq = useRef(0)
  const [games, setGames] = useState(saves)
  const home = () => {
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
  const setup = (m: Mode) => {
    M(m)
    V('setup')
    window.scrollTo(0, 0)
  }
  const join = (a: Activity) => {
    const list = createMarket('study', 0)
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
    const list = createMarket(game.mode, game.seed)
    open(game.record.completed ? game : append(game, list[game.i], 'system', 'resume'), list)
  }
  useEffect(() => {
    if (!g || g.custom) return
    try {
      localStorage.setItem(prefix + g.record.id, JSON.stringify(g))
      storageFlag(false)
    } catch {
      storageFlag(true)
    }
  }, [g])
  useEffect(() => {
    if (!g || g.mode !== 'study') return
    const record = g.record
    const seq = ++syncSeq.current
    const run = () =>
      void saveStudy(record).then((t) => {
        if (syncSeq.current === seq) notify(t)
        if (record.completed && t.startsWith('已')) {
          localStorage.removeItem(prefix + record.id)
          setGames(saves())
        }
      })
    if (record.completed) notify('正在儲存本次完整資料…')
    const id = window.setTimeout(run, record.completed ? 0 : 450)
    window.addEventListener('pagehide', run)
    return () => {
      window.clearTimeout(id)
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
              <button className="mainstart" onClick={() => setup('story')}>
                <Play fill="currentColor" /> 歷史戰役 <span>開始新遊戲</span>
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
            <span>V 1.1　 /　 歷史事件 × 模擬行情</span>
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
            跟著六段歷史做出 36 次決定，或用自由遊玩逐日探索市場。管理帳戶，讀快訊，為生活目標保留資金。
          </p>
          <p>
            股價、銀行條款與人物對話用於教學模擬。歷史新聞附查核摘要，價格不等同真實歷史報價。模擬零股以美元計價，不含手續費、稅及股息。
          </p>
          <p>
            一般進度自動保存在這台裝置。研究模式依活動設定傳送去識別化紀錄，請使用私人裝置。測驗與評分規準仍待預試。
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
      {view === 'setup' && (
        <Setup
          mode={mode}
          back={home}
          begin={(role, seed, date, quotes) => {
            const list = createMarket(mode, seed, quotes),
              start =
                mode === 'free'
                  ? Math.max(
                      0,
                      list.findIndex((d) => d.date >= date),
                    )
                  : 0
            open(newGame(mode, role, list, seed, undefined, start, !!quotes), list)
          }}
        />
      )}
      {view === 'study' && <JoinStudy roles={roles} onJoin={join} onClose={home} />}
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
                    {names[game.mode]}　{roles[game.roleIndex].name}
                    <sub>
                      {game.ledger.date}　·　
                      {game.phase === 'end'
                        ? '完成'
                        : game.mode === 'study'
                          ? game.record.activity.code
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
                      if (window.confirm('確定要刪除這個本機遊戲存檔嗎？')) {
                        localStorage.removeItem(prefix + game.record.id)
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
                <span>{g.mode === 'study' ? status : '潮港交易室'}</span>
                {volume}
              </div>
              <div className="stage">
                {g.phase === 'guide' && <Guide g={g} onStart={() => patch({ phase: 'play' })} />}
                {(g.phase === 'pre' || g.phase === 'post' || g.phase === 'transfer') && (
                  <Assessment
                    key={g.phase}
                    kind={g.phase}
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
