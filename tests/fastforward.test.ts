import { describe, expect, it } from 'vitest'
import { cents, netWorth, overview, plan, settle, transact } from '../src/finance'
import { move, newGame, skipTarget, type Game } from '../src/game'
import { createMarket } from '../src/market'

// The real teaching tape, including the Presidents' Day decision window.
const days = createMarket('free', 0)
const last = days.at(-1)!

function indexOf(date: string) {
  const i = days.findIndex((d) => d.date === date)
  if (i < 0) throw new Error('缺少測試日期 ' + date)
  return i
}

function from(date: string): Game {
  return { ...newGame('free', 0, days, 0, undefined, indexOf(date)), phase: 'play' }
}

describe('快轉日曆與結算日界線', () => {
  const i = indexOf('2019-12-11')

  it('無效日期、過去、今天以及結算日之後都不產生快轉目標', () => {
    for (const bad of [
      '',
      '無效日期',
      '2020-2-1',
      '2020-13-01',
      '2020-02-30',
      '2021-02-29',
      '2020-03-02T00:00:00Z',
      days[i - 1].date,
      days[i].date,
      '2026-12-12',
    ]) {
      expect(skipTarget(days, i, bad), bad).toBe(-1)
    }
  })

  it('交易日直接抵達，週末、假期與閏年休市日順延至下一個決策日', () => {
    expect(skipTarget(days, i, '2019-12-12')).toBe(i + 1)
    expect(skipTarget(days, i, '2019-12-14')).toBe(indexOf('2019-12-16'))
    expect(skipTarget(days, i, '2019-12-25')).toBe(indexOf('2019-12-26'))
    expect(skipTarget(days, i, '2020-02-15')).toBe(indexOf('2020-02-17'))
    expect(skipTarget(days, i, '2020-02-29')).toBe(indexOf('2020-03-02'))
  })

  it('無效目標不觸發預設過日、成交、扣款或產生收據', () => {
    const g = from('2020-02-28')
    g.ledger = plan(g.ledger, { side: 'buy', sym: 'SPY', value: 500 }).ledger
    const snapshot = structuredClone(g)
    for (const target of [-1, g.i - 1, g.i, g.i + 0.5, days.length + 1, NaN]) {
      expect(move(g, days, target, 'skip', false)).toBe(g)
      expect(move(g, days, target, 'skip', true)).toBe(g)
    }
    expect(g).toEqual(snapshot)
  })

  it('末個決策日可以停留，最後結算日則進入反思，不能再結算一次', () => {
    expect(skipTarget(days, i, last.date)).toBe(days.length - 1)
    const start = from(days.at(-2)!.date)
    const before = move(start, days, skipTarget(days, start.i, last.date), 'skip', false)
    expect(before.phase).toBe('play')
    expect(before.ledger.date).toBe(last.date)
    const end = skipTarget(days, before.i, last.nextDate)
    expect(end).toBe(days.length)
    const result = move(before, days, end, 'skip', false)
    expect(result.phase).toBe('reflect')
    expect(result.ledger.date).toBe(last.nextDate)
    expect(result.receipts.at(-1)).toMatchObject({ date: last.nextDate, count: 1 })
    expect(move(result, days, end, 'skip', false)).toBe(result)
  })
})

describe('自由模式直達與事件暫停', () => {
  it.each([
    ['2020-02-13', '2020-02-17', '市場事件'],
    ['2020-02-19', '2020-03-02', '生活支出'],
  ])('由 %s 出發，預設及明確暫停都停在 %s，直達才繼續', (date, stop, label) => {
    const g = from(date)
    const target = indexOf('2020-03-18')
    const paused = move(g, days, target, 'skip', true)
    const direct = move(g, days, target, 'skip', false)
    expect(paused.ledger).toEqual(move(g, days, target, 'skip').ledger)
    expect(paused.ledger.date).toBe(stop)
    expect(paused.receipts[0].summary).toContain(label)
    expect(paused.receipts[0].destination).toBe(days[target].date)
    expect(direct.i).toBe(target)
    expect(direct.phase).toBe('play')
    expect(direct.ledger.date).toBe(days[target].date)
    expect(direct.ledger.cash).toBe(7000)
    expect(direct.receipts[0].count).toBe(target - g.i)
    expect(direct.ledger).toEqual(move(paused, days, target, 'skip', false).ledger)
  })

  it('價格警示只中斷已啟用事件暫停的快轉', () => {
    const g = from('2019-10-01')
    const deltas = days.slice(0, 12).map((d) => Math.abs((d.nextClose.SPY / d.close.SPY - 1) * 100))
    const pct = Math.max(...deltas) * 0.9
    g.alert = { sym: 'SPY', pct }
    const target = indexOf('2019-10-25')
    const paused = move(g, days, target, 'skip', true)
    expect(paused.i).toBe(deltas.findIndex((p) => p >= pct) + 1)
    expect(paused.receipts[0].summary).toMatch(/SPY.*提醒/)
    expect(paused.receipts[0]).toMatchObject({ triggered: 'SPY', destination: days[target].date })
    const direct = move(g, days, target, 'skip', false)
    expect(direct.i).toBe(target)
    expect(direct.receipts[0].triggered).toBeUndefined()
    expect(direct.ledger.date).toBe(days[target].date)
    expect(direct.record.events.some((e) => e.code === 'W')).toBe(false)
  })

  it('直達整段七年行情與每天獨立結算的帳本、股數、收入和負債逐筆相同', () => {
    const g = from('2019-10-01')
    g.alert = { sym: 'SPY', pct: 1 }
    for (const op of [
      { type: 'deposit', amount: 1000 },
      { type: 'bond', amount: 1500 },
      { type: 'loan', amount: 1200 },
    ] as const) {
      const result = transact(g.ledger, days[0].close, op)
      expect(result.ok).toBe(true)
      g.ledger = result.ledger
    }
    for (const order of [
      { sym: 'NVDA', side: 'buy', value: 850 },
      { sym: 'SPY', side: 'buy', value: 500 },
    ] as const) {
      const result = plan(g.ledger, order)
      expect(result.ok).toBe(true)
      g.ledger = result.ledger
    }
    const original = structuredClone(g.ledger)
    const final = move(g, days, skipTarget(days, g.i, last.nextDate), 'skip', false)
    const daily = days.reduce((ledger, day) => settle(ledger, day).ledger, original)
    expect(g.ledger).toEqual(original)
    expect(final.ledger).toEqual(daily)
    expect(final.phase).toBe('reflect')
    expect(final.receipts).toHaveLength(1)
    expect(final.receipts[0]).toMatchObject({
      index: 0,
      count: days.length,
      date: last.nextDate,
      end: netWorth(daily, last.nextClose),
    })
    expect(final.record.decisions).toHaveLength(1)
    expect(final.record.events.filter((e) => e.code === 'T')).toHaveLength(1)
    expect(final.record.events.some((e) => e.code === 'W')).toBe(false)
    expect(daily.orders).toEqual([])
    expect(daily.trades).toHaveLength(2)
    for (const order of original.orders) {
      const fills = daily.trades.filter((t) => t.order.sym === order.sym)
      const price = days[0].nextOpen[order.sym]
      expect(fills).toHaveLength(1)
      expect(fills[0]).toMatchObject({ date: days[0].settleDate, amount: order.value, price })
      expect(daily.positions[order.sym].shares).toBeCloseTo(order.value / price, 7)
    }
    expect(daily.funds).toHaveLength(0)
    expect(daily.loan).toBeNull()
    expect(daily.bills.every((b) => b.paid === b.amount && !b.late)).toBe(true)
    // Deposit +3.70, bond +45.00, loan −41.42, purchases −1350 and bills −6500.
    expect(daily.interest).toBe(7.28)
    expect(overview(daily, last.nextClose)).toMatchObject({
      cash: 2157.28,
      expenses: 6500,
      arrears: 0,
      debt: 0,
    })
    expect(daily.entries.reduce((sum, e) => cents(sum + e.amount), 0)).toBe(daily.cash)
    const recorded = new Set(daily.history.map((h) => h.date))
    expect(recorded.size).toBe(daily.history.length)
    expect(days.every((day) => day.trail.every((q) => recorded.has(q.date)))).toBe(true)
  })

  it('直達仍會保留未付的生活費和借款，不得強制賣股或使現金成負數', () => {
    const g = from('2019-10-01')
    const loan = transact(g.ledger, days[0].close, { type: 'loan', amount: 1000 })
    const stock = plan(loan.ledger, { sym: 'TSM', side: 'buy', value: 11000 })
    expect(loan.ok && stock.ok).toBe(true)
    const target = indexOf('2020-07-01')
    const final = move({ ...g, ledger: stock.ledger }, days, target, 'skip', false)
    expect(final.ledger.trades).toHaveLength(1)
    expect(final.ledger.positions.TSM.shares).toBeGreaterThan(0)
    expect(overview(final.ledger, days[target].close)).toMatchObject({
      cash: 0,
      arrears: 3000,
      debt: 1034.52,
    })
    expect(final.ledger.bills[0]).toMatchObject({ paid: 0, late: true })
  })
})
