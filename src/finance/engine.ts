import { symbols, type Account, type Day, type Order, type Prices, type Role, type Sym } from '../contracts'

export type Instrument = 'deposit' | 'bond' | 'loan'
export type Contract = { principal: number; start: string; due: string; rate: number }
export type Fund = Contract & { kind: 'deposit' | 'bond'; id: number }
export type Loan = Contract & { repaid: number }
export type Bill = Role['bills'][number] & { paid: number; late: boolean }
type CoverReason = 'forced' | 'final'
export type Ledger = Account & {
  date: string
  initial: number
  realized: number
  interest: number
  shortDebt?: number // pre-1.3 saves have no unpaid cover costs
  reserve: number
  bills: Bill[]
  history: { date: string; value: number }[]
  entries: { date: string; description: string; amount: number }[]
  funds: Fund[]
  loan: Loan | null
  trades: {
    date: string
    order: Order
    shares: number
    price: number
    amount: number
    pnl: number
    reason?: CoverReason
  }[]
}
export type Operation =
  | { type: Instrument | 'reserve'; amount: number }
  | { type: 'redeem'; id: number }
  | { type: 'repay' | 'clear' }
export type Outcome = { ok: boolean; message: string; ledger: Ledger }

export const term = { deposit: 90, bond: 365, loan: 180 }
export const title = { deposit: '定期存款', bond: '一年期公債', loan: '短期貸款' }
export const cents = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
const units = (q: number) => Math.round(q * 1e8) / 1e8
const dayMs = 86400000
const elapsed = (from: string, to: string) => Math.max(0, (Date.parse(to) - Date.parse(from)) / dayMs)
export const after = (date: string, days: number) =>
  new Date(Date.parse(date) + dayMs * days).toISOString().slice(0, 10)
export const money = (n: number) =>
  (n < 0 ? '−' : '') +
  '$' +
  Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const sharesText = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 8 })
// Imported quotes may carry fractions of a cent. Never show a different
// execution price just because balances are denominated in cents.
export const priceText = (n: number) =>
  '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 15 })
export const sideName = { buy: '買進', sell: '賣出', short: '放空', cover: '回補' }
export const byAmount = (side: Order['side']) => side === 'buy' || side === 'short'
// Scenario rules, not real-world brokerage or exchange requirements.
export const shortLimit = (l: Ledger) => cents(l.initial * 0.25)
export const coverPrice = (cost: number) => Number((cost * 1.5).toPrecision(14))
type Position = Account['positions'][Sym]
const basis = (p: Position) => cents(Math.abs(p.shares) * p.cost)
export const positionGain = (p: Position, price: number) =>
  p.shares ? cents(Math.sign(p.shares) * (cents(Math.abs(p.shares) * price) - basis(p))) : 0
const marginOf = (l: Account) =>
  cents(symbols.reduce((s, k) => s + (l.positions[k].shares < 0 ? basis(l.positions[k]) : 0), 0))

export function quoteOrder(order: Order, prices: Prices) {
  const { sym, value, side } = order
  const price = prices[sym]
  const shares = byAmount(side) ? units(value / price) : value
  const amount = byAmount(side) ? value : cents(shares * price)
  return { price, shares, amount }
}
export function orderText(order: Order, prices: Prices) {
  const { price, shares, amount } = quoteOrder(order, prices)
  return (
    sideName[order.side] +
    ' ' +
    money(amount) +
    '（' +
    sharesText(shares) +
    ' 股 × ' +
    priceText(price) +
    '）' +
    (order.side === 'short' ? '，另鎖擔保 ' + money(amount) : '')
  )
}

// Scenario rates are teaching parameters. Contract rates are fixed once booked.
export function rates(date: string) {
  const base =
    date < '2020-03-16' ? 0.015 : date < '2022-03-17' ? 0.005 : date < '2023-01-01' ? 0.02 : 0.035
  return { deposit: base, bond: base + 0.015, loan: base + 0.055 }
}

export function terms(kind: Instrument, date: string, amount: number): Contract {
  return { principal: amount, start: date, due: after(date, term[kind]), rate: rates(date)[kind] }
}
export function payoff(c: Contract, at = c.due) {
  return cents(c.principal * (1 + (c.rate * elapsed(c.start, at > c.due ? c.due : at)) / 365))
}
export function fundValue(f: Fund, date: string) {
  if (date >= f.due) return payoff(f)
  // Term deposits forfeit interest on early withdrawal. A zero-coupon bond's
  // single maturity payment is discounted at today's simulated yield.
  if (f.kind === 'deposit' || f.start === date) return f.principal
  return cents(payoff(f) / (1 + (rates(date).bond * elapsed(date, f.due)) / 365))
}
export function loanBalance(l: Ledger) {
  return l.loan ? cents(payoff(l.loan, l.date) - l.loan.repaid) : 0
}
export function heldForOrders(l: Account, ignore?: Sym) {
  return cents(l.orders.reduce((sum, o) => sum + (o.sym !== ignore && byAmount(o.side) ? o.value : 0), 0))
}
export function orderLimit(l: Ledger, sym: Sym, side: Order['side']) {
  const shares = l.positions[sym].shares
  if (side === 'cover') return Math.max(0, -shares)
  if (side === 'sell') return Math.max(0, shares)
  const cash = cents(l.cash - heldForOrders(l, sym))
  if (side === 'buy') return shares < 0 ? 0 : cash
  if (shares > 0 || l.shortDebt) return 0
  const pending = l.orders.reduce((s, o) => s + (o.sym !== sym && o.side === 'short' ? o.value : 0), 0)
  return Math.max(0, Math.min(cash, cents(shortLimit(l) - marginOf(l) - pending)))
}
export function assets(l: Account, prices: Prices) {
  return cents(
    symbols.reduce((s, k) => {
      const n = l.positions[k].shares
      return n ? s + Math.sign(n) * cents(Math.abs(n) * prices[k]) : s
    }, 0),
  )
}
export function overview(l: Ledger, prices: Prices) {
  const stocks = assets(l, prices)
  const longs = cents(
    symbols.reduce(
      (s, k) => s + (l.positions[k].shares > 0 ? cents(l.positions[k].shares * prices[k]) : 0),
      0,
    ),
  )
  const shorts = cents(longs - stocks)
  const margin = marginOf(l)
  // The 100% collateral and retained proceeds are distinct assets. Neither is
  // available cash. The negative shares in stocks represent the repurchase cost.
  const proceeds = margin
  const fundSum = (kind: Fund['kind']) =>
    cents(l.funds.filter((f) => f.kind === kind).reduce((s, f) => s + fundValue(f, l.date), 0))
  const deposits = fundSum('deposit'),
    bonds = fundSum('bond'),
    debt = loanBalance(l)
  const due = l.bills.filter((b) => b.date <= l.date)
  const shortDebt = l.shortDebt ?? 0
  const arrears = cents(due.reduce((s, b) => s + b.amount - b.paid, shortDebt))
  const expenses = cents(due.reduce((s, b) => s + b.amount, 0))
  const reserved = heldForOrders(l)
  const available = cents(l.cash - reserved)
  const unrealized = cents(symbols.reduce((s, k) => s + positionGain(l.positions[k], prices[k]), 0))
  const worth = cents(l.cash + stocks + margin + proceeds + deposits + bonds - debt - arrears)
  return {
    cash: l.cash,
    stocks,
    longs,
    shorts,
    margin,
    proceeds,
    shortDebt,
    deposits,
    bonds,
    debt,
    arrears,
    reserved,
    available,
    worth,
    expenses,
    unrealized,
  }
}
export const netWorth = (l: Ledger, prices: Prices) => overview(l, prices).worth

export function createLedger(role: Role, date: string): Ledger {
  const positions = Object.fromEntries(
    symbols.map((s) => [s, { shares: 0, cost: 0 }]),
  ) as Account['positions']
  const cash = cents(role.cash)
  return {
    positions,
    cash,
    initial: cash,
    date,
    realized: 0,
    interest: 0,
    shortDebt: 0,
    orders: [],
    funds: [],
    loan: null,
    trades: [],
    reserve: 0,
    bills: role.bills
      .filter((b) => b.date > date)
      .map((b) => ({ ...b, paid: 0, late: false }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    history: [{ date, value: cash }],
    entries: [{ date, amount: cash, description: '起始資金' }],
  }
}

// Keep old receipts and chart points intact. A time skip can run through more
// than a thousand dates, so only copy the rows that settlement can mutate.
function workingCopy(source: Ledger): Ledger {
  const positions = { ...source.positions }
  for (const sym of symbols) positions[sym] = { ...positions[sym] }
  return {
    ...source,
    positions,
    bills: source.bills.map((bill) => ({ ...bill })),
    loan: source.loan && { ...source.loan },
    history: source.history.slice(),
    trades: source.trades.slice(),
    entries: source.entries.slice(),
    funds: source.funds.slice(),
  }
}

// These private helpers mutate a fresh working ledger only.
function cashflow(l: Ledger, amount: number, description: string) {
  l.cash = cents(l.cash + amount)
  l.entries.push({ date: l.date, amount: cents(amount), description })
}
function book(l: Ledger, prices: Prices) {
  const pt = { date: l.date, value: netWorth(l, prices) }
  if (l.history.at(-1)?.date === l.date) l.history[l.history.length - 1] = pt
  else l.history.push(pt)
}
const ok = (ledger: Ledger, message: string): Outcome => ({ ok: true, ledger, message })
const reject = (ledger: Ledger, message: string): Outcome => ({ ok: false, ledger, message })
const validMoney = (n: number) => Number.isFinite(n) && n > 0 && cents(n) === n

function orderError(l: Ledger, order: Order, prices?: Prices): string {
  const { sym, side, value } = order
  if (!symbols.includes(sym) || !Object.hasOwn(sideName, side) || !Number.isFinite(value) || value <= 0)
    return '請輸入大於零的數值。'
  const pos = l.positions[sym]
  if (side === 'buy' && pos.shares < 0) return '請先回補全部空單，下一回合才能買進。'
  if (side === 'short' && pos.shares > 0) return '請先賣出全部持股，下一回合才能放空。'
  if (side === 'short' && l.shortDebt) return '請先在資金日曆補繳回補欠款。'
  if (byAmount(side)) {
    if (!validMoney(value) || value < 1) return sideName[side] + '至少 $1，最多輸入小數兩位。'
    if (value > cents(l.cash - heldForOrders(l, sym))) return '可用現金不足，其他買單和放空擔保已保留。'
    if (value > orderLimit(l, sym, side)) return '放空總額不得超過起始資金的 25%。'
  } else {
    if (units(value) !== value) return '股數最多輸入小數八位。'
    if (value > orderLimit(l, sym, side)) return side === 'sell' ? '可賣股數不足。' : '可回補股數不足。'
    const remaining = units(Math.abs(pos.shares) - value)
    if (remaining && cents(remaining * pos.cost) === 0) return '剩餘部位成本不足一美分，請改用「全部」。'
  }
  if (prices) {
    const { price, shares, amount } = quoteOrder(order, prices)
    if (!(Number.isFinite(price) && price > 0)) return '當日報價缺漏。'
    if (
      !Number.isFinite(shares) ||
      !Number.isFinite(amount) ||
      shares <= 0 ||
      cents(shares * price) !== amount ||
      (amount <= 0 && !(side === 'cover' && value === -pos.shares))
    )
      return '委託未達可成交精度。'
  }
  return ''
}
export function plan(l: Ledger, order: Order, prices?: Prices): Outcome {
  const error = orderError(l, order, prices)
  if (error) return reject(l, error)
  const { sym } = order
  const orders = l.orders.filter((o) => o.sym !== sym)
  orders.push({ ...order })
  return ok({ ...l, orders }, '已擬單。確認睡覺或快轉時，按今天的畫面報價成交。')
}

export function cancel(l: Ledger, sym: Sym): Ledger {
  return { ...l, orders: l.orders.filter((o) => o.sym !== sym) }
}

function closeFund(l: Ledger, f: Fund) {
  const value = fundValue(f, l.date)
  const detail = title[f.kind] + (l.date >= f.due ? '到期' : f.kind === 'deposit' ? '提前解約' : '提前賣出')
  l.interest = cents(l.interest + value - f.principal)
  l.funds = l.funds.filter((x) => x.id !== f.id)
  cashflow(l, value, detail)
  return detail + '，入帳 ' + money(value)
}

function payLoan(l: Ledger, available: number) {
  if (!l.loan) return ''
  const balance = loanBalance(l)
  const amount = Math.min(available, balance)
  const accrued = cents(payoff(l.loan, l.date) - l.loan.principal)
  l.interest = cents(l.interest - Math.min(amount, Math.max(0, accrued - l.loan.repaid)))
  l.loan.repaid = cents(l.loan.repaid + amount)
  if (amount) cashflow(l, -amount, '償還貸款')
  if (amount === balance) l.loan = null
  return '償還貸款 ' + money(amount) + (l.loan ? '，尚欠 ' + money(loanBalance(l)) : '，已結清')
}

export function transact(source: Ledger, prices: Prices, op: Operation): Outcome {
  const l = workingCopy(source)
  const { available, arrears } = overview(l, prices)
  const fail = (msg: string) => reject(source, msg)
  let message = ''
  if ('amount' in op && !validMoney(op.amount) && !(op.type === 'reserve' && op.amount === 0))
    return fail('金額須為正數，請輸入至小數第二位。')
  switch (op.type) {
    case 'reserve':
      if (op.amount > 1e8) return fail('預備金目標過大。')
      l.reserve = op.amount
      message = '現金預備目標已更新為 ' + money(l.reserve)
      break
    case 'deposit':
    case 'bond': {
      if (op.amount < 100) return fail('最低承作金額為 $100。')
      if (op.amount > available) return fail('可用現金不足，請先檢查委託保留額。')
      const f = { ...terms(op.type, l.date, op.amount), kind: op.type, id: l.entries.length }
      l.funds.push(f)
      cashflow(l, -op.amount, title[op.type] + '承作')
      message = title[f.kind] + '完成，' + f.due + ' 預計入帳 ' + money(payoff(f))
      break
    }
    case 'redeem': {
      const f = l.funds.find((x) => x.id === op.id)
      if (!f) return fail('這份合約已結清。')
      message = closeFund(l, f)
      break
    }
    case 'loan': {
      if (l.loan) return fail('請先結清現有貸款。')
      if (op.amount < 100 || op.amount > cents(l.initial * 0.25))
        return fail('借款額須介於 $100 與起始資金的 25% 之間。')
      l.loan = { ...terms(op.type, l.date, op.amount), repaid: 0 }
      cashflow(l, op.amount, '貸款撥入')
      message = '貸款撥入 ' + money(op.amount) + '，' + l.loan.due + ' 應還 ' + money(payoff(l.loan))
      break
    }
    case 'repay':
      if (!l.loan) return fail('目前沒有未結清貸款。')
      if (available <= 0 || (l.date < l.loan.due && available < loanBalance(l)))
        return fail('提前清償須全額支付，請檢查可用現金。')
      message = payLoan(l, available)
      break
    case 'clear': {
      if (!arrears || available <= 0) return fail('目前沒有待補款項，或可用現金不足。')
      let left = Math.min(available, arrears)
      if (l.shortDebt) {
        const paid = Math.min(left, l.shortDebt)
        l.shortDebt = cents(l.shortDebt - paid)
        cashflow(l, -paid, '補繳回補欠款')
        left = cents(left - paid)
      }
      for (const b of l.bills) {
        if (b.date > l.date || !left) break
        const amount = Math.min(left, cents(b.amount - b.paid))
        if (amount > 0) {
          b.paid = cents(b.paid + amount)
          cashflow(l, -amount, '補繳・' + b.title)
          left = cents(left - amount)
        }
      }
      message = '補繳 ' + money(Math.min(available, arrears))
      break
    }
  }
  book(l, prices)
  return ok(l, message)
}

function execute(l: Ledger, order: Order, prices: Prices, reason?: CoverReason) {
  const error = orderError(l, order, prices)
  if (error) return '委託未成交。' + error
  const { sym, side } = order
  const pos = l.positions[sym]
  const { price, shares, amount } = quoteOrder(order, prices)
  const oldBasis = basis(pos)
  const action =
    reason === 'forced'
      ? '強制回補'
      : reason === 'final'
        ? '期末回補'
        : side === 'buy'
          ? '買入'
          : sideName[side]
  const description = action + ' ' + sharesText(shares) + ' 股 × ' + priceText(price)
  let detail = '，共 ' + money(amount)
  let pnl = 0
  if (byAmount(side)) {
    const oldShares = Math.abs(pos.shares)
    const count = units(oldShares + shares)
    pos.cost = oldShares ? (oldBasis + amount) / count : price
    pos.shares = side === 'buy' ? count : -count
    if (side === 'short') {
      detail += '，鎖住賣出款及等額現金擔保，強制回補價 ' + priceText(coverPrice(pos.cost))
      cashflow(l, -amount, description + '（擔保）')
    } else cashflow(l, -amount, description)
  } else {
    pos.shares = units(pos.shares + (side === 'cover' ? shares : -shares))
    if (!pos.shares) pos.cost = 0
    // Subtract the residual basis, so partial releases sum to the full cents
    // locked at inception, even when the last fraction rounds differently.
    const released = cents(oldBasis - basis(pos))
    pnl = side === 'sell' ? cents(amount - released) : cents(released - amount)
    l.realized = cents(l.realized + pnl)
    detail += '，實現損益 ' + money(pnl)
    if (side === 'sell') cashflow(l, amount, description)
    else {
      const delta = cents(released + pnl)
      const missing = Math.max(0, cents(-delta - l.cash))
      cashflow(l, Math.max(-l.cash, delta), description + '（擔保及損益）')
      detail += '，解鎖擔保 ' + money(released)
      if (missing) {
        l.shortDebt = cents((l.shortDebt ?? 0) + missing)
        detail += '，回補欠款增加 ' + money(missing)
      }
    }
  }
  l.trades.push({
    date: l.date,
    order: { ...order },
    shares,
    price,
    amount,
    pnl,
    ...(reason && { reason }),
  })
  return description + detail
}

function fillOrders(l: Ledger, prices: Prices) {
  const orders = l.orders
  l.orders = []
  return orders.map(
    (order) => l.date + ' 公司' + (symbols.indexOf(order.sym) + 1) + ' ' + execute(l, order, prices),
  )
}
function closeShorts(l: Ledger, prices: Prices, final = false) {
  const lines: string[] = []
  for (const sym of symbols) {
    const { shares, cost } = l.positions[sym]
    if (shares >= 0) continue
    const forced = prices[sym] >= coverPrice(cost)
    if (forced || final) {
      const order: Order = { sym, side: 'cover', value: -shares }
      const receipt = execute(l, order, prices, forced ? 'forced' : 'final')
      lines.push(l.date + ' 公司' + (symbols.indexOf(sym) + 1) + ' ' + receipt)
    }
  }
  return lines
}

export function settle(source: Ledger, day: Day, final = false): { ledger: Ledger; lines: string[] } {
  if (source.date !== day.date || day.settleDate <= day.date || day.nextDate < day.settleDate)
    return { ledger: source, lines: ['日期不符或本回合已結算。'] }
  const l = workingCopy(source)
  // Confirm the visible quote once, before changing dates (including a
  // decision on a holiday which displays the latest available close).
  const lines = fillOrders(l, day.close)
  if (lines.length) book(l, day.close)
  const closes = new Map(day.trail.map((q) => [q.date, q.close]))
  closes.set(day.nextDate, day.nextClose)
  // Obligations and contracts also settle on calendar dates between trading sessions.
  const allDates = new Set([
    ...closes.keys(),
    day.settleDate,
    ...l.funds.map((f) => f.due),
    ...l.bills.map((b) => b.date),
  ])
  if (l.loan) allDates.add(l.loan.due)
  for (const date of [...allDates].filter((d) => d > day.date && d <= day.nextDate).sort()) {
    l.date = date
    for (const f of l.funds.filter((x) => x.due === date)) lines.push(date + ' ' + closeFund(l, f))
    if (l.loan?.due === date) lines.push(date + ' ' + payLoan(l, l.cash))
    for (const b of l.bills.filter((x) => x.date === date)) {
      b.paid = Math.min(b.amount, l.cash)
      b.late = b.paid < b.amount
      cashflow(l, -b.paid, b.title)
      lines.push(
        date +
          ' ' +
          b.title +
          ' 已付 ' +
          money(b.paid) +
          (b.late ? '，待補 ' + money(cents(b.amount - b.paid)) : ''),
      )
    }
    const close = closes.get(date)
    if (close) {
      lines.push(...closeShorts(l, close, final && date === day.nextDate))
      book(l, close)
    }
  }
  return { ledger: l, lines }
}

// Preview and settlement use the same code. Discard logs for the preview.
function projected(l: Ledger, prices: Prices) {
  const preview = workingCopy({ ...l, entries: [], history: [], trades: [] })
  fillOrders(preview, prices)
  return preview
}
export function forecast(l: Ledger, prices: Prices) {
  const preview = projected(l, prices)
  const summary = overview(preview, prices)
  const next = l.bills.find((b) => b.date > l.date)
  const needed = cents((next?.amount ?? 0) + l.reserve + summary.arrears + summary.debt)
  return {
    ...summary,
    positions: preview.positions,
    fills: preview.trades,
    needed,
    next,
    buffer: cents(summary.cash - needed),
  }
}

// A single hypothetical closing auction, with no intervening dates or bills.
export function stress(l: Ledger, prices: Prices, change: number) {
  const preview = projected(l, prices)
  const start = netWorth(preview, prices)
  const shocked = { ...prices }
  for (const s of symbols) shocked[s] = Number((prices[s] * (1 + change / 100)).toPrecision(14))
  const forced = closeShorts(preview, shocked).length
  const result = overview(preview, shocked)
  return { ...result, forced, gain: cents(result.worth - start) }
}

export type Projection = {
  date: string
  events: string[]
  delta: number
  balance: number
  shortfall: number
}

// Only dates and amounts already known to the player enter this schedule.
// A negative balance is an unmet funding need, never automatic credit.
export function cashSchedule(l: Ledger, prices: Prices): Projection[] {
  const future = new Map<string, { events: string[]; delta: number }>()
  function add(date: string, event: string, amount: number) {
    const row = future.get(date) ?? { events: [], delta: 0 }
    row.events.push(event)
    row.delta = cents(row.delta + amount)
    future.set(date, row)
  }
  const preview = forecast(l, prices)
  if (l.orders.length) add(l.date, '今日委託', preview.cash - l.cash)
  if (preview.shortDebt) add(l.date, '補繳回補欠款', -preview.shortDebt)
  for (const b of l.bills)
    if (b.amount > b.paid) {
      add(
        b.date <= l.date ? l.date : b.date,
        b.date <= l.date ? '補繳' + b.title : b.title,
        b.paid - b.amount,
      )
    }
  for (const f of l.funds) add(f.due, title[f.kind] + '到期', payoff(f))
  if (l.loan) add(l.loan.due <= l.date ? l.date : l.loan.due, '償還貸款', l.loan.repaid - payoff(l.loan))
  let balance = l.cash
  return [...future]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, { events, delta }]) => {
      balance = cents(balance + delta)
      return { date, events, delta, balance, shortfall: Math.max(0, cents(l.reserve - balance)) }
    })
}
