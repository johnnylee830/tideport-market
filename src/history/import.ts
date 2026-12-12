import { symbols, type Quote, type Prices, type Sym } from '../contracts'
import { tradingDates } from './calendar'

const header = 'date,symbol,open,close'
export function exportHistoryTemplate(): string {
  return (
    [header, ...tradingDates.flatMap((date) => symbols.map((sym) => date + ',' + sym + ',,'))].join(
      '\r\n',
    ) + '\r\n'
  )
}

function numberField(text: string, line: number): number {
  const n = Number(text)
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(text) || !Number.isFinite(n) || n < 0.0001 || n > 1e7)
    throw new Error('CSV 第 ' + line + ' 列的價格無效，請使用正數，勿填貨幣符號或千分位。')
  return n
}

// This deliberately accepts only a strict four-column export. It never fills a
// missing price from a future session, another symbol, or the teaching model.
export function importHistory(csv: string): Quote[] {
  if (csv.length > 3_000_000) throw new Error('CSV 過大，請只提供指定期間和七個標的的日線。')
  const lines = csv
    .replace(/^\uFEFF/, '')
    .trim()
    .split(/\r?\n/)
  const fields = (row: string) =>
    row.split(',').map((x) =>
      x
        .trim()
        .replace(/^"([^"]*)"$/, '$1')
        .trim(),
    )
  if (fields(lines[0]).join(',').toLowerCase() !== header)
    throw new Error('CSV 首列須為 date,symbol,open,close，日期格式 YYYY-MM-DD。')
  const byDate = new Map<string, Quote>(
    tradingDates.map((date) => [date, { date, open: {} as Prices, close: {} as Prices }]),
  )
  for (let i = 1; i < lines.length; i++) {
    const values = fields(lines[i])
    const [date, code, open, close] = values
    const q = byDate.get(date),
      sym = code?.toUpperCase() as Sym
    if (values.length !== 4 || !q || !symbols.includes(sym))
      throw new Error('CSV 第 ' + (i + 1) + ' 列日期、欄位或代號錯誤。請對照範本中的美股交易日與標的。')
    if (q.open[sym] !== undefined) throw new Error('重複行情：' + date + ' ' + sym)
    q.open[sym] = numberField(open, i + 1)
    q.close[sym] = numberField(close, i + 1)
  }
  for (const row of byDate.values()) {
    for (const sym of symbols)
      if (row.open[sym] === undefined)
        throw new Error('缺少行情：' + row.date + ' ' + sym + '。不會自動以其他行情填補。')
  }
  return Array.from(byDate.values())
}
