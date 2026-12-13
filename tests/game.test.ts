import { describe, expect, it } from 'vitest'
import { STUDY_VERSION, type Activity, type Answer, type Day, type Order } from '../src/contracts'
import { cents, netWorth, plan, transact } from '../src/finance'
import {
  append,
  isCheckpoint,
  marks,
  move,
  newGame,
  positionsValue,
  roles,
  submitted,
  type Game,
} from '../src/game'
import { createMarket } from '../src/market'
import { selected } from '../src/research/report'

// Use the complete production tapes and settlement engine. Only answers and
// participant codes below are test fixtures.
const campaign = createMarket('story', 0)
const study = createMarket('study', 0)
const free = createMarket('free', 0)
const answer = (id: string): Answer => ({
  id,
  question: '資料來源？',
  answer: '公司公告',
  reason: '核對原始日期',
  confidence: 4,
})
const play = (game: Game): Game => ({ ...game, phase: 'play' })
function indexOf(tape: Day[], date: string) {
  const index = tape.findIndex((d) => d.date === date)
  if (index < 0) throw new Error('測試日期不在市場中 ' + date)
  return index
}
function freeFrom(date: string) {
  return play(newGame('free', 0, free, 0, undefined, indexOf(free, date)))
}
function startStudy(participant: string, group: Activity['group']) {
  const activity: Activity = {
    participant,
    group,
    code: 'PILOT',
    roleId: roles[0].id,
    version: STUDY_VERSION,
  }
  return newGame('study', 0, study, 0, activity)
}
function order(game: Game, spec: Order): Game {
  const result = plan(game.ledger, spec)
  expect(result.ok).toBe(true)
  return { ...game, ledger: result.ledger }
}

describe('六章連續帳戶', () => {
  it.each(roles.map((role, i) => [i, role] as const))(
    '角色 %i 在 36 次決策中逐筆繳費，跨段不漏日',
    (i, role) => {
      let game = play(newGame('story', i, campaign))
      const checkpoints: number[] = []
      for (const [n, day] of campaign.entries()) {
        expect(game.i).toBe(n)
        expect(game.ledger.date).toBe(day.date)
        if (isCheckpoint(game)) checkpoints.push(n)
        // A distant target cannot skip the fixed classroom stops.
        game = move(game, campaign, campaign.length, 'sleep')
        const receipt = game.receipts.at(-1)!
        expect(receipt).toMatchObject({ date: day.nextDate, count: 1, index: n })
        expect(game.ledger.date).toBe(day.nextDate)
        expect(game.ledger.cash).toBe(
          role.cash - role.bills.filter((b) => b.date <= day.nextDate).reduce((s, b) => s + b.amount, 0),
        )
        expect(receipt.end).toBe(game.ledger.cash)
        expect(game.phase).toBe(n === 35 ? 'transfer' : 'play')
      }
      expect(checkpoints).toEqual([2, 8, 14, 20, 26, 32])
      expect(game.record.decisions.map((d) => d.date)).toEqual(campaign.map((d) => d.date))
      expect(game.ledger.entries.slice(1).map((e) => [e.date, e.amount])).toEqual(
        role.bills.map((b) => [b.date, -b.amount]),
      )
      const accounted = new Set(game.ledger.history.map((p) => p.date))
      expect(campaign.every((day) => day.trail.every((q) => accounted.has(q.date)))).toBe(true)
      expect(game.ledger.history).toHaveLength(accounted.size)
      expect(game.ledger.date).toBe('2026-12-11')
      expect(game.record.events.every((e) => e.code === 'system')).toBe(true)
    },
  )

  it('研究前測、六章、遷移及後測分開儲存，反思前不提前宣告完成', () => {
    let game = startStudy('s001', 'B')
    expect(game.phase).toBe('pre')
    game = submitted(game, 'pre', [answer('pre-1')])
    expect(game.phase).toBe('guide')
    game = play(game)
    for (let n = 0; n < 36; n++) {
      if (isCheckpoint(game)) game = { ...game, note: '把明年費用留在現金帳戶', confidence: 5 }
      game = move(game, study, n + 1, 'wait')
      if (n === 17) game = JSON.parse(JSON.stringify(game)) as Game
    }
    expect(game.phase).toBe('transfer')
    expect(game.record.decisions.filter((d) => d.reason)).toHaveLength(6)
    expect(game.record.decisions.every((d) => d.confidence === (d.reason ? 5 : 3))).toBe(true)
    game = submitted(game, 'transfer', [answer('t1'), answer('t2')])
    expect(game.phase).toBe('post')
    game = submitted(game, 'post', [answer('post-1')])
    expect(game.phase).toBe('reflect')
    expect(game.record).toMatchObject({
      id: 's001',
      completed: false,
      pre: [answer('pre-1')],
      post: [answer('post-1')],
      transfer: [answer('t1'), answer('t2')],
    })
    expect(game.record.events.filter((e) => e.code === 'W')).toHaveLength(36)
    expect(game.record.events.map((e) => e.index)).toEqual(game.record.events.map((_, i) => i))
  })

  it('跨月訂單在當日按可見報價執行，當晚研究紀錄保留成交前部位', () => {
    const day = study[2]
    let game = play(submitted(startStudy('s002', 'A'), 'pre', [answer('p')]))
    game = move(move(game, study, 1, 'sleep'), study, 2, 'sleep')
    const original = game
    game = order(game, { sym: 'AAPL', side: 'buy', value: 600 })
    game = order(game, { sym: 'SPY', side: 'buy', value: 500 })
    game = move({ ...game, note: '分散配置', confidence: 4 }, study, 3, 'sleep')
    expect(day.nextDate).not.toBe(day.settleDate)
    expect(game.ledger.trades.map((t) => [t.date, t.price])).toEqual([
      [day.date, day.close.AAPL],
      [day.date, day.close.SPY],
    ])
    expect(game.ledger.cash).toBe(8900)
    expect(game.ledger.orders).toEqual([])
    expect(game.ledger.positions.AAPL.shares).toBeCloseTo(600 / day.close.AAPL, 7)
    expect(game.ledger.positions.SPY.shares).toBeCloseTo(500 / day.close.SPY, 7)
    expect(game.receipts.at(-1)?.end).toBe(cents(8900 + positionsValue(game, day.nextClose)))
    expect(game.record.decisions[2]).toMatchObject({
      date: day.date,
      cash: 10000,
      assets: 10000,
      positions: original.ledger.positions,
      confidence: 4,
    })
    const trades = game.record.events.filter((e) => e.code === 'T')
    expect(trades).toHaveLength(1)
    expect(trades[0]).toMatchObject({ phase: 'play', action: 'trade', day: 2, date: day.date })
    expect(trades[0].detail).not.toMatch(/AAPL|SPY/)
    expect(game.record.decisions[2].action).not.toMatch(/AAPL|SPY/)
    expect(original.ledger.cash).toBe(10000)
    expect(original.ledger.trades).toHaveLength(0)
    expect(original.record.decisions).toHaveLength(2)
  })

  it('休市決策日沿用最後可見報價，隔天賣出使用當日價', () => {
    const start = freeFrom('2020-02-17')
    const buy = move(order(start, { sym: 'TSM', side: 'buy', value: 500 }), free, start.i + 1, 'sleep')
    const [first] = buy.ledger.trades
    expect(first.date).toBe('2020-02-17')
    expect(first.price).toBe(free[start.i].close.TSM)
    expect(buy.receipts[0].start).toBe(10000)
    expect(buy.receipts[0].end).toBe(cents(9500 + first.shares * free[buy.i].close.TSM))
    const sell = move(
      order(buy, { sym: 'TSM', side: 'sell', value: first.shares }),
      free,
      buy.i + 1,
      'sleep',
    )
    const sale = cents(first.shares * free[buy.i].close.TSM)
    expect(sell.ledger.trades[1]).toMatchObject({ date: '2020-02-18', amount: sale })
    expect(sell.ledger.positions.TSM).toEqual({ shares: 0, cost: 0 })
    expect(sell.ledger.cash).toBe(cents(9500 + sale))
    expect(sell.ledger.realized).toBe(cents(sale - 500))
    expect(sell.record.decisions[1].positions.TSM.shares).toBe(first.shares)
    expect(buy.ledger.positions.TSM.shares).toBe(first.shares)
  })
})

describe('快轉及自動過日', () => {
  it('快轉與逐晚推進得到相同持股、到期利息及帳本，每次快轉只留下單一決策', () => {
    const initial = freeFrom('2019-12-11')
    const held = move(order(initial, { sym: 'KO', side: 'buy', value: 850 }), free, initial.i + 1, 'sleep')
    const deposit = transact(held.ledger, free[held.i].close, { type: 'deposit', amount: 600 })
    expect(deposit.ok).toBe(true)
    const start = { ...held, ledger: deposit.ledger }
    const end = indexOf(free, '2020-03-13')
    let fast = start,
      slow = start
    for (let n = start.i; n < end; n++) {
      if (fast.i < end) fast = move(fast, free, end, 'skip')
      slow = move(slow, free, slow.i + 1, 'timer')
    }
    expect(fast.i).toBe(end)
    expect(slow.i).toBe(end)
    expect(fast.ledger).toEqual(slow.ledger)
    expect(fast.ledger.funds).toHaveLength(0)
    expect(fast.ledger.interest).toBeGreaterThan(0)
    expect(fast.ledger.bills[0].paid).toBe(3000)
    expect(fast.ledger.trades).toHaveLength(1)
    expect(fast.receipts.some((r) => r.count > 1)).toBe(true)
    expect(fast.record.decisions).toHaveLength(fast.receipts.length)
    expect(fast.record.decisions.length).toBeLessThan(slow.record.decisions.length)
    expect(fast.receipts.at(-1)?.end).toBe(netWorth(slow.ledger, free[end].close))
    expect(fast.record.events.some((e) => e.code === 'W')).toBe(false)
  })

  it('快轉先停在新公告，下一次停在學費到期，不穿越事件', () => {
    const start = freeFrom('2020-02-13')
    const next = indexOf(free, '2020-03-16')
    const holiday = move(start, free, next, 'skip')
    expect(holiday.ledger.date).toBe('2020-02-17')
    expect(holiday.receipts[0].summary).toContain('市場事件')
    const bill = move(freeFrom('2020-02-19'), free, next, 'skip')
    expect(bill.ledger.date).toBe('2020-03-02')
    expect(bill.receipts[0].summary).toContain('生活支出')
    expect(bill.ledger.cash).toBe(7000)
    expect(bill.ledger.entries.map((e) => e.date)).toEqual(['2020-02-19', '2020-03-02'])
    expect(bill.record.decisions).toHaveLength(1)
  })

  it('快轉到單日價格提醒就停，按每日收盤計算', () => {
    const start = freeFrom('2019-10-01')
    const changes = free.slice(0, 15).map((day) => Math.abs((day.nextClose.SPY / day.close.SPY - 1) * 100))
    const pct = Math.max(...changes) * 0.9
    const first = changes.findIndex((p) => p >= pct)
    const next = move({ ...start, alert: { sym: 'SPY', pct } }, free, 19, 'skip')
    expect(next.i).toBe(first + 1)
    expect(next.receipts[0].count).toBe(first + 1)
    expect(next.receipts[0].summary).toContain('提醒')
  })

  it.each(['timer', 'skip'] as const)('%s 恰好走到警示當日，仍要顯示單日漲跌提醒', (how) => {
    const gapDay = free.find(
      (d, i) => Math.abs(d.nextClose.NVDA / d.close.NVDA - 1) > 0.03 && !free[i + 1]?.news.url,
    )!
    const start = freeFrom(gapDay.date)
    const result = move({ ...start, alert: { sym: 'NVDA', pct: 3 } }, free, start.i + 1, how)
    expect(result.i).toBe(start.i + 1)
    expect(result.receipts[0].summary).toMatch(/NVDA.*提醒/)
    expect(result.record.events.every((e) => e.code === 'system')).toBe(true)
  })

  it('已結算、帳本日期錯置或快轉目標無效時，不能新增 W、決策或收據', () => {
    const start = freeFrom('2026-12-10')
    const end = move(start, free, free.length, 'wait')
    const again = move(end, free, free.length, 'wait')
    expect(again).toBe(end)
    expect(again.record.events.filter((event) => event.code === 'W')).toHaveLength(1)
    expect(again.record.decisions).toHaveLength(1)
    expect(again.receipts).toHaveLength(1)
    const stale = { ...start, i: start.i - 1 }
    expect(move(stale, free, start.i, 'wait')).toBe(stale)
    expect(move(start, free, Number.NaN, 'skip')).toBe(start)
  })

  it('任選起點排除已過期的生活目標，最後一日以保留的交易日結算', () => {
    const start = freeFrom('2026-12-10')
    expect(start.ledger.bills).toEqual([])
    expect(isCheckpoint(start)).toBe(false)
    const end = move(order(start, { sym: 'JPM', side: 'buy', value: 1200 }), free, free.length, 'sleep')
    expect(end.phase).toBe('reflect')
    expect(end.i).toBe(free.length - 1)
    expect(end.ledger.trades[0].date).toBe('2026-12-10')
    expect(end.ledger.date).toBe('2026-12-11')
    expect(end.receipts[0].end).toBe(netWorth(end.ledger, free.at(-1)!.nextClose))
  })
})

describe('主動決策與研究事件', () => {
  it('睡覺、計時、自動快轉沒有 W，明確觀望才記一次 W', () => {
    const start = freeFrom('2019-10-01')
    let game = start
    for (const how of ['sleep', 'timer', 'skip'] as const) game = move(game, free, game.i + 1, how)
    expect(game.record.events.every((e) => e.code === 'system')).toBe(true)
    expect(marks(game).some((m) => m.ok)).toBe(false)
    const waiting = move(
      { ...game, seconds: 37, note: '靜待新證據', confidence: 5 },
      free,
      game.i + 1,
      'wait',
    )
    expect(waiting.record.events.filter((e) => e.code === 'W')).toHaveLength(1)
    expect(waiting.record.decisions.at(-1)).toMatchObject({
      action: '主動觀望',
      reason: '靜待新證據',
      confidence: 5,
      day: 3,
    })
    expect(waiting).toMatchObject({ seconds: 0, note: '', confidence: 3 })
    expect(waiting.ledger.trades).toHaveLength(0)
    expect(start.record.events).toHaveLength(1)
  })

  it('跨日、不同參與者、非遊玩階段及斷線恢復不串成同一條行為序列', () => {
    const initialA = startStudy('A1', 'A'),
      initialB = startStudy('B1', 'B')
    const pre = append(initialA, study[0], 'S', '前測點選')
    expect(marks(pre).some((m) => m.ok)).toBe(false)
    let a = play(submitted(pre, 'pre', [answer('test')]))
    a = append(a, study[0], 'N', '讀公告')
    a = append(a, study[0], 'system', 'offline')
    a = append(a, study[0], 'system', 'resume')
    a = append(a, study[0], 'S', '開原始資料')
    a = move(a, study, 1, 'wait')
    a = append(a, study[1], 'M', '比較同業')
    let b = play(submitted(initialB, 'pre', [answer('test')]))
    b = append(b, study[0], 'N', '讀公告')
    b = append(b, study[0], 'S', '開原始資料')
    const samples = [a.record, b.record]
    const segments = selected(samples, 'all', 'all', false)
    expect(segments.map((s) => [s.participant, s.codes.join('')])).toEqual([
      ['A1', 'N'],
      ['A1', 'SW'],
      ['A1', 'M'],
      ['B1', 'NS'],
    ])
    expect(selected(samples, 'B', '0', false).map((s) => s.codes)).toEqual([['N', 'S']])
    expect(selected(samples, 'A', '1', false)).toEqual([])
    expect(initialA.record.events).toHaveLength(1)
    expect(initialB.record.events).toHaveLength(1)
    expect(initialA.ledger.positions).not.toBe(initialB.ledger.positions)
  })
})
