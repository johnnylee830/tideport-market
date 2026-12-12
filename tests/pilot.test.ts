import { describe, expect, it } from 'vitest'
import {
  STUDY_VERSION,
  studyDaysOf,
  type Activity,
  type Answer,
  type Day,
  type Group,
} from '../src/contracts'
import { netWorth, overview, plan, transact } from '../src/finance'
import { isCheckpoint, move, newGame, roles, submitted, type Game } from '../src/game'
import { createMarket } from '../src/market'

const story = createMarket('story', 0)
const pilot = createMarket('story', 0, undefined, 10)
const research = createMarket('study', 0)
const shortResearch = createMarket('study', 0, undefined, 10)
const play = (g: Game): Game => ({ ...g, phase: 'play' })

function study(days: Day[], group: Group, studyDays?: 10 | 36) {
  const activity: Activity = {
    participant: 'sample-' + group,
    roleId: roles[0].id,
    code: 'LOCAL',
    group,
    version: STUDY_VERSION,
    ...(studyDays ? { studyDays } : {}),
  }
  return newGame('study', 0, days, 0, activity)
}

const answer = (id: string): Answer => ({
  id,
  question: '哪些證據值得留意？',
  answer: '公司聲明',
  reason: '查證消息發表日期。',
  confidence: 3,
})

describe('10 日試玩與 36 日戰役共用市場歷史', () => {
  it.each(['story', 'study'] as const)('%s 省略部分決策，但保留六章及逐日行情', (mode) => {
    const full = mode === 'story' ? story : research
    const short = mode === 'story' ? pilot : shortResearch
    expect(full).toHaveLength(36)
    expect(short).toHaveLength(10)
    expect(short[0].date).toBe(full[0].date)
    expect(short.at(-1)!.date).toBe(full.at(-1)!.date)
    expect(short.at(-1)!.nextDate).toBe(full.at(-1)!.nextDate)
    expect(short.at(-1)!.nextDate).toBe('2026-12-11')
    expect(short.map((day) => day.date)).toEqual(
      [1, 4, 7, 10, 13, 17, 20, 25, 31, 36].map((day) => full[day - 1].date),
    )
    expect([...new Set(short.map((day) => day.chapter))]).toEqual([0, 1, 2, 3, 4, 5])
    expect(new Set(short.map((day) => day.date)).size).toBe(10)
    for (const [i, day] of short.entries()) {
      const original = full.find((d) => d.date === day.date)!
      expect(original).toBeDefined()
      expect(day.chapter).toBe(original.chapter)
      expect(day.close).toEqual(original.close)
      expect(day.history).toEqual(original.history)
      expect(day.nextOpen).toEqual(original.nextOpen)
      expect(day.settleDate).toBe(original.settleDate)
      expect(day.nextDate > day.date).toBe(true)
      expect(day.nextDate).toBe(short[i + 1]?.date ?? full.at(-1)!.nextDate)
      expect(day.nextClose).toEqual(short[i + 1]?.close ?? full.at(-1)!.nextClose)
    }
    const tape = (days: Day[]) => days.flatMap((d) => d.trail)
    expect(tape(short)).toEqual(tape(full))
    expect(createMarket(mode, 0, undefined, 36).map((d) => d.date)).toEqual(full.map((d) => d.date))
  })

  it('試玩與研究日期、價格一致，研究活動仍採化名與遮蔽的來源', () => {
    for (const [i, day] of shortResearch.entries()) {
      expect(day.date).toBe(pilot[i].date)
      expect(day.close).toEqual(pilot[i].close)
      expect(day.nextOpen).toEqual(pilot[i].nextOpen)
      expect(day.news).toEqual(research.find((d) => d.date === day.date)!.news)
      expect(day.news.url).toBeUndefined()
    }
  })

  it.each(roles.map((role, index) => [index, role] as const))(
    '角色 %i 的支出不因決策日減少而消失或重複',
    (index, role) => {
      let game = play(newGame('story', index, pilot))
      const checks: number[] = []
      for (const [i, day] of pilot.entries()) {
        expect(game.ledger.date).toBe(day.date)
        if (isCheckpoint(game)) checks.push(i + 1)
        game = move(game, pilot, pilot.length, 'sleep')
        const expenses = role.bills
          .filter((b) => b.date <= day.nextDate)
          .reduce((sum, b) => sum + b.amount, 0)
        expect(game.ledger.cash).toBe(role.cash - expenses)
        expect(game.ledger.date).toBe(day.nextDate)
        expect(game.receipts[i]).toMatchObject({ index: i, date: day.nextDate, count: 1 })
      }
      expect(game.ledger.entries.slice(1).map((e) => [e.date, e.amount])).toEqual(
        role.bills.map((bill) => [bill.date, -bill.amount]),
      )
      expect(checks).toEqual([3, 7])
      expect(game.phase).toBe('transfer')
      expect(game.record.decisions).toHaveLength(10)
      expect(submitted(game, 'transfer', [answer('t1'), answer('t2')]).phase).toBe('reflect')
    },
  )

  it('跨段委託只在最近開盤成交，兩個長度採相同交易與合約後的資金及持股一致', () => {
    const gap = pilot.find((d, i) => i > 0 && d.nextDate !== d.settleDate)!
    expect(gap).toBeDefined()
    function replay(days: Day[]) {
      let game = play(newGame('story', 0, days))
      for (const op of [
        { type: 'deposit', amount: 1000 },
        { type: 'bond', amount: 1500 },
        { type: 'loan', amount: 1200 },
      ] as const) {
        const result = transact(game.ledger, days[0].close, op)
        expect(result.ok).toBe(true)
        game = { ...game, ledger: result.ledger }
      }
      for (const [i, day] of days.entries()) {
        if (!i || day.date === gap.date) {
          const order = plan(
            game.ledger,
            !i ? { side: 'buy', sym: 'SPY', value: 800 } : { side: 'buy', sym: 'TSM', value: 400 },
          )
          expect(order.ok).toBe(true)
          game = { ...game, ledger: order.ledger }
        }
        game = move(game, days, i + 1, 'sleep')
        expect(game.receipts[i].end).toBe(netWorth(game.ledger, day.nextClose))
      }
      return game
    }
    const trial = replay(pilot)
    const full = replay(story)
    const { ledger } = trial
    expect(ledger.trades).toHaveLength(2)
    expect(ledger.trades[1]).toMatchObject({ date: gap.settleDate, price: gap.nextOpen.TSM, amount: 400 })
    expect(ledger.positions.TSM.shares).toBeCloseTo(400 / gap.nextOpen.TSM, 7)
    expect(ledger.positions).toEqual(full.ledger.positions)
    expect(ledger.entries).toEqual(full.ledger.entries)
    expect(ledger.funds).toEqual([])
    expect(ledger.loan).toBeNull()
    expect(ledger.interest).toBe(7.28)
    expect(overview(ledger, pilot.at(-1)!.nextClose)).toMatchObject({
      cash: 2307.28,
      expenses: 6500,
      debt: 0,
      arrears: 0,
    })
    expect(trial.receipts.at(-1)!.end).toBe(full.receipts.at(-1)!.end)
    const byDate = new Map(ledger.history.map((point) => [point.date, point.value]))
    expect(byDate.size).toBe(ledger.history.length)
    for (const round of full.receipts.filter((r) => byDate.has(r.date))) {
      expect(byDate.get(round.date)).toBe(round.end)
    }
    expect(pilot.every((day) => day.trail.every((q) => byDate.has(q.date)))).toBe(true)
  })
})

describe('試玩與正式研究進度', () => {
  it('一般戰役自動記住長度，舊活動預設 36 日，研究活動長度不符時拒絕進場', () => {
    expect(newGame('story', 0, pilot).record.activity.studyDays).toBe(10)
    expect(studyDaysOf(newGame('story', 0, story).record.activity)).toBe(36)
    expect(studyDaysOf(study(research, 'A').record.activity)).toBe(36)
    expect(() => study(shortResearch, 'A')).toThrow(/決策日數不符/)
    expect(() => study(research, 'B', 10)).toThrow(/決策日數不符/)
    expect(() => study(shortResearch, 'B', 36)).toThrow(/決策日數不符/)
  })

  it.each([10, 36] as const)('%i 日施測保留分組、決策證據與續玩進度', (length) => {
    const days = length === 10 ? shortResearch : research
    const expectedChecks = length === 10 ? [3, 7] : [3, 9, 15, 21, 27, 33]
    // Omit studyDays on the full run to cover activities created before the pilot.
    const a = study(days, 'A', length === 10 ? 10 : undefined)
    const b = study(days, 'B', length)
    expect(a.ledger).toEqual(b.ledger)
    for (const g of [a, b]) {
      expect(g.phase).toBe('pre')
      expect(studyDaysOf(g.record.activity)).toBe(length)
      let game = submitted(g, 'pre', [answer('p')])
      expect(game.phase).toBe('guide')
      game = play(game)
      for (const [i, day] of days.entries()) {
        expect(game.phase).toBe('play')
        expect(game.i).toBe(i)
        expect(game.ledger.date).toBe(day.date)
        expect(isCheckpoint(game)).toBe(expectedChecks.includes(i + 1))
        if (isCheckpoint(game)) game = { ...game, note: '先看現金需求', confidence: 4 }
        // A long target must never bypass an assigned decision in study mode.
        game = move(game, days, days.length, 'wait')
        if (i + 1 === length / 2) game = JSON.parse(JSON.stringify(game)) as Game
        expect(game.record.decisions).toHaveLength(i + 1)
        expect(game.record.decisions[i]).toMatchObject({ day: i, date: day.date, action: '主動觀望' })
      }
      expect(game.phase).toBe('transfer')
      expect(game.record.activity.group).toBe(g.record.activity.group)
      expect(studyDaysOf(game.record.activity)).toBe(length)
      expect(game.record.decisions.filter((d) => d.reason).map((d) => d.day + 1)).toEqual(expectedChecks)
      const steps = game.record.events.filter((e) => e.code === 'W')
      expect(steps.map((e) => [e.day, e.date, e.chapter])).toEqual(
        days.map((d, i) => [i, d.date, d.chapter]),
      )
      expect(game.receipts).toHaveLength(length)
      expect(game.record.events.map((e) => e.index)).toEqual(game.record.events.map((_, i) => i))
      expect(move(game, days, length, 'wait')).toBe(game)
      game = submitted(game, 'transfer', [answer('t1'), answer('t2')])
      expect(game.phase).toBe('post')
      game = submitted(game, 'post', [answer('post')])
      expect(game.phase).toBe('reflect')
      expect(game.record).toMatchObject({
        completed: false,
        pre: [answer('p')],
        transfer: [answer('t1'), answer('t2')],
        post: [answer('post')],
      })
    }
  })
})
