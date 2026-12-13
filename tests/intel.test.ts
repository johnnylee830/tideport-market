import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { createMarket } from '../src/market'
import { intelligence, forewarning, lessonForDay } from '../src/history/intel'
import type { Day } from '../src/contracts'

const free = createMarket('free', 0)
const story = createMarket('story', 0)
const pilot = createMarket('study', 0, undefined, 10)
const study = createMarket('study', 0)
function on(date: string, days = free) {
  const day = days.find((d) => d.date === date)
  if (!day) throw new Error('日期不存在 ' + date)
  return day
}
const agenda = (day: Day) => intelligence(day, false).filter((row) => row.channel === 'calendar')

describe('收盤後的多管道情報', () => {
  it('每天連同頭條及朋友有七至八則，原文、風險及群聊均有來源說明', () => {
    for (const day of [...free, ...story, ...pilot, ...study]) {
      const rows = intelligence(day, false)
      const ok =
        rows.length >= 5 &&
        rows.length <= 6 &&
        new Set(rows.map((row) => row.id)).size === rows.length &&
        rows.every(
          (r) =>
            r.published <= day.date &&
            r.evidence &&
            r.body &&
            r.source &&
            r.lesson &&
            (r.channel === 'calendar' ? r.due && r.due > day.date && r.due <= day.nextDate : !r.due),
        ) &&
        rows.some((r) => r.channel === 'phone' && r.tag === '虛構傳聞' && !r.url) &&
        rows.some((r) => r.channel === 'phone' && r.tag === '教學推估' && !r.url) &&
        rows.some((r) => r.channel === 'news' && r.tag === '企業公告' && r.url) &&
        rows.some((r) => r.channel === 'calendar') &&
        forewarning(day, false)
      if (!ok) throw new Error('情報日期、來源或分類錯誤 ' + day.date)
    }
    expect(
      new Set(story.map((d) => intelligence(d, false).find((x) => x.tag === '虛構傳聞')!.body)).size,
    ).toBe(36)
  })

  it('開場、休市夜與最後一晚的教材均反映當日成交規則', () => {
    for (const d of [free[0], on('2020-02-17'), story.at(-1)!]) {
      const content = JSON.stringify([d.news, ...intelligence(d, false)])
      expect(content).not.toMatch(/等到復市才處理|仍須等下一次開盤|開盤才成交|按開盤價成交/)
      expect(content).toContain('成交')
    }
  })

  it('完全不使用未來行情，休市日收盤報仍標示最後開市日', () => {
    for (const d of [...story, ...pilot]) {
      const guard = new Proxy(d, {
        get(target, key, receiver) {
          if (['nextOpen', 'nextClose', 'trail', 'settleDate'].includes(String(key)))
            throw Error('未來資訊')
          return Reflect.get(target, key, receiver)
        },
      })
      expect(intelligence(guard, true)).toEqual(intelligence(d, true))
      expect(forewarning(guard, true)).toBe(forewarning(d, true))
      expect(lessonForDay(guard)).toBe(lessonForDay(d))
    }
    expect(intelligence(on('2020-02-17'), false).find((r) => r.tag === '行情整理')?.published).toBe(
      '2020-02-14',
    )
  })

  it('研究使用化名，不露出真名、代號、外連，十日及完整研究共用同日資料', () => {
    for (const d of [...study, ...pilot]) {
      const rows = intelligence(d, true)
      expect(JSON.stringify([rows, forewarning(d, true)])).not.toMatch(
        /AAPL|NVDA|TSM|JPM|PFE|SPY|\bKO\b|蘋果|輝達|台積電|可口可樂|摩根大通|輝瑞|標普|https?:|\{[A-Z]+\}/,
      )
      expect(rows.every((r) => !r.url)).toBe(true)
      const full = intelligence(on(d.date, study), true)
      expect(rows.filter((r) => r.channel !== 'calendar')).toEqual(
        full.filter((r) => r.channel !== 'calendar'),
      )
    }
    expect(forewarning(on('2020-08-28', pilot), true)).toContain('晴川電子')
    expect(lessonForDay(on('2020-08-28'))).toBe('split')
    expect(lessonForDay(on('2022-06-15'))).toBe('rates')
    expect(lessonForDay(on('2023-05-24'))).toBe('report')
  })

  it('只在預告公開後提示。三次拆股、季報和利率會議皆不能推回結果', () => {
    for (const [published, due, pattern] of [
      ['2020-07-30', '2020-08-31', /一拆四/],
      ['2021-05-21', '2021-07-20', /一拆四/],
      ['2024-05-22', '2024-06-10', /一拆十/],
      ['2021-06-23', '2021-07-21', /第二季財報/],
      ['2023-05-03', '2023-05-24', /財報說明會/],
      ['2024-05-01', '2024-05-22', /財報說明會/],
      ['2022-03-10', '2022-04-12', /物價/],
    ] as const) {
      const day = on(published)
      const before = free[free.indexOf(day) - 1]
      expect(agenda({ ...before, nextDate: due }).some((r) => r.tag !== '風險提醒' && r.due === due)).toBe(
        false,
      )
      expect(agenda({ ...day, nextDate: due }).find((r) => r.due === due)?.title).toMatch(pattern)
    }
    expect(forewarning(on('2022-03-15'), false)).toContain('2022-03-16')
    expect(forewarning(on('2025-04-16'), false)).toContain('法說會')
    expect(JSON.stringify(agenda(on('2022-06-14')))).not.toMatch(/升息|三碼|0\.75/)
    expect(JSON.stringify(agenda(on('2024-05-21')))).not.toContain('一拆十')
    expect(agenda(on('2020-03-16', pilot)).some((r) => r.due === '2020-03-18')).toBe(false)
    expect(agenda(on('2020-02-17', pilot)).some((r) => r.due === '2020-03-15')).toBe(false)
    expect(agenda(on('2020-02-17', story)).every((r) => r.tag === '風險提醒')).toBe(true)
  })

  it('原始公告與事前排程都有可查閱的文件索引', () => {
    const docs = readFileSync('docs/市場事件索引.md', 'utf8')
    const links = new Set(
      [...free, ...story, ...pilot].flatMap((day) =>
        intelligence(day, false).flatMap((row) => (row.url ? [row.url] : [])),
      ),
    )
    expect(links.size).toBeGreaterThan(35)
    expect([...links].filter((url) => !docs.includes(url))).toEqual([])
  })
})
