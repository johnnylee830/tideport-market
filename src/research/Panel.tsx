import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  Check,
  ClipboardCheck,
  Download,
  HardDrive,
  LogOut,
  Radio,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react'
import {
  studyDaysOf,
  designOf,
  type StudyDesign,
  type Role,
  type Activity,
  type StudyDays,
  type GeneralMode,
  type StudyRecord,
} from '../contracts'
import {
  defaultURL,
  webCloud,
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
import {
  collectionCounts,
  currentActivityData,
  download,
  elapsedSeconds,
  exportRows,
  issues,
  quiz,
} from './report'
import { Patterns } from './Patterns'
import { designs, generalPolicy, policyNames } from './design'
import { StudyMetrics } from './StudyMetrics'
import './panel.css'

type Props = { roles: Role[]; onClose: () => void }
const message = (e: unknown) =>
  e instanceof Error && e.name !== 'TypeError' ? e.message : '請確認網址、伺服器及網路連線'
const blank: Data = { records: [], waiting: [], reviews: [] }
const edition = (days: StudyDays) => (days === 10 ? '10 日試玩版' : '36 日完整版')
const studyFlow =
  '兩版都涵蓋六章，包含 5 題前測、2 次獨立任務、5 題後測及反思。試玩版在第 3、7 日填寫決策理由。'
const matchesEdition = (activity: Config, filter: string) =>
  filter === 'all' || (activity.code !== 'GENERAL' && String(studyDaysOf(activity)) === filter)
function Frame({
  title,
  action,
  children,
  onClose,
}: {
  title: string
  action?: ReactNode
  children: ReactNode
  onClose: () => void
}) {
  return (
    <main className="tp-research">
      <div className="tp-r-wrap">
        <header className="tp-r-row">
          <button onClick={onClose}>
            <ArrowLeft /> 回主選單
          </button>
          <span>TIDEPORT　/　RESEARCH</span>
        </header>
        <div className="tp-r-row tp-r-heading">
          <h1>{title}</h1>
          {action}
        </div>
        {children}
      </div>
    </main>
  )
}
function Connection({
  busy,
  remote,
  setRemote,
  url,
  setURL,
}: {
  busy: boolean
  remote: boolean
  setRemote: (v: boolean) => void
  url: string
  setURL: (s: string) => void
}) {
  return (
    <>
      <div className="tp-r-row">
        <button type="button" disabled={busy} aria-pressed={remote} onClick={() => setRemote(true)}>
          <Radio />
          集中回收
        </button>
        <button type="button" disabled={busy} aria-pressed={!remote} onClick={() => setRemote(false)}>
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
            disabled={busy}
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
export function JoinStudy({
  roles,
  onJoin,
  onClose,
  onResearch,
}: Props & { onJoin: (a: Activity) => void; onResearch: () => void }) {
  const [code, setCode] = useState(
    () => /^#join=([A-Z0-9]{5,20})$/i.exec(location.hash)?.[1].toUpperCase() ?? '',
  )
  const short = /^T[A-F0-9]{9}$/.test(code.trim())
  const full = /^[A-F0-9]{10}$/.test(code.trim())
  const cloud = webCloud()
  const [url, setURL] = useState(defaultURL),
    [remote, setRemote] = useState(() => !!code || !!defaultURL())
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  return (
    <Frame
      title="加入研究活動"
      onClose={onClose}
      action={
        <button type="button" onClick={onResearch} disabled={busy}>
          <ShieldCheck /> 研究者建立活動
        </button>
      }
    >
      <form
        className="tp-r-box tp-r-auth"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setError('')
          try {
            onJoin(
              await join(
                cloud || (remote ? url : ''),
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
        {cloud ? (
          <p className="tp-r-status">輸入老師提供的代碼，紀錄只會存入該活動。</p>
        ) : (
          <Connection {...{ busy, url, setURL, remote, setRemote }} />
        )}
        <label>
          活動代碼
          <input
            required
            autoComplete="off"
            disabled={busy}
            value={code}
            placeholder="輸入研究者提供的代碼"
            maxLength={20}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
          />
        </label>
        {short || full ? (
          <p aria-live="polite">
            <strong className="tp-r-status">{edition(short ? 10 : 36)}</strong> 完成 5 題前測後開始遊戲。第{' '}
            {short ? '3、7' : '3、9、15、21、27、33'} 日需寫下決策理由。 遊戲後有兩次獨立任務、5
            題後測與反思。
          </p>
        ) : (
          <p>活動代碼會指定 10 日試玩版或 36 日完整版。{studyFlow}</p>
        )}
        <p>
          活動會分派教學方式，部分組別開放或要求完成小學堂。系統會保存作答、閱讀管道、課程與操作時間、交易選擇、決策理由和成果。請勿輸入姓名、學號或聯絡資料。保存期限與撤回方式請參閱主持人提供的說明。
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
function Counts({ data, general = false }: { data: Data; general?: boolean }) {
  const { people, actions, pairs } = collectionCounts(data)
  return (
    <div className="tp-r-stats tp-r-counts">
      <div>
        {general ? '已同步' : '參與者'}
        <b>
          {people} {general ? '局' : '人'}
        </b>
      </div>
      <div>
        主動行為<b>{actions} 筆</b>
      </div>
      <div>
        行為轉換<b>{pairs} 次</b>
      </div>
    </div>
  )
}
export function ResearchPanel({ roles, onClose }: Props) {
  const [url, setURL] = useState(defaultURL),
    [remote, setRemote] = useState(!!defaultURL())
  const [password, setPassword] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const [user, setUser] = useState<Researcher | null>(null)
  const first = !remote && !localReady()
  const cloud = webCloud()
  const hosted = !!cloud
  const here = hosted && location.origin === cloud
  useEffect(() => {
    if (!here) return
    let live = true
    setBusy(true)
    login(cloud, '')
      .then((u) => {
        if (live) setUser(u)
      })
      .catch(() => {})
      .finally(() => {
        if (live) setBusy(false)
      })
    return () => {
      live = false
    }
  }, [here, cloud])
  const logout = () => {
    if (here) {
      location.assign('/signout-with-chatgpt?return_to=%2F')
      return
    }
    void user?.logout().catch(() => {})
    setUser(null)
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
        <Workspace {...{ roles, user, logout, remote, hosted }} />
      </Frame>
    )
  return (
    <Frame title="研究者工作站" onClose={onClose}>
      <div className="tp-r-grid">
        <form
          className="tp-r-box"
          onSubmit={async (e) => {
            e.preventDefault()
            if (hosted) {
              location.assign(cloud + '/owner')
              return
            }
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
          <p>登入後可建立 10 日試玩版或 36 日完整版活動，取得參與者使用的活動代碼。</p>
          {hosted ? (
            <>
              <p>
                使用主持人的 ChatGPT
                帳號驗證身分，即可查看通用組和各活動紀錄。學生免登入，有代碼請從首頁「加入研究」。
              </p>
              <button className="tp-r-primary" type="submit" disabled={busy}>
                {busy ? '正在核對權限…' : '登入雲端研究後台'}
              </button>
            </>
          ) : (
            <>
              <Connection {...{ busy, url, setURL, remote, setRemote }} />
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
            </>
          )}
        </form>
        <section className="tp-r-box">
          <h2>本頁已載入的研究資料</h2>
          <Counts data={blank} />
          <p>尚未登入。登入後才能讀取活動紀錄，以上數字只代表本頁載入量。</p>
          <p>
            等待真人參與。加入活動後，同一位參與者在同一決策日完成相鄰的兩個主動操作，才會產生第一筆行為轉換。
          </p>
        </section>
      </div>
    </Frame>
  )
}

function Invitation({ code }: { code: string }) {
  const [copied, setCopied] = useState<boolean | null>(null)
  const cloud = webCloud() === location.origin
  const link =
    (cloud ? 'https://johnnylee830.github.io/tideport-market/' : location.origin + location.pathname) +
    '#join=' +
    encodeURIComponent(code)
  return (
    <div className="tp-r-invite">
      <div className="tp-r-row">
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(link)
              setCopied(true)
            } catch {
              setCopied(false)
            }
          }}
        >
          複製邀請連結
        </button>
        {copied !== null && <span role="status">{copied ? '已複製連結' : '請手動複製下方連結'}</span>}
      </div>
      {copied === false && (
        <input aria-label="邀請連結" readOnly value={link} onFocus={(e) => e.target.select()} />
      )}
      <small>
        {cloud
          ? '傳送上方活動代碼或邀請連結即可。學生在「加入研究」輸入代碼，回收位置已設定。'
          : '連結只會帶入活動代碼，請另附回收服務網址。localhost 僅限本機使用。'}
      </small>
    </div>
  )
}

function Workspace({
  roles,
  user,
  logout,
  remote,
  hosted,
}: Pick<Props, 'roles'> & { user: Researcher; logout: () => void; remote: boolean; hosted: boolean }) {
  const [configs, setConfigs] = useState<Config[]>([]),
    [code, setCode] = useState(''),
    [rawData, setData] = useState<Data>(blank)
  const [generalMode, modeSet] = useState<GeneralMode>('10')
  const general = code === 'GENERAL'
  const [policy, setPolicy] = useState<keyof typeof policyNames>('open')
  const policies = (Object.keys(policyNames) as (keyof typeof policyNames)[]).map((key) => ({
    key,
    records: general ? rawData.records.filter((r) => generalPolicy(r) === key) : [],
  }))
  const current = policies.find((p) => p.key === policy && p.records.length) || policies[0]
  const open = general && current.key === 'open'
  const data = general
    ? { ...rawData, records: current.records.filter((r) => r.activity.general === generalMode) }
    : rawData
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    [error, setError] = useState('')
  const [adding, setAdding] = useState(false),
    [tab, setTab] = useState(0)
  const [archives, setArchives] = useState<Config[]>([])
  const [studyDays, setStudyDays] = useState<StudyDays>(10),
    [editionFilter, setEditionFilter] = useState('all')
  const [design, setDesign] = useState<StudyDesign>('school')
  const [roleId, setRole] = useState(roles[0].id),
    [group, setGroup] = useState<Config['group']>('random'),
    [name, setName] = useState('')
  const seq = useRef(0)
  const newActivity = useRef<HTMLButtonElement>(null)
  const activity = configs.find((c) => c.code === code)
  const activeDays: StudyDays | undefined = general
    ? generalMode === '10'
      ? 10
      : 36
    : activity && studyDaysOf(activity)
  const dayLabel = generalMode === 'free' && general ? '自由遊玩' : edition(activeDays || 10)
  const activeDesign = activity ? designOf(activity) : 'school'
  const file =
    code + '-' + (general ? current.key + '-' + generalMode : activeDays + 'd') + '-' + activeDesign
  const { records, reviews, waiting } = data
  async function load(
    target?: string,
    action?: () => Promise<string | void>,
    success = '',
    filter = editionFilter,
  ) {
    const request = ++seq.current
    setBusy(true)
    setError('')
    setNotice('')
    try {
      // Only creation returns an activity code. Updates can return an empty JSON object.
      const response = await action?.()
      const createdCode = typeof response === 'string' ? response : undefined
      const list = await user.list()
      const all = list.filter((a) => a.version === VERSION)
      const nextFilter = createdCode || !all.some((a) => matchesEdition(a, filter)) ? 'all' : filter
      const choices = all.filter((a) => matchesEdition(a, nextFilter))
      const config = choices.find((a) => a.code === (createdCode || target)) ?? choices[0]
      const active = config?.code || ''
      const payload = config ? currentActivityData(config, await user.detail(active)) : blank
      if (seq.current !== request) return
      setConfigs(all)
      setEditionFilter(nextFilter)
      setArchives(list.filter((a) => a.version !== VERSION))
      setCode(active)
      if (active === 'GENERAL' && target !== 'GENERAL') {
        setPolicy('open')
        modeSet(
          (['10', '36', 'free'] as const).find((mode) =>
            payload.records.some((r) => r.activity.general === mode && generalPolicy(r) === 'open'),
          ) || '10',
        )
      }
      setData(payload)
      setAdding(!all.length)
      setNotice(success)
      if (createdCode) {
        setName('')
        setStudyDays(10)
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
  useLayoutEffect(() => {
    // Keep the choices in view when opening and the new activity code in view after submission.
    newActivity.current?.scrollIntoView({ block: adding ? 'start' : 'nearest' })
  }, [adding])
  const tabs = ['回收進度', '行為分析', '匿名盲評', '資料匯出', '學習成效']
  return (
    <>
      <div className="tp-r-row">
        <b className="tp-r-status">
          {hosted ? '雲端工作站 · 已登入' : remote ? '集中回收 · 已登入' : '本機試用 · 私人裝置'}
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
      {tab !== 2 && configs.length > 0 && (
        <div className="tp-r-row tp-r-toolbar">
          {new Set(configs.map(studyDaysOf)).size > 1 && (
            <select
              aria-label="版本篩選"
              value={editionFilter}
              disabled={busy}
              onChange={(e) => {
                setTab(0)
                void load(code, undefined, '', e.target.value)
              }}
            >
              <option value="all">全部版本</option>
              <option value="10">{edition(10)}</option>
              <option value="36">{edition(36)}</option>
            </select>
          )}
          <select
            aria-label="活動"
            value={code}
            disabled={busy}
            onChange={(e) => {
              if (tab !== 1 && tab !== 4) setTab(0)
              void load(e.target.value)
            }}
          >
            {configs
              .filter((a) => matchesEdition(a, editionFilter))
              .map((a) => (
                <option key={a.code} value={a.code}>
                  {a.code === 'GENERAL'
                    ? '通用組　／　無活動代碼'
                    : edition(studyDaysOf(a)) +
                      '　' +
                      a.name +
                      '　' +
                      a.code +
                      '　' +
                      designs[designOf(a)].title}
                </option>
              ))}
          </select>
          <button
            ref={newActivity}
            className={adding ? 'tp-r-create' : 'tp-r-create tp-r-primary'}
            disabled={busy}
            onClick={() => {
              setStudyDays(10)
              setGroup('random')
              setDesign('school')
              setAdding(!adding)
            }}
          >
            {adding ? '取消新增' : '＋ 建立活動'}
          </button>
        </div>
      )}
      {tab !== 2 && adding && (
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
                  studyDays,
                  design,
                  group,
                  name: name.trim(),
                  roleId,
                  version: VERSION,
                  created: new Date().toISOString(),
                  closed: false,
                }),
              remote
                ? '活動已建立，可將下方代碼或邀請連結提供給參與者。'
                : '本機活動已建立，請在同一個瀏覽器用下方代碼加入。',
            )
          }}
        >
          <h2>建立活動</h2>
          <fieldset className="tp-r-days" disabled={busy}>
            <legend>決策日數</legend>
            <div className="tp-r-options">
              {([10, 36] as const).map((days) => (
                <label key={days} className={studyDays === days ? 'is-selected' : undefined}>
                  <input
                    type="radio"
                    name="studyDays"
                    value={days}
                    aria-label={edition(days)}
                    checked={studyDays === days}
                    onChange={() => setStudyDays(days)}
                  />
                  <b>{edition(days)}</b>
                  {studyDays === days && <Check aria-hidden="true" />}
                </label>
              ))}
            </div>
            <p aria-live="polite">
              <strong className="tp-r-status">已選 {studyDays} 個決策日</strong>
              {' · '}第 {studyDays === 10 ? '3、7' : '3、9、15、21、27、33'} 日填寫決策理由。
            </p>
          </fieldset>
          <div className="tp-r-design">
            <label>
              研究設計
              <select
                value={design}
                onChange={(e) => {
                  setDesign(e.target.value as StudyDesign)
                  if (group === 'C') setGroup('random')
                }}
                disabled={busy}
              >
                {Object.entries(designs).map(([id, plan]) => (
                  <option key={id} value={id}>
                    {plan.title}
                  </option>
                ))}
              </select>
            </label>
            <p aria-live="polite">{designs[design].description}</p>
          </div>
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
              分派方式
              <select value={group} onChange={(e) => setGroup(e.target.value as Config['group'])}>
                <option value="random">
                  {design === 'threeArm' ? '隨機分派 A、B 或 C' : '隨機分派 A 或 B'}
                </option>
                <option value="A">指定 A 組 · {designs[design].A}</option>
                <option value="B">指定 B 組 · {designs[design].B}</option>
                {design === 'threeArm' && <option value="C">指定 C 組 · {designs[design].C}</option>}
              </select>
            </label>
          </div>
          <p>兩版都涵蓋六章，包含 5 題前測、2 次獨立任務、5 題後測及反思。</p>
          <p>
            {VERSION}　建立後固定天數、角色、研究設計與分派方式。
            {hosted ? '隨機分派會從目前人數最少的組別中抽籤。' : '隨機分派時，各組機率相同。'}
          </p>
          <button className="tp-r-primary" disabled={busy || !name.trim()}>
            產生活動代碼
          </button>
        </form>
      )}
      {adding && !activity && !error && !busy && (
        <section className="tp-r-box">
          <h2>等待真人參與</h2>
          <Counts data={blank} />
          <p>本期尚未建立活動。建立代碼後，請參與者從「加入研究」進入。</p>
        </section>
      )}
      {activity && activeDays && (
        <>
          {general ? (
            <section className="tp-r-box tp-r-activity">
              <div className="tp-r-row">
                <strong>通用組</strong>
                <b>無代碼 · 共 {rawData.records.length} 局</b>
              </div>
              <p>
                通用組不分組，所有人都能自由使用小學堂、決策示範與思考題。每局使用獨立代號，各模式分開統計。
              </p>
              {policies.some((p) => p.key !== 'open' && p.records.length > 0) && (
                <>
                  <div className="tp-r-row">
                    {policies.map(
                      ({ key, records }) =>
                        (key === 'open' || records.length > 0) && (
                          <button
                            key={key}
                            aria-pressed={current.key === key}
                            onClick={() => {
                              setPolicy(key)
                              modeSet(records[0]?.activity.general ?? '10')
                            }}
                          >
                            {policyNames[key]}　{records.length} 局
                          </button>
                        ),
                    )}
                  </div>
                  <small>
                    舊版紀錄單獨統計。跨版本續玩保留原分組，續玩後開放全部內容，不適合用於比較組別效果。
                  </small>
                </>
              )}
              <div className="tp-r-row">
                {(['10', '36', 'free'] as const).map((m) => (
                  <button key={m} aria-pressed={generalMode === m} onClick={() => modeSet(m)}>
                    {m === 'free' ? '自由遊玩' : m + ' 日'}　
                    {current.records.filter((r) => r.activity.general === m).length} 局
                  </button>
                ))}
              </div>
            </section>
          ) : (
            tab !== 2 && (
              <section className="tp-r-box tp-r-activity">
                <div className="tp-r-row">
                  <strong>{activity.code}</strong>
                  <b className="tp-r-status">{edition(activeDays)}</b>
                  <b>{activity.closed ? '停止加入' : '開放加入'}</b>
                  <button
                    disabled={busy}
                    onClick={() => load(code, () => user.close(code, !activity.closed))}
                  >
                    {activity.closed ? '重新開放' : '停止新加入'}
                  </button>
                </div>
                <small>
                  {roles.find((r) => r.id === activity.roleId)?.name}　／　
                  {activity.group === 'random' ? '隨機分派' : activity.group + ' 組'}　／　
                  {activity.version}
                </small>
                <p>
                  {designs[activeDesign].title}　·　A {designs[activeDesign].A}　／　B{' '}
                  {designs[activeDesign].B}
                  {activeDesign === 'threeArm' && '　／　C ' + designs[activeDesign].C}
                </p>
                {remote && !activity.closed && <Invitation key={code} code={code} />}
              </section>
            )
          )}
          <div className="tp-r-row tp-r-tabs">
            {tabs.map((t, i) =>
              general && i === 2 ? null : (
                <button key={t} aria-pressed={tab === i} onClick={() => setTab(i)}>
                  {t}
                </button>
              ),
            )}
          </div>
          {tab === 0 && (
            <Progress
              key={file}
              {...{ data, busy, general }}
              remove={(id) => load(code, () => user.withdraw(code, id), '已移除此參與者的回收紀錄。')}
            />
          )}
          {tab === 1 && (
            <Patterns
              key={file}
              free={general && generalMode === 'free'}
              policy={general ? current.key : undefined}
              {...{ records, code }}
              design={activeDesign}
              studyDays={activeDays}
            />
          )}
          {tab === 4 && <StudyMetrics key={code} data={data} design={activeDesign} />}
          {tab === 2 && (
            <Blind
              key={code}
              {...{ records, reviews, busy }}
              save={(r) => load(code, () => user.review(code, r), '已儲存評閱。')}
            />
          )}
          {tab === 3 && !records.length && <p>尚未收到參與者紀錄，收到資料後即可匯出。</p>}
          {tab === 3 && records.length > 0 && (
            <div className="tp-r-box">
              <h2>
                匯出{general ? '通用組' : '此活動'}紀錄　{dayLabel}
              </h2>
              <p>
                含 {records.length} 份已收到的紀錄、{waiting.length} 名尚未送達及 {reviews.length}{' '}
                份評閱。CSV 使用 UTF-8。
                {general ? '不含手記與反思文字。' : '完整 JSON 包含原始作答，請存放於受控位置。'}
              </p>
              <div className="tp-r-row">
                {Object.entries({
                  participants: '參與者',
                  events: '行為事件',
                  decisions: '交易決策',
                  responses: '測驗與理由',
                  reviews: '評閱分數',
                  groups: open ? '通用組統計' : '組別統計',
                  lessons: '主題彙整',
                  visits: '學堂使用',
                  sources: '閱讀管道',
                  revisions: '委託修改',
                } as const).map(([key, label]) =>
                  general && ['reviews', 'responses'].includes(key) ? null : (
                    <button
                      key={key}
                      onClick={() =>
                        download(
                          file + '-' + key + '.csv',
                          exportRows(data)[key as keyof ReturnType<typeof exportRows>],
                        )
                      }
                    >
                      <Download />
                      {label} CSV
                    </button>
                  ),
                )}
                <button
                  onClick={() =>
                    download(
                      file + '-archive.json',
                      JSON.stringify(
                        {
                          schema: 2,
                          exported: new Date().toISOString(),
                          activity: {
                            ...activity,
                            studyDays: general && generalMode === 'free' ? null : activeDays,
                            design: activeDesign,
                            ...(general
                              ? {
                                  general: generalMode,
                                  policy: current.key,
                                  group: open ? 'open' : 'random',
                                }
                              : {}),
                          },
                          ...data,
                        },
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
              <p>行為分析頁可依章節與連續操作合併方式下載轉換矩陣、SVG 和 GSEQ SDS。</p>
            </div>
          )}
        </>
      )}
      {tab !== 2 && archives.length > 0 && (
        <details className="tp-r-box">
          <summary>舊版活動封存檔</summary>
          <p>舊版紀錄獨立保存，僅開放原始檔下載，不列入本期統計。</p>
          {archives.map((a) => (
            <p key={a.code}>
              {a.name}　{a.version}　
              <button
                disabled={busy}
                onClick={async () => {
                  setBusy(true)
                  try {
                    const archived = await user.detail(a.code)
                    download(
                      a.code + '-archive.json',
                      JSON.stringify(
                        { schema: 1, exported: new Date().toISOString(), activity: a, ...archived },
                        null,
                        2,
                      ),
                    )
                  } catch (e) {
                    setError(message(e))
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                <Download /> 下載封存 JSON
              </button>
            </p>
          ))}
        </details>
      )}
      {busy && <p role="status">處理中…</p>}
    </>
  )
}
function nextStep(record: StudyRecord) {
  if (record.completed) return '—'
  if (record.activity.general) return '遊玩中'
  if (!record.pre.length) return '前測'
  if (record.decisions.length < studyDaysOf(record.activity))
    return '第 ' + (record.decisions.length + 1) + ' 日決策'
  if (record.transfer.length < 2) return '獨立任務'
  if (!record.post.length) return '後測'
  return '反思'
}
function medianDuration(completed: StudyRecord[]) {
  const elapsed = completed
    .map(elapsedSeconds)
    .filter((seconds) => seconds !== null)
    .sort((a, b) => a - b)
  if (!elapsed.length) return null
  const mid = Math.floor(elapsed.length / 2)
  const seconds = Math.round(elapsed.length % 2 ? elapsed[mid] : (elapsed[mid - 1] + elapsed[mid]) / 2)
  return Math.floor(seconds / 60) + ' 分 ' + (seconds % 60) + ' 秒'
}
function Progress({
  data: { records, reviews, waiting },
  remove,
  busy,
  general,
}: {
  general: boolean
  data: Data
  remove: (id: string) => void
  busy: boolean
}) {
  const [inspect, setInspect] = useState('')
  const selected = records.find((r) => r.id === inspect)
  const completed = records.filter((r) => r.completed)
  const total = records.length + waiting.length
  const duration = medianDuration(completed)
  const withdraw = (id: string) => (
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
      <Counts data={{ records, reviews, waiting }} general={general} />
      <p>
        {general ? '完成 ' + completed.length + ' 局' : '完成遊戲 ' + completed.length + ' 人'}
        　·　待首筆同步 {waiting.length} 人　·　已交評閱 {reviews.length} 份
      </p>
      <div className="tp-r-box">
        <h3>參與進度</h3>
        {records.length > 0 && (
          <div className="tp-r-completion">
            <div className="tp-r-row">
              <b>
                完成率 {((completed.length / total) * 100).toFixed(1)}%（{completed.length}/{total}{' '}
                {general ? '局' : '人'}）
              </b>
              {duration && <b>完成時間中位數 {duration}</b>}
            </div>
            <small>
              {general
                ? '通用組按已同步的遊戲局數統計。'
                : '完成率以本活動所有已加入者為分母，含待同步者。'}
              {duration && !general && '時間取已完成者從加入到完成反思的間隔，包含閒置與離線時間。'}
            </small>
          </div>
        )}
        {!records.length ? (
          <p>等待真人操作紀錄。學生加入活動後，請按「重新整理」查收。</p>
        ) : (
          <div className="tp-r-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    '參與代號',
                    general ? '開局條件' : '組別',
                    '決策日',
                    '下一步',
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
                    <td>{r.activity.group === 'open' ? '全面開放' : r.activity.group}</td>
                    <td>
                      {r.activity.general === 'free'
                        ? r.decisions.length + ' 次'
                        : r.decisions.length + '/' + studyDaysOf(r.activity)}
                    </td>
                    <td>{nextStep(r)}</td>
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
