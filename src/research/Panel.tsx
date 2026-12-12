import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  ClipboardCheck,
  Download,
  FlaskConical,
  HardDrive,
  LogOut,
  Radio,
  RefreshCw,
  ShieldCheck,
  Waypoints,
} from 'lucide-react'
import type { Role, Activity, StudyRecord } from '../contracts'
import {
  defaultURL,
  login,
  localReady,
  join,
  uid,
  VERSION,
  type Config,
  type Researcher,
  type Data,
  type Review,
} from './client'
import { demonstration, download, exportRows, issues, quiz } from './report'
import { Patterns } from './Patterns'
import './panel.css'

type Props = { roles: Role[]; onClose: () => void }
const message = (e: unknown) =>
  e instanceof Error && e.name !== 'TypeError' ? e.message : '請確認網址、伺服器及網路連線'
const blank: Data = { records: [], waiting: [], reviews: [] }
function Frame({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return (
    <main className="tp-research">
      <div className="tp-r-wrap">
        <header className="tp-r-row">
          <button onClick={onClose}>
            <ArrowLeft /> 回主選單
          </button>
          <span>TIDEPORT　/　RESEARCH</span>
        </header>
        <h1>{title}</h1>
        {children}
      </div>
    </main>
  )
}
function Connection({
  remote,
  setRemote,
  url,
  setURL,
}: {
  remote: boolean
  setRemote: (v: boolean) => void
  url: string
  setURL: (s: string) => void
}) {
  return (
    <>
      <div className="tp-r-row">
        <button type="button" aria-pressed={remote} onClick={() => setRemote(true)}>
          <Radio />
          集中回收
        </button>
        <button type="button" aria-pressed={!remote} onClick={() => setRemote(false)}>
          <HardDrive />
          本機試用
        </button>
      </div>
      {remote ? (
        <label>
          研究資料服務網址
          <input
            type="url"
            placeholder="https://…"
            required
            value={url}
            onChange={(e) => setURL(e.target.value)}
          />
          <small>只連線至研究主持人指定的服務，請先核對網域。</small>
        </label>
      ) : (
        <p className="tp-r-warn">
          本機試用的活動、遊戲存檔與資料都留在這個瀏覽器。請使用私人裝置，不要和其他人共用。清除網站資料會移除紀錄。
        </p>
      )}
    </>
  )
}
export function JoinStudy({ roles, onJoin, onClose }: Props & { onJoin: (a: Activity) => void }) {
  const [url, setURL] = useState(defaultURL),
    [remote, setRemote] = useState(!!defaultURL())
  const [code, setCode] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  return (
    <Frame title="加入研究活動" onClose={onClose}>
      <form
        className="tp-r-box tp-r-auth"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setError('')
          try {
            onJoin(
              await join(
                remote ? url : '',
                code.trim().toUpperCase(),
                roles.map((r) => r.id),
              ),
            )
          } catch (err) {
            setError(message(err))
          } finally {
            setBusy(false)
          }
        }}
      >
        <h2>
          <ClipboardCheck /> 領取個人代號
        </h2>
        <Connection {...{ url, setURL, remote, setRemote }} />
        <label>
          活動代碼
          <input
            required
            autoComplete="off"
            value={code}
            placeholder="輸入研究者提供的代碼"
            maxLength={20}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
          />
        </label>
        <p>
          活動會保存作答、閱讀與操作時間、交易選擇、決策理由和成果。請勿輸入姓名、學號或聯絡資料。保存期限與撤回方式請參閱主持人提供的說明。
        </p>
        <p>
          {remote ? '斷線時紀錄暫存在本裝置，恢復連線後自動補送。' : ''}
          再次遊玩請用原裝置的「繼續遊戲」。重新加入會建立新的代號。
        </p>
        <label className="tp-r-check">
          <input type="checkbox" required />
          我已閱讀活動說明，同意參與並依上述方式記錄。
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="tp-r-primary" disabled={busy}>
          {busy ? '連線中…' : '確認加入'}
        </button>
      </form>
    </Frame>
  )
}
export function ResearchPanel({ roles, onClose }: Props) {
  const [url, setURL] = useState(defaultURL),
    [remote, setRemote] = useState(!!defaultURL())
  const [password, setPassword] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const [user, setUser] = useState<Researcher | null>(null),
    [demo, setDemo] = useState(false)
  const first = !remote && !localReady()
  const logout = () => {
    void user?.logout().catch(() => {})
    setUser(null)
    setDemo(false)
    setError('')
    setPassword('')
  }
  if (user)
    return (
      <Frame
        title="研究者工作站"
        onClose={() => {
          logout()
          onClose()
        }}
      >
        <Workspace {...{ roles, user, logout, demo, remote }} />
      </Frame>
    )
  return (
    <Frame title="研究者工作站" onClose={onClose}>
      <div className="tp-r-grid">
        <form
          className="tp-r-box"
          onSubmit={async (e) => {
            e.preventDefault()
            setBusy(true)
            setError('')
            try {
              setUser(await login(remote ? url : '', password))
              setPassword('')
            } catch (err) {
              setError(message(err))
            } finally {
              setBusy(false)
            }
          }}
        >
          <h2>
            <ShieldCheck /> {first ? '設定本機密碼' : '研究者登入'}
          </h2>
          <Connection {...{ url, setURL, remote, setRemote }} />
          <label>
            {first ? '建立密碼，至少 10 字元' : '研究者密碼'}
            <input
              required
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={remote ? 16 : 10}
              autoComplete={first ? 'new-password' : 'current-password'}
            />
          </label>
          {first && <p>密碼可解鎖這部裝置的本機研究紀錄，無法重設。請自行妥善保管。</p>}
          {error && <p role="alert">{error}</p>}
          <button className="tp-r-primary" disabled={busy}>
            {busy ? '驗證中…' : first ? '建立本機研究空間' : '登入工作站'}
          </button>
        </form>
        <section className="tp-r-box tp-r-sample">
          <div className="tp-r-row">
            <FlaskConical />
            <b>DEMO　/　12 個合成案例</b>
          </div>
          <h2>先讀一遍決策歷程</h2>
          <p>
            從閱讀消息到確認委託，查看玩家如何比較、查證與修正。可切換章節、比較組別，並練習遮蔽組別的評閱流程。
          </p>
          <div className="tp-r-path" aria-label="閱讀、來源、比較、試算、觀望">
            {['N', 'S', 'M', 'R', 'W'].map((c) => (
              <i key={c}>{c}</i>
            ))}
          </div>
          <button
            disabled={busy}
            onClick={() => {
              setUser(demonstration(roles[0].id))
              setDemo(true)
            }}
          >
            <Waypoints /> 開啟示範後台
          </button>
          <small>所有示例獨立於研究資料庫，離開即清除試評。</small>
        </section>
      </div>
    </Frame>
  )
}

function Workspace({
  roles,
  user,
  logout,
  demo,
  remote,
}: Pick<Props, 'roles'> & { user: Researcher; logout: () => void; demo: boolean; remote: boolean }) {
  const [configs, setConfigs] = useState<Config[]>([]),
    [code, setCode] = useState(''),
    [data, setData] = useState<Data>(blank)
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    [error, setError] = useState('')
  const [adding, setAdding] = useState(false),
    [tab, setTab] = useState(0)
  const [roleId, setRole] = useState(roles[0].id),
    [group, setGroup] = useState<Config['group']>('random'),
    [name, setName] = useState('')
  const seq = useRef(0)
  const activity = configs.find((c) => c.code === code)
  const { records, reviews, waiting } = data
  async function load(target?: string, action?: () => Promise<string | void>, success = '') {
    const request = ++seq.current
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await action?.()
      const all = await user.list()
      const active = result || target || all[0]?.code || ''
      const payload = active ? await user.detail(active) : blank
      if (seq.current !== request) return
      setConfigs(all)
      setCode(active)
      setData(payload)
      setAdding(!all.length)
      setNotice(success)
      if (result) {
        setName('')
        setTab(0)
      }
    } catch (e) {
      if (seq.current === request) setError(message(e))
    } finally {
      if (seq.current === request) setBusy(false)
    }
  }
  useEffect(() => {
    void load()
    return () => {
      seq.current++
    }
  }, [user])
  const tabs = ['回收進度', '行為分析', '匿名盲評', '資料匯出']
  return (
    <>
      <div className="tp-r-row">
        <b className="tp-r-status">
          {demo ? '示範環境 · 僅供試用' : remote ? '集中回收 · 已登入' : '本機試用 · 私人裝置'}
        </b>
        <button disabled={busy} onClick={() => load(code)}>
          <RefreshCw />
          重新整理
        </button>
        <button onClick={logout}>
          <LogOut /> 登出
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {configs.length > 0 && (
        <div className="tp-r-row tp-r-toolbar">
          <select
            aria-label="活動"
            value={code}
            disabled={busy}
            onChange={(e) => {
              setTab(0)
              void load(e.target.value)
            }}
          >
            {configs.map((a) => (
              <option key={a.code} value={a.code}>
                {a.name}　{a.code}
              </option>
            ))}
          </select>
          {!demo && (
            <button disabled={busy} onClick={() => setAdding(!adding)}>
              {adding ? '取消新增' : '＋ 建立活動'}
            </button>
          )}
        </div>
      )}
      {adding && !demo && (
        <form
          className="tp-r-box"
          onSubmit={(e) => {
            e.preventDefault()
            if (!name.trim()) return
            void load(
              undefined,
              () =>
                user.create({
                  code: uid().slice(0, 10),
                  group,
                  name: name.trim(),
                  roleId,
                  version: VERSION,
                  created: new Date().toISOString(),
                  closed: false,
                }),
              '活動已建立，可將下方代碼提供給參與者。',
            )
          }}
        >
          <h2>建立活動</h2>
          <div className="tp-r-row">
            <label>
              活動名稱
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={48}
                required
                placeholder="例　金融素養預試"
              />
            </label>
            <label>
              共同角色
              <select value={roleId} onChange={(e) => setRole(e.target.value)}>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              教學方式
              <select value={group} onChange={(e) => setGroup(e.target.value as Config['group'])}>
                <option value="random">隨機分派 A 或 B</option>
                <option value="A">A 示範式</option>
                <option value="B">B 提問式</option>
              </select>
            </label>
          </div>
          <p>{VERSION}　建立後固定角色、分派方式與劇本版本。隨機分派每人各有一半機率進入 A 或 B。</p>
          <button className="tp-r-primary" disabled={busy || !name.trim()}>
            產生活動代碼
          </button>
        </form>
      )}
      {activity && (
        <>
          <section className="tp-r-box tp-r-activity">
            <div className="tp-r-row">
              <strong>{activity.code}</strong>
              <b>{activity.closed ? '停止加入' : '開放加入'}</b>
              {!demo && (
                <button
                  disabled={busy}
                  onClick={() => load(code, () => user.close(code, !activity.closed))}
                >
                  {activity.closed ? '重新開放' : '停止新加入'}
                </button>
              )}
            </div>
            <small>
              {roles.find((r) => r.id === activity.roleId)?.name}　／　
              {activity.group === 'random' ? '隨機分派' : activity.group + ' 組'}　／　{activity.version}
            </small>
          </section>
          <div className="tp-r-row tp-r-tabs">
            {tabs.map((t, i) => (
              <button key={t} aria-pressed={tab === i} onClick={() => setTab(i)}>
                {t}
              </button>
            ))}
          </div>
          {tab === 0 && (
            <Progress
              {...{ data, demo, busy }}
              remove={(id) => load(code, () => user.withdraw(code, id), '已移除此參與者的回收紀錄。')}
            />
          )}
          {tab === 1 && <Patterns {...{ records, code }} />}
          {tab === 2 && (
            <Blind
              key={code}
              {...{ records, reviews, busy }}
              save={(r) => load(code, () => user.review(code, r), '已儲存評閱。')}
            />
          )}
          {tab === 3 && (
            <div className="tp-r-box">
              <h2>匯出此活動全部紀錄</h2>
              <p>
                含 {records.length} 份已收到的紀錄、{waiting.length} 名尚未送達及 {reviews.length}{' '}
                份評閱。CSV 使用 UTF-8。完整 JSON 包含原始作答，請存放於受控位置。
              </p>
              <div className="tp-r-row">
                {Object.entries({
                  participants: '參與者',
                  events: '行為事件',
                  decisions: '交易決策',
                  responses: '測驗與理由',
                  reviews: '評閱分數',
                } as const).map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() =>
                      download(
                        code + '-' + key + '.csv',
                        exportRows(data)[key as keyof ReturnType<typeof exportRows>],
                      )
                    }
                  >
                    <Download />
                    {label} CSV
                  </button>
                ))}
                <button
                  onClick={() =>
                    download(
                      code + '-archive.json',
                      JSON.stringify(
                        { schema: 1, exported: new Date().toISOString(), activity, ...data },
                        null,
                        2,
                      ),
                    )
                  }
                >
                  <Download />
                  完整 JSON
                </button>
              </div>
              <p>行為分析頁可依組別、章節與連續操作合併方式下載轉換矩陣、SVG 和 GSEQ SDS。</p>
            </div>
          )}
        </>
      )}
      {busy && <p role="status">處理中…</p>}
    </>
  )
}
function Progress({
  data: { records, reviews, waiting },
  remove,
  demo,
  busy,
}: {
  data: Data
  remove: (id: string) => void
  demo: boolean
  busy: boolean
}) {
  const [inspect, setInspect] = useState('')
  const selected = records.find((r) => r.id === inspect)
  const withdraw = (id: string) =>
    !demo && (
      <button
        disabled={busy}
        onClick={() => {
          if (
            window.confirm('撤回 ' + id + ' 的全部回收資料與評閱？此操作無法復原。裝置遊戲存檔須另行清除。')
          )
            remove(id)
        }}
      >
        撤回
      </button>
    )
  return (
    <>
      <div className="tp-r-stats">
        {Object.entries({
          加入活動: records.length + waiting.length,
          完成遊戲: records.filter((r) => r.completed).length,
          待首筆同步: waiting.length,
          已交評閱: reviews.length,
        }).map(([k, v]) => (
          <div key={k}>
            {k}
            <b>{v}</b>
          </div>
        ))}
      </div>
      <div className="tp-r-box">
        <h3>參與進度</h3>
        {!records.length ? (
          <p>還沒有收到作答。學生加入活動後，請按「重新整理」查收。</p>
        ) : (
          <div className="tp-r-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    '參與代號',
                    '組別',
                    '決策日',
                    '事件',
                    '前測',
                    '後測',
                    '品質檢查',
                    '最近更新',
                    '管理',
                  ].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {records.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <button onClick={() => setInspect(inspect === r.id ? '' : r.id)}>{r.id}</button>
                    </td>
                    <td>{r.activity.group}</td>
                    <td>{r.decisions.length}/36</td>
                    <td>{r.events.length}</td>
                    <td>{quiz(r.pre) ?? '—'}</td>
                    <td>{quiz(r.post) ?? '—'}</td>
                    <td>{issues(r)}</td>
                    <td>{new Date(r.updated).toLocaleString('zh-TW')}</td>
                    <td>{withdraw(r.id)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {waiting.map((id) => (
          <p key={id}>
            {id}　尚待首筆同步　{withdraw(id)}
          </p>
        ))}
        {selected && (
          <>
            <h3>{selected.id}　近期事件</h3>
            <div className="tp-r-scroll">
              <table>
                <thead>
                  <tr>
                    {['順序', '模擬日期', '階段', '行為', '操作', '內容'].map((k) => (
                      <th key={k}>{k}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {selected.events.slice(-50).map((e) => (
                    <tr key={e.index}>
                      <td>{e.index}</td>
                      <td>{e.date}</td>
                      <td>{e.phase}</td>
                      <td>{e.code}</td>
                      <td>{e.action}</td>
                      <td className="tp-r-detail">{e.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </>
  )
}
const rubric = [
  ['來源判斷', '將推測當事實', '指出資料來源', '分清原始資料、轉述與未確定事項'],
  ['資訊整合', '理由與情境無關', '引用一項相關線索', '比較多項證據並說明矛盾'],
  ['風險與金額', '未處理到期需求', '提到金額或風險', '具體對照金額、下行風險及期限'],
  ['修正理由', '未說明原因', '能說明調整或維持', '指出新證據如何改變原先假設或為何仍成立'],
]
type ReviewProps = {
  records: StudyRecord[]
  reviews: Review[]
  busy: boolean
  save: (r: Review) => void
}
function Blind({ records, reviews, busy, save }: ReviewProps) {
  const [rater, setRater] = useState('1'),
    [index, setIndex] = useState(0)
  const eligible = records.filter((r) => r.transfer.length >= 2).sort((a, b) => a.id.localeCompare(b.id))
  const target = eligible[index] || eligible[0]
  if (!target) return <div className="tp-r-box">待收到兩次獨立任務作答，才會開放匿名評閱。</div>
  const previous = (id: string) => reviews.find((r) => r.id === id && r.rater === rater)
  return (
    <section className="tp-r-box">
      <div className="tp-r-row">
        <label>
          評閱欄位
          <select value={rater} onChange={(e) => setRater(e.target.value)}>
            <option value="1">評閱者一</option>
            <option value="2">評閱者二</option>
          </select>
        </label>
        <label>
          匿名作答
          <select value={eligible.indexOf(target)} onChange={(e) => setIndex(Number(e.target.value))}>
            {eligible.map((r, i) => (
              <option value={i} key={r.id}>
                樣本 {i + 1}　{previous(r.id) ? '已評' : '待評'}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p>此頁隱藏代號、組別與損益。兩個評閱欄位分開保存，共用同一研究者權限。切換前請先儲存。</p>
      <Rating key={target.id + rater} {...{ target, rater, busy, save }} prior={previous(target.id)} />
    </section>
  )
}
function Rating({
  target,
  rater,
  busy,
  save,
  prior,
}: { target: StudyRecord; rater: string; prior?: Review } & Pick<ReviewProps, 'busy' | 'save'>) {
  const [scores, setScores] = useState<number[]>(prior?.scores || [-1, -1, -1, -1]),
    [note, setNote] = useState(prior?.note || '')
  return (
    <>
      {target.transfer.map((a, i) => (
        <article className="tp-r-response" key={a.id}>
          <b>
            任務 {i + 1}　{a.question}
          </b>
          <p>{a.answer}</p>
          <p>理由　{a.reason || '未填寫'}</p>
        </article>
      ))}
      {rubric.map(([label, ...steps], i) => (
        <label className="tp-r-score" key={label}>
          {label}
          <select
            value={scores[i]}
            onChange={(e) => setScores(scores.map((s, k) => (i === k ? Number(e.target.value) : s)))}
          >
            <option value={-1}>尚未評分</option>
            {steps.map((name, j) => (
              <option key={name} value={j}>
                {j}　{name}
              </option>
            ))}
          </select>
        </label>
      ))}
      <label>
        評閱依據
        <textarea rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <button
        className="tp-r-primary"
        disabled={busy || scores.includes(-1)}
        onClick={() => save({ id: target.id, rater, scores, note, at: new Date().toISOString() })}
      >
        儲存試評 {scores.includes(-1) ? '' : scores.reduce((a, b) => a + b, 0) + ' / 8'}
      </button>
      <p>這份試評規準尚待預試。請比對兩位評閱者的一致性，避免用交易獲利代替能力判斷。</p>
    </>
  )
}
