import { describe, expect, it } from 'vitest'
import { symbols, type Day, type Order, type Prices, type Role, type Sym } from '../src/contracts'
import {
  after,
  cancel,
  cashSchedule,
  cents,
  createLedger,
  forecast,
  netWorth,
  orderLimit,
  orderText,
  overview,
  plan,
  settle,
  stress,
  transact,
  type Ledger,
} from '../src/finance/engine'
import { createMarket } from '../src/market'

const start = '2020-02-17'
const initial = (bills: Role['bills'] = []) =>
  createLedger({ id: 'r', name: '學生', description: '', cash: 10000, bills }, start)
const prices = (n: number) => Object.fromEntries(symbols.map((sym) => [sym, n])) as Prices
const short = (value: number, sym: Sym = 'AAPL'): Order => ({ sym, side: 'short', value })
const cover = (value: number): Order => ({ sym: 'AAPL', side: 'cover', value })
const buy = (value: number, sym: Sym = 'SPY'): Order => ({ sym, side: 'buy', value })

function day(date: string, current: number, ...future: number[]): Day {
  const trail = future.map((price, i) => ({
    date: after(date, i + 1),
    open: prices(999),
    close: prices(price),
  }))
  const last = trail.at(-1)!
  return {
    date,
    open: prices(999),
    close: prices(current),
    chapter: 0,
    history: [],
    news: { title: '', body: '', source: '', sourceText: '', chat: '', focus: 'AAPL' },
    trail,
    nextClose: last.close,
    nextDate: last.date,
    nextOpen: trail[0].open,
    settleDate: trail[0].date,
  }
}
function draft(l: Ledger, order: Order) {
  const out = plan(l, order)
  expect(out.ok, out.message).toBe(true)
  return out.ledger
}
const open = () => settle(draft(initial(), short(1000)), day(start, 100, 80)).ledger

describe('當日現價放空與回補', () => {
  it('擬單預留等額擔保，全部空單共用限額，改單及取消會釋放額度', () => {
    const l = draft(initial(), short(2000))
    const p = draft(l, short(500, 'KO'))
    expect(orderLimit(p, 'AAPL', 'short')).toBe(2000)
    expect(orderLimit(p, 'TSM', 'short')).toBe(0)
    expect(plan(p, short(2000.01)).ok).toBe(false)
    expect(plan(l, short(500.01, 'KO')).ok).toBe(false)
    expect(plan(l, short(0.99)).ok).toBe(false)
    expect(plan(l, short(1.001)).ok).toBe(false)
    expect(plan(l, cover(1)).ok).toBe(false)
    expect(plan(p, buy(7500.01)).ok).toBe(false)
    expect(transact(p, prices(100), { type: 'deposit', amount: 7500.01 }).ok).toBe(false)
    expect(overview(p, prices(100))).toMatchObject({ reserved: 2500, available: 7500, margin: 0 })
    expect(overview(draft(p, short(100)), prices(100)).reserved).toBe(600)
    expect(overview(cancel(p, 'AAPL'), prices(100)).reserved).toBe(500)
    expect(l.orders).toEqual([short(2000)])
  })

  it('同一天有多空部位，凍結賣出款與擔保不會增加可用現金或淨值', () => {
    const planned = draft(draft(initial(), short(1000)), buy(2000))
    expect(orderText(short(1000), prices(100))).toMatch(/放空.*1,000.00.*10 股 × \$100.00.*擔保/)
    const summary = {
      worth: 10000,
      cash: 7000,
      margin: 1000,
      proceeds: 1000,
      longs: 2000,
      shorts: 1000,
      stocks: 1000,
    }
    expect(forecast(planned, prices(100))).toMatchObject(summary)
    expect(cashSchedule(planned, prices(100))[0]).toMatchObject({
      date: start,
      delta: -3000,
      balance: 7000,
    })
    const { ledger, lines } = settle(planned, day(start, 100, 100))
    expect(overview(ledger, prices(100))).toMatchObject(summary)
    expect(ledger.positions.AAPL).toEqual({ shares: -10, cost: 100 })
    expect(lines[0]).toMatch(/2020-02-17 公司1 放空.*150.00/)
    expect(lines[1]).toContain('公司7 買入')
    expect(orderLimit(ledger, 'KO', 'short')).toBe(1500)
    expect(orderLimit(ledger, 'AAPL', 'cover')).toBe(10)
    expect(transact(ledger, prices(100), { type: 'bond', amount: 7000.01 }).ok).toBe(false)
    expect(plan(ledger, buy(1, 'AAPL')).ok).toBe(false)
    expect(plan(ledger, short(1, 'SPY')).ok).toBe(false)
    expect(plan(ledger, { sym: 'AAPL', side: 'sell', value: 1 }).ok).toBe(false)
    expect(plan(ledger, cover(10.01)).ok).toBe(false)
    expect(plan(ledger, cover(0.000000001)).ok).toBe(false)
    expect(planned.trades).toHaveLength(0)
    expect(ledger.trades.map((t) => t.date)).toEqual([start, start])
  })

  it('加碼調整均價，部分回補釋放對應的擔保，全部平倉後損益入帳', () => {
    const l = open()
    expect(overview(l, prices(80))).toMatchObject({ worth: 10200, cash: 9000, unrealized: 200 })
    const added = settle(draft(l, short(800)), day(l.date, 80, 85)).ledger
    expect(added.positions.AAPL).toEqual({ shares: -20, cost: 90 })
    const part = draft(added, cover(7.5))
    expect(forecast(part, prices(85))).toMatchObject({ cash: 8912.5, margin: 1125, worth: 10100 })
    const closed = settle(part, day(part.date, 85, 120)).ledger
    expect(closed.realized).toBe(37.5)
    expect(closed.positions.AAPL).toEqual({ shares: -12.5, cost: 90 })
    const final = settle(draft(closed, cover(12.5)), day(closed.date, 120, 200)).ledger
    expect(final.positions.AAPL).toEqual({ shares: 0, cost: 0 })
    expect(final.realized).toBe(-337.5)
    expect(overview(final, prices(200))).toMatchObject({
      cash: 9662.5,
      worth: 9662.5,
      margin: 0,
      proceeds: 0,
    })
    expect(final.trades.map((t) => t.pnl)).toEqual([0, 0, 37.5, -375])
  })

  it('只在逐日收盤觸發一次強制回補，不以跳段終點取代中間報價', () => {
    const planned = draft(initial(), short(1000))
    const span = day(start, 100, 149.99, 150, 180, 60)
    const { ledger, lines } = settle(planned, span)
    expect(lines.at(-1)).toContain('2020-02-19 公司1 強制回補')
    expect(ledger.trades).toHaveLength(2)
    expect(ledger.trades[1]).toMatchObject({ price: 150, reason: 'forced', pnl: -500 })
    expect(ledger.history.map((p) => p.value)).toEqual([10000, 9500.1, 9500, 9500, 9500])
    expect(ledger.cash).toBe(9500)
    expect(settle(ledger, span).ledger).toBe(ledger)
    expect(planned.positions.AAPL.shares).toBe(0)
  })

  it('跳空損失先用擔保及現金，額外虧損列入負債，補繳不再重扣淨值', () => {
    const a = initial([{ date: after(start, 1), title: '學費', amount: 1000 }])
    const l = draft(draft(a, short(2500)), buy(7000))
    const d = day(start, 100, 300)
    d.nextClose.SPY = 100
    const { ledger, lines } = settle(l, d)
    expect(lines.at(-1)).toContain('回補欠款增加 $2,500.00')
    expect(overview(ledger, d.nextClose)).toMatchObject({
      cash: 0,
      shortDebt: 2500,
      arrears: 3000,
      expenses: 1000,
      margin: 0,
      worth: 4000,
    })
    expect(ledger.realized).toBe(-5000)
    expect(plan(ledger, short(100)).ok).toBe(false)
    expect(cashSchedule(ledger, d.nextClose)[0].balance).toBe(-3000)
    const liquidate = draft(ledger, { sym: 'SPY', side: 'sell', value: 40 })
    const sold = settle(liquidate, day(ledger.date, 100, 100)).ledger
    const paid = transact(sold, prices(100), { type: 'clear' }).ledger
    expect(overview(paid, prices(100))).toMatchObject({ cash: 1000, shortDebt: 0, arrears: 0, worth: 4000 })
    expect(netWorth(sold, prices(100))).toBe(netWorth(paid, prices(100)))
    expect(paid.entries.reduce((sum, e) => cents(sum + e.amount), 0)).toBe(paid.cash)
    expect(paid.bills[0]).toMatchObject({ late: true, paid: 1000 })
  })

  it('跳空超出總資產仍如實保留負淨值與欠款，終局不重複回補', () => {
    const l = draft(initial(), short(2500))
    const closed = settle(l, day(start, 100, 600), true).ledger
    expect(closed.trades).toHaveLength(2)
    expect(closed.trades[1]).toMatchObject({ reason: 'forced', pnl: -12500 })
    expect(overview(closed, prices(600))).toMatchObject({ cash: 0, shortDebt: 2500, worth: -2500 })
  })

  it('終局以最後收盤價回補，保留多單市值，舊存檔缺欄仍可讀', () => {
    const old = initial()
    delete old.shortDebt
    const l = draft(draft(old, short(1000)), buy(2000))
    const d = day(start, 100, 110, 85)
    const openEnd = settle(l, d).ledger
    const end = settle(l, d, true).ledger
    expect(end.trades.at(-1)).toMatchObject({ reason: 'final', date: d.nextDate, price: 85, pnl: 150 })
    expect(end.positions.SPY.shares).toBe(20)
    expect(end.positions.AAPL.shares).toBe(0)
    expect(overview(end, d.nextClose)).toMatchObject({ shortDebt: 0, cash: 8150, worth: 9850 })
    expect(netWorth(openEnd, d.nextClose)).toBe(netWorth(end, d.nextClose))
  })

  it('漲跌風險試算處理多空抵銷，並計入強制回補、欠款，不會改寫帳戶', () => {
    const l = draft(draft(initial(), short(2500)), buy(2500))
    const before = structuredClone(l)
    expect(stress(l, prices(100), -20)).toMatchObject({ gain: 0, cash: 5000, forced: 0, shorts: 2000 })
    expect(stress(l, prices(100), 50)).toMatchObject({ gain: 0, cash: 6250, forced: 1, shorts: 0 })
    const tied = transact(l, prices(100), { type: 'deposit', amount: 5000 }).ledger
    expect(stress(tied, prices(100), 150)).toMatchObject({ gain: 0, cash: 0, forced: 1, shortDebt: 1250 })
    expect(l).toEqual(before)
  })

  it('多次回補零股後不會遺失擔保尾差，無法精準扣款的委託不成交', () => {
    expect(plan(initial(), short(1.03), prices(1e7)).ok).toBe(false)
    expect(plan(initial(), short(100), prices(0)).ok).toBe(false)
    expect(orderText(short(1), prices(0.0001))).toContain('$0.0001')
    let l = settle(draft(initial(), short(1000)), day(start, 33.33, 33.33)).ledger
    for (const qty of [3.333, 6.722, 5.004]) {
      l = settle(draft(l, cover(qty)), day(l.date, 33.33, 33.33)).ledger
    }
    const end = settle(l, day(l.date, 33.33, 33.33), true).ledger
    expect(overview(end, prices(33.33))).toMatchObject({
      margin: 0,
      proceeds: 0,
      cash: cents(10000 + end.realized),
    })
    expect(end.entries.reduce((sum, e) => cents(sum + e.amount), 0)).toBe(end.cash)
  })

  it('10 與 36 日同時建倉，對帳至最終日的逐筆成交、合約、帳單與淨值一致', () => {
    function replay(days: Day[]) {
      let l = createLedger(
        {
          id: 'r',
          name: '學生',
          description: '',
          cash: 10000,
          bills: [{ date: '2020-03-02', title: '學費', amount: 3000 }],
        },
        days[0].date,
      )
      l = transact(l, days[0].close, { type: 'deposit', amount: 2000 }).ledger
      l = draft(draft(l, short(1000, 'NVDA')), buy(1000))
      for (const [i, d] of days.entries()) {
        if (i === days.length - 1) l = draft(l, short(200, 'TSM'))
        l = settle(l, d, i === days.length - 1).ledger
      }
      return l
    }
    const pilot = replay(createMarket('story', 0, undefined, 10))
    const full = replay(createMarket('story', 0, undefined, 36))
    expect(pilot.trades).toEqual(full.trades)
    expect(pilot.entries).toEqual(full.entries)
    expect(pilot.trades.some((t) => t.reason === 'forced')).toBe(true)
    expect(pilot.trades.at(-1)).toMatchObject({ date: '2026-12-11', reason: 'final' })
    const marks = new Map(full.history.map((p) => [p.date, p.value]))
    expect(pilot.history.every((p) => marks.get(p.date) === p.value)).toBe(true)
  })
})
