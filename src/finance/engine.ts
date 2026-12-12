import { symbols, type Account, type Day, type Order, type Prices, type Role, type Sym } from '../contracts'

export type Instrument = 'deposit' | 'bond' | 'loan'
export type Contract = { principal: number; start: string; due: string; rate: number }
export type Fund = Contract & { kind: 'deposit' | 'bond'; id: number }
export type Loan = Contract & { repaid: number }
export type Bill = Role['bills'][number] & { paid: number; late: boolean }
export type Ledger = Account & {
  date: string
  initial: number
  realized: number
  interest: number
  reserve: number
  bills: Bill[]
  history: { date: string; value: number }[]
  entries: { date: string; description: string; amount: number }[]
  funds: Fund[]
  loan: Loan | null
  trades: { date: string; order: Order; shares: number; price: number; amount: number; pnl: number }[]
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
  return cents(l.orders.reduce((sum, o) => sum + (o.sym !== ignore && o.side === 'buy' ? o.value : 0), 0))
}
export function assets(l: Account, prices: Prices) {
  return cents(symbols.reduce((s, k) => s + l.positions[k].shares * prices[k], 0))
}
export function overview(l: Ledger, prices: Prices) {
  const stocks = assets(l, prices)
  const fundSum = (kind: Fund['kind']) =>
    cents(l.funds.filter((f) => f.kind === kind).reduce((s, f) => s + fundValue(f, l.date), 0))
  const deposits = fundSum('deposit'),
    bonds = fundSum('bond'),
    debt = loanBalance(l)
  const due = l.bills.filter((b) => b.date <= l.date)
  const arrears = cents(due.reduce((s, b) => s + b.amount - b.paid, 0))
  const expenses = cents(due.reduce((s, b) => s + b.amount, 0))
  const reserved = heldForOrders(l)
  const available = cents(l.cash - reserved)
  const unrealized = cents(
    symbols.reduce((s, k) => s + l.positions[k].shares * (prices[k] - l.positions[k].cost), 0),
  )
  const worth = cents(l.cash + stocks + deposits + bonds - debt - arrears)
  return {
    cash: l.cash,
    stocks,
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

export function plan(l: Ledger, order: Order): Outcome {
  const { sym, side, value } = order
  if (!symbols.includes(sym) || !['buy', 'sell'].includes(side) || !Number.isFinite(value) || value <= 0)
    return reject(l, '請輸入大於零的數值。')
  if (side === 'buy') {
    if (!validMoney(value) || value < 1) return reject(l, '買入至少 $1，最多輸入小數兩位。')
    if (value > cents(l.cash - heldForOrders(l, sym)))
      return reject(l, '可用現金不足，其他買單已列入保留額。')
  } else {
    if (units(value) !== value) return reject(l, '股數最多輸入小數八位。')
    if (value > l.positions[sym].shares) return reject(l, '可賣股數不足。')
  }
  const orders = l.orders.filter((o) => o.sym !== sym)
  orders.push({ ...order })
  return ok({ ...l, orders }, '委託已存入，確認過夜後於下一交易日開盤執行。')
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
      if (op.amount > available) return fail('可用現金不足，請先檢查待買金額。')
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

function execute(l: Ledger, order: Order, price: number) {
  if (!(Number.isFinite(price) && price > 0)) return '開盤報價缺漏，委託未成交。'
  const { sym, side, value } = order
  const pos = l.positions[sym]
  const isBuy = side === 'buy'
  const shares = isBuy ? units(value / price) : value
  const amount = isBuy ? value : cents(shares * price)
  if (!Number.isFinite(value) || shares <= 0 || amount <= 0) return '委託未達可成交精度，已取消。'
  if (isBuy && l.cash < amount) return '開盤現金不足，買單 ' + money(amount) + ' 未成交。'
  if (!isBuy && shares > pos.shares) return '開盤持股不足，賣單未成交。'
  let pnl = 0
  if (isBuy) {
    const basis = pos.shares * pos.cost + amount
    pos.shares = units(pos.shares + shares)
    pos.cost = basis / pos.shares
  } else {
    pnl = cents(amount - pos.cost * shares)
    pos.shares = units(pos.shares - shares)
    if (!pos.shares) pos.cost = 0
    l.realized = cents(l.realized + pnl)
  }
  const description = (isBuy ? '買入' : '賣出') + ' ' + sharesText(shares) + ' 股 × ' + money(price)
  cashflow(l, isBuy ? -amount : amount, description)
  l.trades.push({ date: l.date, order: { ...order }, shares, price, amount, pnl })
  return description + '，共 ' + money(amount) + (isBuy ? '' : '，實現損益 ' + money(pnl))
}

export function settle(source: Ledger, day: Day): { ledger: Ledger; lines: string[] } {
  if (source.date !== day.date || day.settleDate <= day.date || day.nextDate < day.settleDate)
    return { ledger: source, lines: ['日期不符或本回合已結算。'] }
  const l = workingCopy(source)
  const lines: string[] = []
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
    if (date === day.settleDate) {
      for (const order of l.orders) lines.push(date + ' ' + execute(l, order, day.nextOpen[order.sym]))
      l.orders = []
    }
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
    if (close) book(l, close)
  }
  return { ledger: l, lines }
}

// All estimates here use visible closes only. Opening fills are computed in settle.
export function forecast(l: Ledger, prices: Prices) {
  const summary = overview(l, prices)
  const pending = cents(
    l.orders.reduce((total, o) => total + (o.side === 'buy' ? o.value : -o.value * prices[o.sym]), 0),
  )
  const stocks = cents(summary.stocks + pending)
  const cash = cents(l.cash - pending)
  const next = l.bills.find((b) => b.date > l.date)
  const needed = cents((next?.amount ?? 0) + l.reserve + summary.arrears + summary.debt)
  return { stocks, cash, needed, next, buffer: cents(cash - needed) }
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
export function cashSchedule(l: Ledger, prices: Prices, settleDate: string): Projection[] {
  const future = new Map<string, { events: string[]; delta: number }>()
  function add(date: string, event: string, amount: number) {
    const row = future.get(date) ?? { events: [], delta: 0 }
    row.events.push(event)
    row.delta = cents(row.delta + amount)
    future.set(date, row)
  }
  if (l.orders.length) add(settleDate, '預估成交', forecast(l, prices).cash - l.cash)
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
