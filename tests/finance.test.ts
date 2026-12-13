import { describe, expect, it } from 'vitest'
import { symbols, type Day, type Order, type Prices, type Role } from '../src/contracts'
import {
  after,
  cancel,
  cashSchedule,
  cents,
  createLedger,
  forecast,
  fundValue,
  netWorth,
  overview,
  payoff,
  plan,
  settle,
  terms,
  transact,
  type Ledger,
} from '../src/finance/engine'

const role: Role = { id: 'test', name: '學生', description: '', cash: 10000, bills: [] }
const prices = (value: number) => Object.fromEntries(symbols.map((s) => [s, value])) as Prices
const start = '2020-02-17'
const initial = (bills: Role['bills'] = [], date = start) => createLedger({ ...role, bills }, date)
function frame(date = start, open = 50, close = 48, nextDate = after(date, 1)): Day {
  const settleDate = after(date, 1)
  return {
    chapter: 0,
    date,
    open: prices(80),
    close: prices(100),
    news: { title: '', body: '', source: '', sourceText: '', chat: '', focus: 'AAPL' },
    history: [],
    settleDate,
    nextOpen: prices(open),
    nextDate,
    nextClose: prices(close),
    trail: [
      { date: settleDate, open: prices(open), close: prices(49) },
      { date: nextDate, open: prices(12), close: prices(close) },
    ],
  }
}
const buy = (value: number): Order => ({ side: 'buy', sym: 'AAPL', value })
const sell = (value: number): Order => ({ side: 'sell', sym: 'AAPL', value })

describe('交易帳簿', () => {
  it('休市夜確認後，按當天畫面價成交一次，整段行情都計價', () => {
    const a = initial()
    const b = plan(a, buy(5000)).ledger
    expect(a.orders).toEqual([])
    expect(forecast(b, prices(100))).toMatchObject({ stocks: 5000, cash: 5000 })
    const d = frame(start, 50, 48, '2020-04-20')
    const { ledger: c, lines } = settle(b, d)
    expect(b.positions.AAPL.shares).toEqual(0)
    expect(lines[0]).toContain('2020-02-17 公司1 買入')
    expect(c.trades).toHaveLength(1)
    expect(c.trades[0]).toMatchObject({ date: start, shares: 50, price: 100, amount: 5000 })
    expect(c.positions.AAPL).toEqual({ shares: 50, cost: 100 })
    expect(c.cash).toBe(5000)
    expect(c.orders).toEqual([])
    expect(c.history.map((p) => p.value)).toEqual([10000, 7450, 7400])
    expect(overview(c, prices(48))).toMatchObject({ stocks: 2400, worth: 7400, unrealized: -2600 })
    expect(settle(c, d).ledger).toBe(c)
  })
  it('買入更新加權成本，部分賣出只認列該筆損益，賣完清除成本', () => {
    const fill = (l: Ledger, order: Order, px: number) =>
      settle(plan(l, order).ledger, { ...frame(l.date, 999, px), close: prices(px) }).ledger
    const first = fill(initial(), buy(1500), 30)
    const both = fill(first, buy(3500), 70)
    expect(both.positions.AAPL).toEqual({ shares: 100, cost: 50 })
    const part = fill(both, sell(25.5), 40)
    expect(part.positions.AAPL).toEqual({ shares: 74.5, cost: 50 })
    expect(part.realized).toBe(-255)
    const closed = fill(part, sell(74.5), 60)
    expect(closed.positions.AAPL).toEqual({ shares: 0, cost: 0 })
    expect(closed.realized).toBe(490)
    expect(closed.cash).toBe(10490)
    expect(closed.trades.map((t) => t.pnl)).toEqual([0, 0, -255, 745])
  })
  it('多筆委託共用現金，同檔覆寫，撤單解鎖金額，不預支賣單', () => {
    const a = plan(initial(), buy(5900)).ledger
    const b = plan(a, { side: 'buy', sym: 'SPY', value: 4100 }).ledger
    expect(overview(b, prices(20)).available).toBe(0)
    expect(plan(b, buy(6000)).ok).toBe(false)
    expect(transact(b, prices(50), { type: 'deposit', amount: 100 }).ok).toBe(false)
    const c = plan(b, buy(500)).ledger
    expect(c.orders.length).toEqual(2)
    expect(overview(c, prices(50)).reserved).toEqual(4600)
    const d = cancel(c, 'SPY')
    expect(d.orders).toEqual([buy(500)])
    expect(d.cash).toBe(10000)
    const bought = settle(b, frame()).ledger
    expect(plan(plan(bought, sell(1)).ledger, { side: 'buy', sym: 'KO', value: 1 }).ok).toBe(false)
  })
  it('無效金額、過度精細股數、無持股賣出及缺價都不能成交', () => {
    for (const input of [NaN, Infinity, -4, 0, 0.9, 10000.01, 3.141])
      expect(plan(initial(), buy(input)).ok).toBe(false)
    expect(plan(initial(), sell(1)).ok).toBe(false)
    const missing = settle(plan(initial(), buy(1000)).ledger, { ...frame(), close: prices(0) })
    expect(missing.lines[0]).toContain('未成交')
    expect(missing.ledger.cash).toBe(10000)
    const bought = settle(plan(initial(), buy(1000)).ledger, frame()).ledger
    expect(plan(bought, sell(0.000000001)).ok).toBe(false)
    expect(plan(bought, sell(21)).ok).toBe(false)
  })
  it('今日先成交，次日假日再扣款，缺額不造成負現金或墊款', () => {
    const a = plan(initial([{ date: '2020-02-18', title: '學費', amount: 4000 }]), buy(9500)).ledger
    const d = frame(start, 50, 50, '2020-02-20')
    const result = settle(a, { ...d, settleDate: '2020-02-19' })
    expect(result.ledger.cash).toBe(0)
    expect(result.ledger.trades).toHaveLength(1)
    expect(result.ledger.bills[0]).toMatchObject({ paid: 500, late: true })
    expect(result.lines.join(' ')).toContain('待補 $3,500.00')
  })
})

describe('銀行合約與財務規劃', () => {
  const px = prices(100)
  it('定存足日領息，跨多個月仍只入帳一次，提早解約只退本金', () => {
    const a = transact(initial(), px, { type: 'deposit', amount: 2000 }).ledger
    expect(a.funds[0].due).toBe('2020-05-17')
    expect(netWorth(a, px)).toBe(10000)
    const early = transact(a, px, { type: 'redeem', id: a.funds[0].id }).ledger
    expect(early.cash).toBe(10000)
    expect(early.funds).toHaveLength(0)
    const { ledger: b } = settle(a, frame(start, 30, 60, '2020-07-01'))
    expect(b.funds).toHaveLength(0)
    expect(b.cash).toBe(10007.4)
    expect(b.interest).toBe(7.4)
    expect(b.entries.at(-1)?.date).toBe('2020-05-17')
    expect(settle(b, frame(b.date, 50, 50, '2022-01-01')).ledger.cash).toBe(10007.4)
  })
  it('利率上調使提前賣債可能損失，持有到期則按原定利率兌付', () => {
    const issue = '2022-03-01'
    const a = transact(initial([], issue), px, { type: 'bond', amount: 2000 }).ledger
    expect(payoff(a.funds[0])).toBe(2040)
    const b = settle(a, frame(issue, 50, 50, '2022-03-18')).ledger
    const mark = fundValue(b.funds[0], b.date)
    expect(mark).toBeLessThan(2000)
    const sold = transact(b, px, { type: 'redeem', id: b.funds[0].id }).ledger
    expect(netWorth(b, px)).toBe(netWorth(sold, px))
    expect(sold.interest).toBe(cents(mark - 2000))
    const mature = settle(b, frame(b.date, 50, 50, '2023-03-03')).ledger
    expect(mature.cash).toBe(10040)
    expect(mature.interest).toBe(40)
  })
  it('貸款撥款不創造淨值，還款按日計息', () => {
    const a = initial()
    expect(transact(a, px, { type: 'loan', amount: 2500.01 }).ok).toBe(false)
    const b = transact(a, px, { type: 'loan', amount: 2000 }).ledger
    expect(transact(b, px, { type: 'loan', amount: 100 }).ok).toBe(false)
    expect(netWorth(b, px)).toBe(10000)
    const c = settle(b, frame(start, 30, 30, after(start, 45))).ledger
    const d = transact(c, px, { type: 'repay' }).ledger
    expect(d.loan).toBeNull()
    expect(netWorth(d, px)).toBe(netWorth(c, px))
    expect(d.interest).toBe(-17.26)
    expect(d.cash).toBe(9982.74)
  })
  it('逾期保留貸款和生活支出欠額，後續可用賣出所得補繳', () => {
    const due = after(start, 180)
    const a = initial([{ title: '學費', date: due, amount: 500 }])
    const borrowed = transact(a, px, { type: 'loan', amount: 2500 }).ledger
    const pledged = plan(borrowed, buy(12500)).ledger
    const b = settle(pledged, { ...frame(start, 99, 50, due), close: prices(50) }).ledger
    expect(b.cash).toBe(0)
    expect(b.bills[0]).toMatchObject({ late: true, paid: 0 })
    const owed = payoff(terms('loan', start, 2500))
    expect(overview(b, prices(50))).toMatchObject({ debt: owed, arrears: 500, worth: cents(12000 - owed) })
    const c = settle(plan(b, sell(250)).ledger, {
      ...frame(due, 99, 50, after(due, 30)),
      close: prices(50),
    }).ledger
    expect(overview(c, px).debt).toBe(owed)
    const d = transact(transact(c, px, { type: 'repay' }).ledger, px, { type: 'clear' }).ledger
    expect(d.loan).toBeNull()
    expect(d.bills[0]).toMatchObject({ late: true, paid: 500 })
    expect(overview(d, px)).toMatchObject({
      debt: 0,
      arrears: 0,
      expenses: 500,
      worth: cents(12000 - owed),
    })
    expect(d.entries.reduce((s, e) => cents(s + e.amount), 0)).toBe(d.cash)
  })
  it('到期同日先從存款領回再扣款，資金預留僅供判斷', () => {
    const due = after(start, 90)
    const a = initial([{ date: due, title: '學費', amount: 3000 }])
    const b = transact(a, px, { type: 'reserve', amount: 500 }).ledger
    expect(forecast(plan(b, buy(7000)).ledger, px)).toMatchObject({
      cash: 3000,
      needed: 3500,
      buffer: -500,
    })
    expect(b.cash).toBe(a.cash)
    const c = transact(b, px, { type: 'deposit', amount: 10000 }).ledger
    const d = settle(c, frame(c.date, 50, 50, due)).ledger
    expect(d.bills[0]).toMatchObject({ paid: 3000, late: false })
    expect(d.cash).toBe(7036.99)
  })
  it('銀行不接受無效合約或重複兌付', () => {
    for (const n of [NaN, Infinity, -1, 0, 1, 109.99 + 0.001, 10000.01]) {
      expect(transact(initial(), px, { type: 'bond', amount: n }).ok).toBe(false)
    }
    expect(transact(initial(), px, { type: 'redeem', id: 0 }).ok).toBe(false)
    expect(transact(initial(), px, { type: 'repay' }).ok).toBe(false)
    expect(transact(initial(), px, { type: 'clear' }).ok).toBe(false)
  })
  it('預演顯示提前發生的缺口和合約到期後的恢復，不影響正式帳戶', () => {
    const a = initial([{ date: after(start, 30), title: '學費', amount: 3500 }])
    const saved = transact(a, px, { type: 'deposit', amount: 5000 }).ledger
    const planned = plan(saved, buy(2000)).ledger
    const projection = cashSchedule(planned, px)
    expect(projection[0].date).toBe(start)
    expect(projection.map((row) => row.balance)).toEqual([3000, -500, 4518.49])
    expect(projection.map((row) => row.shortfall)).toEqual([0, 500, 0])
    expect(planned.cash).toBe(5000)
    expect(planned.orders).toEqual([buy(2000)])
  })
})
