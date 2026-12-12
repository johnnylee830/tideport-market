import { useState } from 'react'
import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  CalendarDays,
  Check,
  ChevronRight,
  CircleAlert,
  Coins,
  Landmark,
  NotebookTabs,
  PiggyBank,
  ReceiptText,
  Scale,
  ShieldCheck,
  Tickets,
  Trash2,
  Wallet,
} from 'lucide-react'
import type { Day, Log, Role, Sym, Order } from '../contracts'
import {
  cancel,
  cashSchedule,
  cents,
  forecast,
  fundValue,
  heldForOrders,
  money,
  overview,
  payoff,
  plan,
  rates,
  sharesText,
  term,
  terms,
  title,
  transact,
  type Instrument,
  type Ledger,
  type Operation,
  type Outcome,
} from './engine'
import './finance.css'

type Shared = { ledger: Ledger; day: Day; log: Log; onChange: (l: Ledger) => void }
type OrderProps = Shared & { sym: Sym }
const pct = (n: number) => Number((n * 100).toFixed(2)) + '%'
const readAmount = (s: string) => (/^\d+(?:\.\d*)?$/.test(s.trim()) ? Number(s) : NaN)
const decimalInput = (n: number) => n.toFixed(8).replace(/\.?0+$/, '')
const badges = ['25%', '50%', '75%', '全部']
function Notice({ status }: { status?: Pick<Outcome, 'ok' | 'message'> }) {
  return status ? (
    <div className={'tf-notice ' + (status.ok ? 'tf-good' : 'tf-warn')} role="status">
      {status.ok ? <Check size={16} /> : <CircleAlert size={16} />}
      <span>{status.message}</span>
    </div>
  ) : null
}

export function OrderTicket(props: OrderProps) {
  return <Ticket key={props.day.date + props.sym} {...props} />
}

function Ticket({ ledger: l, day, log, onChange, sym }: OrderProps) {
  const old = l.orders.find((o) => o.sym === sym)
  const [side, setSide] = useState<Order['side']>(old?.side ?? 'buy')
  const [value, setValue] = useState(old ? decimalInput(old.value) : '')
  const [feedback, setFeedback] = useState<Pick<Outcome, 'ok' | 'message'>>()
  const buy = side === 'buy'
  const pos = l.positions[sym]
  const px = day.close[sym]
  const amount = readAmount(value)
  const max = buy ? cents(l.cash - heldForOrders(l, sym)) : pos.shares
  const next = plan(l, { sym, side, value: amount })
  const preview = forecast(next.ok ? next.ledger : cancel(l, sym), day.close)
  const estimate = buy ? sharesText(amount / px) + ' 股' : money(amount * px)
  const hasChanged = old?.side !== side || amount !== old?.value
  const update = (s: string) => {
    setValue(s)
    setFeedback(undefined)
  }
  function save() {
    if (!next.ok || !hasChanged) return
    log(
      l.orders.length ? 'V' : 'P',
      old ? '修改委託' : '擬定委託',
      JSON.stringify({ before: old, after: { sym, side, value: amount } }),
    )
    onChange(next.ledger)
    setFeedback(next)
  }
  function remove() {
    log('V', '取消委託', JSON.stringify(old))
    onChange(cancel(l, sym))
    setValue('')
    setFeedback({ ok: true, message: '已取消這筆委託。' })
  }
  return (
    <form
      className="tf-root tf-ticket"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <div className="tf-switch">
        <button
          type="button"
          aria-pressed={buy}
          onClick={() => {
            setSide('buy')
            update(old?.side === 'buy' ? decimalInput(old.value) : '')
          }}
        >
          <ArrowDownRight size={17} />
          買進
        </button>
        <button
          type="button"
          aria-pressed={!buy}
          onClick={() => {
            setSide('sell')
            update(old?.side === 'sell' ? decimalInput(old.value) : '')
          }}
        >
          <ArrowUpRight size={17} />
          賣出
        </button>
      </div>
      <div className="tf-row tf-small">
        <span>{buy ? '可用現金' : '可賣股數'}</span>
        <b>{buy ? money(max) : sharesText(max) + ' 股'}</b>
      </div>
      <label className="tf-input">
        <span>{buy ? '金額' : '股數'}</span>
        <input
          inputMode="decimal"
          maxLength={20}
          aria-label={buy ? '買進金額' : '賣出股數'}
          placeholder={buy ? '0.00' : '0'}
          value={value}
          onChange={(e) => update(e.target.value)}
        />
        <span>{buy ? 'USD' : '股'}</span>
      </label>
      <div className="tf-parts">
        {badges.map((s, i) => (
          <button
            type="button"
            key={s}
            disabled={!max}
            onClick={() => {
              const v = (max * (i + 1)) / 4
              update(buy ? String(cents(v)) : decimalInput(v))
            }}
          >
            {s}
          </button>
        ))}
      </div>
      <div className="tf-preview">
        <div className="tf-row">
          <span>{buy ? '估計買進' : '估計收回'}</span>
          <b>{next.ok ? estimate : '—'}</b>
        </div>
        <div className="tf-row">
          <span>整批成交後現金</span>
          <b>{money(preview.cash)}</b>
        </div>
        {preview.needed > 0 && (
          <div className="tf-row">
            <span>扣除預留後</span>
            <b className={preview.buffer < 0 ? 'tf-warn' : 'tf-good'}>{money(preview.buffer)}</b>
          </div>
        )}
      </div>
      {value && !next.ok ? (
        <Notice status={next} />
      ) : buy && next.ok && preview.buffer < 0 ? (
        <Notice status={{ ok: false, message: '現金可能不足以支應下筆支出、負債與預備金。' }} />
      ) : !buy && !max ? (
        <p className="tf-muted">你還沒有持有這檔商品。</p>
      ) : null}
      <button type="submit" className="tf-primary" disabled={!next.ok || !hasChanged}>
        <Tickets size={17} />
        {old ? (hasChanged ? '更新委託' : '已存入委託') : '加入委託'}
      </button>
      {old && (
        <button className="tf-delete" type="button" onClick={remove}>
          <Trash2 size={14} />
          取消{old.side === 'buy' ? '買入 ' + money(old.value) : '賣出 ' + sharesText(old.value) + ' 股'}
        </button>
      )}
      <Notice status={feedback} />
      <p className="tf-muted">
        依收盤價試算。確認過夜後，於 {day.settleDate} 開盤成交。模擬交易免稅費，不計股息。
      </p>
    </form>
  )
}

function Bank({ ledger: l, day, onChange, log }: Shared) {
  const [kind, setKind] = useState<Instrument>('deposit')
  const [raw, setRaw] = useState('1000')
  const [feedback, setFeedback] = useState<Pick<Outcome, 'ok' | 'message'>>()
  const [confirm, setConfirm] = useState<{ op: Operation; label: string }>()
  const o = overview(l, day.close)
  const limit = kind === 'loan' ? cents(l.initial * 0.25) : o.available
  const amount = readAmount(raw)
  const valid = amount >= 100 && amount <= limit && cents(amount) === amount
  const c = terms(kind, l.date, valid ? amount : 0)
  const total = payoff(c)
  const debt = l.loan
  const borrowing = kind === 'loan'
  const bankRates = rates(l.date)
  const benefits =
    kind === 'deposit'
      ? '提前解約只退本金。'
      : kind === 'bond'
        ? '到期一次給付。提前賣出按當日模擬利率折價，可能低於本金。'
        : '到期自動扣款。提前結清按日計息，欠款會列入負債。'
  function apply(op: Operation) {
    const r = transact(l, day.close, op)
    if (r.ok) {
      log('O', '銀行交易', JSON.stringify({ op, date: l.date, after: r.ledger.cash }))
      onChange(r.ledger)
    }
    setFeedback(r)
    setConfirm(undefined)
  }
  function edit(value: string) {
    setRaw(value)
    setFeedback(undefined)
    setConfirm(undefined)
  }
  return (
    <section className="tf-card">
      <header>
        <Landmark size={19} />
        潮港銀行 <span>模擬合約</span>
      </header>
      <div className="tf-card-body">
        <div className="tf-choices">
          {(['deposit', 'bond', 'loan'] as const).map((k, i) => {
            const Icon = [PiggyBank, ReceiptText, Banknote][i]
            return (
              <button
                key={k}
                type="button"
                aria-pressed={kind === k}
                onClick={() => {
                  setKind(k)
                  edit('1000')
                }}
              >
                <Icon size={19} />
                <span>{title[k]}</span>
                <b>{pct(bankRates[k])}</b>
              </button>
            )
          })}
        </div>
        <div className="tf-row tf-small">
          <span>{term[kind]} 天 · 年利率</span>
          <b>
            {borrowing ? '借款上限' : '可用現金'} {money(limit)}
          </b>
        </div>
        {borrowing && debt ? (
          <Notice status={{ ok: false, message: '請先結清現有貸款，再申請下一筆。' }} />
        ) : (
          <>
            <label className="tf-input">
              <span>{borrowing ? '借款額' : '投入額'}</span>
              <input
                aria-label={title[kind] + '金額'}
                inputMode="decimal"
                value={raw}
                maxLength={13}
                onChange={(e) => edit(e.target.value)}
              />
              <span>USD</span>
            </label>
            <div className="tf-parts">
              {[100, 500, 1000, limit].map((n, i) => (
                <button
                  type="button"
                  key={i}
                  disabled={n < 100 || n > limit}
                  onClick={() => edit(String(n))}
                >
                  {i === 3 ? '上限' : n}
                </button>
              ))}
            </div>
            <div className="tf-preview">
              <div className="tf-row">
                <span>到期日</span>
                <b>{c.due}</b>
              </div>
              <div className="tf-row">
                <span>{borrowing ? '應付利息' : '到期利息'}</span>
                <b>{valid ? money(total - amount) : '—'}</b>
              </div>
              <div className="tf-row">
                <span>{borrowing ? '到期應還' : '到期領回'}</span>
                <b className={borrowing ? 'tf-warn' : 'tf-good'}>{valid ? money(total) : '—'}</b>
              </div>
            </div>
            <p className="tf-muted">單筆至少 $100，依 365 天單利計算。{benefits}</p>
            {!valid && raw && (
              <Notice status={{ ok: false, message: '請輸入限額內的金額，最多兩位小數。' }} />
            )}
            <button
              className="tf-primary"
              type="button"
              disabled={!valid}
              onClick={() => {
                const op = { type: kind, amount }
                setFeedback(undefined)
                if (borrowing)
                  setConfirm({
                    op,
                    label: '現在借入 ' + money(amount) + '，' + c.due + ' 須還 ' + money(total),
                  })
                else apply(op)
              }}
            >
              {kind === 'deposit' ? '存入定存' : kind === 'bond' ? '購入公債' : '申請貸款'}
              <ChevronRight size={16} />
            </button>
          </>
        )}
        {(l.funds.length > 0 || debt) && (
          <div className="tf-contracts">
            <strong>持有合約</strong>
            {l.funds.map((f) => (
              <div className="tf-row tf-item" key={f.id}>
                <div>
                  <b>
                    {title[f.kind]} · {money(f.principal)}
                  </b>
                  <small>
                    {f.due} 領回 {money(payoff(f))}
                  </small>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setFeedback(undefined)
                    setConfirm({
                      op: { type: 'redeem', id: f.id },
                      label:
                        '現在' +
                        (f.kind === 'deposit' ? '解約' : '賣出') +
                        '領回 ' +
                        money(fundValue(f, l.date)) +
                        '，到期可領 ' +
                        money(payoff(f)),
                    })
                  }}
                >
                  {f.kind === 'deposit' ? '解約' : '賣出'}
                </button>
              </div>
            ))}
            {debt && (
              <div className="tf-row tf-item">
                <div>
                  <b className="tf-warn">待還貸款 · {money(o.debt)}</b>
                  <small>
                    {debt.due <= l.date ? '已逾期，待補款' : debt.due + ' 應還 ' + money(payoff(debt))}
                  </small>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setFeedback(undefined)
                    setConfirm({
                      op: { type: 'repay' },
                      label: '從可用現金償還貸款 ' + money(Math.min(o.available, o.debt)),
                    })
                  }}
                  disabled={o.available <= 0 || (l.date < debt.due && o.available < o.debt)}
                >
                  還款
                </button>
              </div>
            )}
          </div>
        )}
        {confirm && (
          <div className="tf-confirm">
            <strong>{confirm.label}</strong>
            <div className="tf-row">
              <button type="button" onClick={() => setConfirm(undefined)}>
                先不要
              </button>
              <button type="button" className="tf-primary" onClick={() => apply(confirm.op)}>
                確認辦理
              </button>
            </div>
          </div>
        )}
        <Notice status={feedback} />
      </div>
    </section>
  )
}

function CalendarPreview({ ledger: l, day, log }: Shared) {
  const [visible, setVisible] = useState(false)
  const rows = cashSchedule(l, day.close, day.settleDate)
  if (!rows.length) return null
  const max = Math.max(1, ...rows.map((row) => Math.abs(row.balance)))
  const first = rows.find((row) => row.shortfall > 0)
  return (
    <>
      <button
        type="button"
        className="tf-projection-button"
        aria-expanded={visible}
        onClick={() => {
          if (!visible)
            log(
              'R',
              '未來收支試算',
              JSON.stringify({
                reserve: l.reserve,
                firstGap: first?.date ?? null,
                needed: first?.shortfall ?? 0,
              }),
            )
          setVisible(!visible)
        }}
      >
        <CalendarDays size={17} />
        {visible ? '收起收支預演' : '預演未來收支'}
      </button>
      {visible && (
        <div className="tf-preview">
          <strong className={first ? 'tf-warn' : 'tf-good'}>
            {first
              ? first.date + ' 起，距離預備目標尚差 ' + money(first.shortfall)
              : '按目前安排，每次扣款後都能保留預備金。'}
          </strong>
          {rows.map((row) => (
            <div key={row.date} className="tf-projection">
              <div className="tf-row">
                <span>{row.date}</span>
                <b className={row.shortfall ? 'tf-warn' : 'tf-good'}>{money(row.balance)}</b>
              </div>
              <div className="tf-track">
                <div
                  style={{
                    width: (100 * Math.abs(row.balance)) / max + '%',
                    backgroundColor: row.balance < 0 ? '#ef8e81' : row.shortfall ? '#ffc36d' : '#6ef1cd',
                  }}
                />
              </div>
              <small>
                {row.events.join('、')} {row.delta > 0 ? '+' : ''}
                {money(row.delta)}
              </small>
            </div>
          ))}
          <p className="tf-muted">
            以目前收盤價預估所有委託成交，假設合約到期、欠款今天補繳。橫條為每個日期的現金餘額，負數表示資金缺口，不會自動借款。
          </p>
        </div>
      )}
    </>
  )
}

function Budget({ ledger: l, day, onChange, log, role }: Shared & { role: Role }) {
  const [raw, setRaw] = useState(String(l.reserve))
  const [feedback, setFeedback] = useState<Pick<Outcome, 'ok' | 'message'>>()
  const o = overview(l, day.close)
  const p = forecast(l, day.close)
  const reserve = readAmount(raw)
  const valid = Number.isFinite(reserve) && reserve >= 0 && reserve === cents(reserve)
  const buffer = cents(p.buffer + l.reserve - (valid ? reserve : l.reserve))
  function change(op: Operation) {
    const r = transact(l, day.close, op)
    if (r.ok) {
      log('O', op.type === 'reserve' ? '設定預備金' : '補繳支出', JSON.stringify(op))
      onChange(r.ledger)
    }
    setFeedback(r)
  }
  return (
    <section className="tf-card">
      <header>
        <CalendarDays size={19} />
        資金日曆<span>{role.name}</span>
      </header>
      <div className="tf-card-body">
        <div className="tf-goals">
          {l.bills.length === 0 && <p className="tf-muted">本段旅程沒有預定支出，可自訂現金預備目標。</p>}
          {l.bills.map((b, i) => (
            <div
              key={i}
              className={'tf-goal ' + (b === p.next ? 'tf-near' : b.paid === b.amount ? 'tf-paid' : '')}
            >
              <div>
                <b>{b.title}</b>
                <small>
                  {b.date} ·{' '}
                  {b.paid === b.amount
                    ? b.late
                      ? '已補繳'
                      : '準時完成'
                    : b.late
                      ? '逾期待補'
                      : b === p.next
                        ? '下筆扣款'
                        : '預定支出'}
                </small>
              </div>
              <strong>{money(b.late && b.paid < b.amount ? b.amount - b.paid : b.amount)}</strong>
            </div>
          ))}
        </div>
        {o.arrears > 0 && (
          <button
            type="button"
            className="tf-delete"
            disabled={!o.available}
            onClick={() => change({ type: 'clear' })}
          >
            補繳欠款 {money(Math.min(o.available, o.arrears))}
          </button>
        )}
        <p className="tf-muted">到期自動從現金扣款。差額列為待補，股票和合約不會自動賣出。</p>
        <div className="tf-row tf-divider">
          <b>
            <ShieldCheck size={16} />
            現金預備目標
          </b>
          <span>{money(l.reserve)}</span>
        </div>
        <div className="tf-flex">
          <label className="tf-input">
            <span>$</span>
            <input
              aria-label="現金預備目標"
              value={raw}
              inputMode="decimal"
              maxLength={12}
              onChange={(e) => {
                setRaw(e.target.value)
                setFeedback(undefined)
              }}
            />
          </label>
          <button
            type="button"
            disabled={!valid || reserve === l.reserve}
            onClick={() => change({ type: 'reserve', amount: reserve })}
          >
            設定
          </button>
        </div>
        <div className="tf-preview">
          <div className="tf-row">
            <span>委託後估計現金</span>
            <b>{money(p.cash)}</b>
          </div>
          <div className="tf-row">
            <span>下筆支出、負債與待補</span>
            <b>{money(p.needed - l.reserve)}</b>
          </div>
          <div className="tf-row">
            <span>{buffer < 0 ? '扣預備金後缺口' : '扣預備金後餘裕'}</span>
            <b className={buffer < 0 ? 'tf-warn' : 'tf-good'}>{money(buffer)}</b>
          </div>
        </div>
        <p className="tf-muted">目標只提醒，不凍結資金。依收盤估值，不計未到期合約、未來利息與價格跳空。</p>
        <Notice status={feedback} />
        <CalendarPreview ledger={l} day={day} log={log} onChange={onChange} />
      </div>
    </section>
  )
}

function StressTest({ ledger: l, day, log }: Shared) {
  const [drop, setDrop] = useState(20)
  const [tested, setTested] = useState('')
  const p = forecast(l, day.close)
  const o = overview(l, day.close)
  const key = [l.date, p.stocks, p.cash, o.worth, drop].join('/')
  const loss = cents((p.stocks * drop) / 100)
  return (
    <section className="tf-card">
      <header>
        <Scale size={19} />
        風險試算<span>假設情境</span>
      </header>
      <div className="tf-card-body">
        <p className="tf-muted">
          若所有委託以今天收盤價成交，再遇到股票與 ETF 同步下跌，帳戶會有什麼變化？
        </p>
        <div className="tf-row">
          <span>假設跌幅</span>
          <strong className="tf-warn">−{drop}%</strong>
        </div>
        <input
          type="range"
          min="5"
          max="50"
          step="5"
          value={drop}
          aria-label="假設跌幅"
          onChange={(e) => setDrop(Number(e.target.value))}
        />
        <button
          type="button"
          className="tf-primary"
          disabled={tested === key}
          onClick={() => {
            log('R', '持股壓力試算', JSON.stringify({ drop, stocks: p.stocks, loss }))
            setTested(key)
          }}
        >
          {tested === key ? '已完成試算' : '計算跌幅影響'}
        </button>
        {tested === key && (
          <div role="status" className="tf-preview">
            <div className="tf-row">
              <span>預估市場損失</span>
              <strong className="tf-warn">{money(loss)}</strong>
            </div>
            <div className="tf-row">
              <span>衝擊後帳戶淨值</span>
              <b>{money(o.worth - loss)}</b>
            </div>
            <div className="tf-row">
              <span>仍持有的現金</span>
              <b>{money(p.cash)}</b>
            </div>
            <p className="tf-muted">
              {p.stocks === 0
                ? '目前沒有市場部位。可以先回交易頁擬單再來試算。'
                : '比較不賣股票時，現金是否足以應付下筆支出。'}
            </p>
          </div>
        )}
      </div>
    </section>
  )
}

export function FinancePanel(props: Shared & { role: Role }) {
  const { ledger: l, day } = props
  const o = overview(l, day.close)
  return (
    <div className="tf-root tf-page" key={day.date}>
      <div className="tf-overview">
        {[
          { name: '可用現金', value: o.available, Icon: Wallet },
          { name: '定存與公債', value: o.deposits + o.bonds, Icon: Landmark },
          { name: '負債與待補', value: o.debt + o.arrears, Icon: ReceiptText },
          { name: '帳戶淨值', value: o.worth, Icon: Coins },
        ].map(({ name, value, Icon }) => (
          <div key={name}>
            <span>
              <Icon size={16} />
              {name}
            </span>
            <b>{money(value)}</b>
          </div>
        ))}
      </div>
      <div className="tf-columns">
        <div className="tf-stack">
          <Budget {...props} />
          <StressTest {...props} />
        </div>
        <div className="tf-stack">
          <Bank {...props} />
          <section className="tf-card">
            <header>
              <NotebookTabs size={19} />
              現金簿<span>美元 · {l.entries.length} 筆</span>
            </header>
            <div className="tf-card-body tf-scroll">
              {l.entries
                .slice()
                .reverse()
                .map((e, i) => (
                  <div className="tf-item tf-row" key={i}>
                    <div>
                      {e.description}
                      <small>{e.date}</small>
                    </div>
                    <b className={e.amount < 0 ? 'tf-warn' : 'tf-good'}>
                      {e.amount > 0 ? '+' : ''}
                      {money(e.amount)}
                    </b>
                  </div>
                ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
