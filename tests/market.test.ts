import { describe, it, expect } from 'vitest'
import { createMarket, exportHistoryTemplate, importHistory, stocks } from '../src/market'
import { tradingDates } from '../src/history/calendar'
import { symbols } from '../src/contracts'

const story = createMarket('story', 0)
const study = createMarket('study', 97)
const free = createMarket('free', 0)

describe('交易日與隔夜成交', () => {
  it('完整年度、臨時休市及跨假日順序', () => {
    const count = [2020, 2021, 2022, 2023, 2024, 2025].map(
      (y) => tradingDates.filter((d) => d.startsWith(String(y))).length,
    )
    expect(count).toEqual([253, 252, 251, 250, 252, 250])
    expect(tradingDates).not.toContain('2025-01-09')
    expect(tradingDates).not.toContain('2022-06-20')
    expect(tradingDates).toContain('2021-12-31')
    expect(story[32].settleDate).toBe('2025-04-21')
    expect(free.length).toBe(tradingDates.length - 1)
    expect(free[0].date).toBe('2019-10-01')
    expect(free.at(-1)?.date).toBe('2026-12-10')
    expect(free.at(-1)?.settleDate).toBe('2026-12-11')
  })
  it('休市夜沿用週五最後成交，無假開盤', () => {
    const day = story[6]
    expect(day.date).toBe('2020-02-17')
    expect(day.history.at(-1)?.date).toBe('2020-02-14')
    expect(day.history.at(-1)?.close).toEqual(day.close)
    expect(day.settleDate).toBe('2020-02-18')
    expect(day.nextOpen).toEqual(story[7].open)
    expect(day.nextOpen.AAPL).not.toBe(day.close.AAPL)
    expect(day.trail.map((q) => q.date)).toEqual(['2020-02-18'])
    expect(day.news.url).toContain('investor-update-on-quarterly-guidance')
    expect(day.news.body).toContain('休市')
  })
  it('每次跳轉都含全部中間交易日，但可見歷史只到當晚', () => {
    expect(story).toHaveLength(36)
    expect(story.map((d) => d.chapter)).toEqual(Array.from({ length: 36 }, (_, i) => Math.floor(i / 6)))
    const first = tradingDates.indexOf(story[0].date)
    expect(story.flatMap((d) => d.trail.map((q) => q.date))).toEqual(tradingDates.slice(first + 1))
    for (const [n, day] of story.entries()) {
      expect(day.settleDate).toBe(day.trail[0].date)
      expect(day.nextOpen).toEqual(day.trail[0].open)
      expect(day.nextClose).toEqual(day.trail.at(-1)?.close)
      if (n < 35) expect(day.nextDate).toBe(story[n + 1].date)
      expect(day.news.source.slice(-10) <= day.date).toBe(true)
      expect(day.history.every((q) => q.date <= day.date)).toBe(true)
      expect(day.history.length).toBeLessThanOrEqual(60)
      expect(day.news.chat.length).toBeGreaterThan(10)
    }
    expect(new Set(story.map((d) => d.news.url).filter(Boolean)).size).toBeGreaterThanOrEqual(20)
  })
})

describe('以同一市場公平比較', () => {
  it('化名版無公司真名或來源網址，價格與故事、自由版一致', () => {
    for (const [i, d] of study.entries()) {
      expect(d.news.url).toBeUndefined()
      const visible = [d.news.source, d.news.sourceText, d.news.body, d.news.title, d.news.chat].join(' ')
      expect(visible).not.toMatch(/AAPL|NVDA|TSM|JPM|PFE|SPY|\bKO\b|https:\/\/|[{}]/)
      for (const sym of symbols) expect(visible).not.toContain(stocks[sym].name)
      expect(d.close).toEqual(story[i].close)
      expect(d.nextOpen).toEqual(story[i].nextOpen)
      expect(d.close).toEqual(free.find((f) => f.date === d.date)?.close)
      expect(d.trail).toEqual(story[i].trail)
    }
  })
  it('分割日無額外除價或無效報價，資產不會憑空減九成', () => {
    for (const [date, sym] of [
      ['2020-08-31', 'AAPL'],
      ['2021-07-20', 'NVDA'],
      ['2024-06-10', 'NVDA'],
    ] as const) {
      const d = free.find((q) => q.settleDate === date)!
      expect(d.nextOpen[sym] / d.close[sym]).toBeGreaterThan(0.75)
      expect(d.nextOpen[sym] / d.close[sym]).toBeLessThan(1.25)
    }
    expect(
      free.every((d) =>
        symbols.every((sym) => d.open[sym] > 0 && d.close[sym] > 0 && Number.isFinite(d.close[sym])),
      ),
    ).toBe(true)
  })
  it('相同種子重播一致，假設情境可有不同路徑', () => {
    const first = createMarket('free', 321)
    expect(first.map((d) => d.close.NVDA)).toEqual(createMarket('free', 321).map((d) => d.close.NVDA))
    expect(first[560].open).not.toEqual(free[560].open)
    expect(first[560].open).not.toEqual(createMarket('free', 322)[560].open)
  })
})

describe('外部行情匯入', () => {
  const template = exportHistoryTemplate()
  const csv = template.replaceAll(',,\r\n', ',2.75,3.50\r\n')
  it('順序、BOM 及 CSV 引號不影響價格，匯入檔優先', () => {
    const [header, ...rows] = csv.trim().split('\r\n')
    const quotes = importHistory(
      '\uFEFF' + header + '\n' + rows.reverse().join('\n').replace('SPY', '"SPY"'),
    )
    const days = createMarket('free', 109, quotes)
    expect(days[1].nextOpen.AAPL).toBe(2.75)
    expect(days[1500].close.NVDA).toBe(3.5)
    expect(days[1500].history.at(-1)?.open.PFE).toBe(2.75)
    expect(() => createMarket('free', 0, quotes.slice(1))).toThrow(/不完整/)
  })
  it('拒絕未知代碼、休市日、錯誤價格、重複及遺漏，禁止自動填補', () => {
    expect(() => importHistory(template)).toThrow(/價格/)
    expect(() => importHistory(csv.replace('AAPL', 'ABC'))).toThrow(/代號/)
    expect(() => importHistory(csv.replace('2019-10-01', '2020-02-17'))).toThrow(/日期/)
    for (const n of ['-2', 'Infinity', 'NaN', '0', '=123', '1e+301']) {
      expect(() => importHistory(csv.replace('2.75', n))).toThrow(/價格/)
    }
    expect(() => importHistory(csv + csv.split('\n')[1])).toThrow(/重複/)
    expect(() => importHistory(csv.split('\n').slice(0, -2).join('\n'))).toThrow(/缺少/)
  })
})
