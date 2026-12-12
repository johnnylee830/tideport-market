import { symbols, type Day, type Mode, type Quote, type Stock, type Sym, type StudyDays } from './contracts'
import { decisionLabel, tradingDates } from './history/calendar'
import { reading, storyDates } from './history/editorial'
import { simulate } from './history/prices'

export { importHistory, exportHistoryTemplate } from './history/import'

export const stocks: Record<Sym, Stock> = {
  AAPL: {
    name: '蘋果',
    alias: '晴川電子',
    sector: '消費電子',
    description: '設計手機與個人裝置，也經營數位服務。銷售需求、組裝進度和晶片供應都會影響交貨。',
  },
  NVDA: {
    name: '輝達',
    alias: '極光運算',
    sector: '晶片設計',
    description: '設計圖形與運算晶片，交由其他廠商製造。客戶採購的時點和代工產能都可能改變營收。',
  },
  TSM: {
    name: '台積電 ADR',
    alias: '海嶼晶圓',
    sector: '晶圓代工',
    description: '為不同客戶生產晶片。這裡交易在美上市的存託股份，以美元報價，仍受到匯率與海外需求影響。',
  },
  KO: {
    name: '可口可樂',
    alias: '汽水工房',
    sector: '民生飲料',
    description: '透過裝瓶商和零售通路銷售飲料。餐廳人潮、原料成本、價格和包裝組合都可能改變業績。',
  },
  JPM: {
    name: '摩根大通',
    alias: '城南銀行',
    sector: '銀行金融',
    description: '經營存放款、投資銀行與市場交易。放款收益提高時，存款成本和壞帳風險也可能增加。',
  },
  PFE: {
    name: '輝瑞',
    alias: '朝日製藥',
    sector: '醫療製藥',
    description: '開發與銷售藥品。簽署合作、完成研究、獲准上市和產生銷售收入是不同階段。',
  },
  SPY: {
    name: '標普 500 ETF',
    alias: '廣域 500 ETF',
    sector: '大盤基準',
    description: '追蹤美國大型企業組合的基金，含多家科技公司。持有基金與個股時，可能重複投資同一家企業。',
  },
}
export const chapters = [
  {
    title: '風平浪靜',
    period: '2019 冬－2020 初',
    description: '先安排學費、預備金和可動用的本金。看看七個標的背後，有多少生意其實連在一起。',
  },
  {
    title: '休市日的消息',
    period: '2020 春',
    description: '市場還沒開，供應與需求的警訊已經傳來。你願意帶著多少持股過夜？',
  },
  {
    title: '復甦的速度',
    period: '2020 夏－2021 夏',
    description: '拆股改變每股報價，消費回溫改變營收。比較兩者對你手上資產的意義。',
  },
  {
    title: '利率改變了',
    period: '2022 春夏',
    description: '物價與利率接連改變，帳單依然有期限。重新估計要留下多少現金。',
  },
  {
    title: '每個人都在談 AI',
    period: '2023－2024',
    description: '財報和預測同時登上頭版。從設計到代工，檢視持股有多少共同風險。',
  },
  {
    title: '沒有標準劇本',
    period: '2025－2026',
    description: '銀行、晶片與消費走出不同步調。挑選你認為重要的證據，做出自己的最後安排。',
  },
]

function validHistory(rows: Quote[]) {
  if (
    rows.length !== tradingDates.length ||
    rows.some(
      (row, i) =>
        row.date !== tradingDates[i] ||
        symbols.some((sym) => [row.open[sym], row.close[sym]].some((n) => !Number.isFinite(n) || n <= 0)),
    )
  )
    throw new Error('行情不完整，請重新匯入完整交易日。')
  return rows
}

// Keep the same opening balance, last close and chapter boundaries as the full study.
// Filter decision dates only. Every intervening quote must still reach settlement.
export const pilotDates = [
  '2019-12-11',
  '2020-01-28',
  '2020-02-17',
  '2020-03-16',
  '2020-08-28',
  '2021-07-21',
  '2022-03-16',
  '2023-05-24',
  '2025-04-15',
  '2026-12-10',
]
const chapterStarts = [6, 12, 18, 24, 30].map((i) => storyDates[i])

export function createMarket(mode: Mode, seed: number, quotes?: Quote[], studyDays: StudyDays = 36): Day[] {
  const variant = mode === 'free' && !quotes && Number.isInteger(seed) && seed > 0 ? seed : 0
  const series = quotes ? validHistory(quotes) : simulate(variant)
  const decisionDates = new Set(studyDays === 10 ? pilotDates : storyDates)
  const indices = series.flatMap((q, i) =>
    i < series.length - 1 && (mode === 'free' || decisionDates.has(decisionLabel(q.date))) ? [i] : [],
  )
  if (mode !== 'free' && indices.length !== studyDays) throw new Error('決策日與交易日曆不符。')
  return indices.map((index, n) => {
    const bar = series[index],
      date = decisionLabel(bar.date)
    const nextIndex = indices[n + 1] ?? index + 1
    const next = series[nextIndex],
      settle = series[index + 1]
    const history = series.slice(Math.max(0, index - 59), index + 1)
    const chapter = chapterStarts.filter((first) => first <= date).length
    return {
      ...bar,
      date,
      chapter,
      history,
      news: reading(date, mode === 'study', stocks, history, variant),
      settleDate: settle.date,
      nextOpen: settle.open,
      nextDate: decisionLabel(next.date),
      nextClose: next.close,
      trail: series.slice(index + 1, nextIndex + 1),
    }
  })
}
