import { useState } from 'react'
import { ArrowUpRight, ChevronRight, BellRing, ArrowDownRight } from 'lucide-react'
import { symbols, type Sym, type Day, type Log } from './contracts'
import { rel, pct, type Game } from './game'
import { stocks } from './market'
import {
  coverPrice,
  money,
  orderText,
  OrderTicket,
  overview,
  positionGain,
  priceText,
  sharesText,
  sideName,
  type Ledger,
} from './finance'
export const company = (s: Sym, study: boolean) => (study ? stocks[s].alias : stocks[s].name)
export const ticker = (s: Sym, study: boolean) => (study ? 'TP0' + (symbols.indexOf(s) + 1) : s)
export const moveToday = (d: Day, s: Sym) => rel(d.close[s], (d.history.at(-2)?.close ?? d.open)[s])
export const Color = ({ n, value }: { n: number; value?: string }) => (
  <span className={n < 0 ? 'negative' : n > 0 ? 'mint' : 'muted'}>{value ?? pct(n)}</span>
)

export function Graph({
  series,
  other,
  dates,
  absolute = false,
}: {
  series: number[]
  other?: number[]
  dates: string[]
  absolute?: boolean
}) {
  const [at, hover] = useState<number | null>(null)
  if (series.length < 2) return <p className="empty">下次結算後，這裡會顯示變化。</p>
  const all = series.concat(other ?? []),
    min = Math.min(...all),
    max = Math.max(...all),
    range = max - min || 1
  const X = (i: number) => 12 + (481 * i) / (series.length - 1),
    Y = (v: number) => 15 + (158 * (max - v)) / range
  const points = (values: number[]) => values.map((v, i) => X(i) + ',' + Y(v)).join(' ')
  const j = Math.min(at ?? series.length - 1, series.length - 1)
  const fmt = (v: number) => (absolute ? money(v) : pct(v))
  return (
    <div className="graph">
      <div className="row">
        <span>{dates[j]}</span> <b className="mint">{fmt(series[j])}</b>
        {other && <span className="gold">大盤 {pct(other[j])}</span>}
      </div>
      <svg
        role="img"
        aria-label="走勢圖，可拖曳下方時間軸查看數值"
        viewBox="0 0 505 189"
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          hover(
            Math.min(
              series.length - 1,
              Math.max(0, Math.round(((e.clientX - r.left) / r.width) * (series.length - 1))),
            ),
          )
        }}
      >
        <defs>
          <linearGradient id="sea" x2="0" y2="1">
            <stop offset="0%" stopColor="#5effcf" stopOpacity=".27" />
            <stop offset="100%" stopColor="#6cfad8" stopOpacity=".01" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3, 4].map((i) => (
          <path key={i} d={'M12 ' + (15 + 39.5 * i) + 'h481'} stroke="#334869" strokeDasharray="5 5" />
        ))}
        <polygon points={'12,184 ' + points(series) + ' 493,184'} fill="url(#sea)" />
        {other && <polyline fill="none" stroke="#ffc36d" strokeWidth="2.5" points={points(other)} />}
        <polyline fill="none" stroke="#62ebc8" strokeWidth="3" points={points(series)} />
        <path d={'M' + X(j) + ' 10V184'} stroke="#bbc9e6" strokeDasharray="4 5" />
        <circle cx={X(j)} cy={Y(series[j])} r="5" stroke="#00262e" strokeWidth={2} fill="white" />
      </svg>
      <input
        aria-label="查看歷史報價日期"
        type="range"
        min="0"
        max={series.length - 1}
        value={j}
        onChange={(e) => hover(+e.target.value)}
      />
      <div className="row muted">
        <span>{dates[0]}</span>
        <span>{dates.at(-1)}</span>
      </div>
    </div>
  )
}
type Props = {
  game: Game
  day: Day
  log: Log
  update: (l: Ledger) => void
  sym: Sym
  select: (s: Sym) => void
  patch: (p: Partial<Game>) => void
  learnShort?: () => void
}
export function Trading({ game, day, sym, select, log, update, patch, learnShort }: Props) {
  const [range, period] = useState(20),
    [vs, compare] = useState(true)
  const l = game.ledger,
    study = game.mode === 'study',
    focus = stocks[sym]
  const hist = day.history.slice(-range)
  const prices = (k: Sym) => hist.map((v) => rel(v.close[k], hist[0].close[k]))
  const pos = l.positions[sym],
    r = moveToday(day, sym)
  return (
    <div className="markets">
      <section className="paper stocklist">
        <h3>行情看板</h3>
        {symbols.map((s) => (
          <button
            className={sym === s ? 'current' : ''}
            aria-pressed={sym === s}
            key={s}
            onClick={() => select(s)}
          >
            <span>
              <b>{company(s, study)}</b>
              <sub>
                {ticker(s, study)}{' '}
                {l.positions[s].shares < 0 ? '・空' : l.positions[s].shares > 0 ? '・多' : ''}{' '}
                {l.orders.some((o) => o.sym === s) ? '・已擬單' : ''}
              </sub>
            </span>
            <span>
              {priceText(day.close[s])}
              <sub>
                <Color n={moveToday(day, s)} />
              </sub>
            </span>
          </button>
        ))}
      </section>
      <section className="paper pad">
        <div className="row">
          <small>
            {ticker(sym, study)}　/　{focus.sector}
          </small>
          <span className="tag">USD</span>
        </div>
        <div className="row">
          <h2>{company(sym, study)}</h2>
          <b className="quote">{priceText(day.close[sym])}</b>
        </div>
        <div className="row muted">
          <span>{day.history.at(-1)?.date} 收盤</span>
          <Color n={r} />
        </div>
        <p>{focus.description}</p>
        <div className="segments">
          {[5, 20, 60].map((n) => (
            <button
              key={n}
              className={range === n ? 'picked' : ''}
              onClick={() => {
                period(n)
                log('M', '切換比較期間', String(n))
              }}
            >
              {n} 日
            </button>
          ))}
          {sym !== 'SPY' && (
            <button
              className={vs ? 'picked' : ''}
              onClick={() => {
                compare(!vs)
                log('M', '切換大盤比較', String(!vs))
              }}
            >
              大盤對照
            </button>
          )}
        </div>
        <Graph
          key={sym + range}
          dates={hist.map((v) => v.date)}
          series={prices(sym)}
          other={vs && sym !== 'SPY' ? prices('SPY') : undefined}
        />
        <p className="muted">以期間首日為 0%，顯示累計漲跌幅。上方報價旁為單日漲跌幅。</p>
        <div className="row">
          <span>
            {pos.shares < 0 ? '空單' : '持有'} {sharesText(Math.abs(pos.shares))} 股
          </span>
          <span>均價 {money(pos.cost)}</span>
        </div>
        {pos.shares < 0 && (
          <div className="row gold">
            <span>強制回補價</span>
            <b>{priceText(coverPrice(pos.cost))}</b>
          </div>
        )}
        {game.mode === 'free' && (
          <label className="row">
            <BellRing size={18} /> 快轉提醒
            <select
              aria-label="漲跌幅提醒"
              value={game.alert?.sym === sym ? game.alert.pct : 0}
              onChange={(e) => patch({ alert: +e.target.value ? { sym, pct: +e.target.value } : null })}
            >
              <option value={0}>未設定</option>
              {[1, 3, 5, 10].map((x) => (
                <option value={x} key={x}>
                  單日漲跌 {x}%
                </option>
              ))}
            </select>
          </label>
        )}
      </section>
      <section className="paper pad">
        <div className="row">
          <h3>今日現價委託</h3>
          <b className="gold">{ticker(sym, study)}</b>
        </div>
        <OrderTicket ledger={l} sym={sym} day={day} log={log} onChange={update} learnShort={learnShort} />
        {l.orders.map((order) => (
          <button key={order.sym} className="barlink tf-order" onClick={() => select(order.sym)}>
            <span>
              {company(order.sym, study)}
              <sub>{orderText(order, day.close)}</sub>
            </span>
            <ChevronRight />
          </button>
        ))}
      </section>
    </div>
  )
}
export function Portfolio({ game, day, select }: Pick<Props, 'game' | 'day' | 'select'>) {
  const l = game.ledger,
    study = game.mode === 'study',
    o = overview(l, day.close),
    held = symbols.filter((s) => l.positions[s].shares)
  return (
    <div className="two">
      <section className="paper pad">
        <small>MY PORTFOLIO</small>
        <h2>淨資產 {money(o.worth)}</h2>
        <Graph absolute series={l.history.map((h) => h.value)} dates={l.history.map((h) => h.date)} />
        <div className="statistics">
          {[
            ['可用現金', o.available],
            ['委託保留', o.reserved],
            ['多單市值', o.longs],
            ['空單回補市值', -o.shorts],
            ['空單現金擔保', o.margin],
            ['凍結賣出款', o.proceeds],
            ['定存與公債', o.deposits + o.bonds],
            ['貸款與生活欠款', o.debt + o.arrears - o.shortDebt],
            ['回補欠款', o.shortDebt],
            ['未實現損益', o.unrealized],
            ['已實現交易損益', l.realized],
            ['到期支出', o.expenses],
          ].map(([h, v]) => (
            <div key={h}>
              {h}
              <b>{money(Number(v))}</b>
            </div>
          ))}
        </div>
        {(o.margin > 0 || o.shortDebt > 0) && (
          <p className="muted">
            空單以擔保加凍結賣出款，再扣除回補市值計入淨資產。回補欠款可到銀行的資金日曆補繳。
          </p>
        )}
      </section>
      <section className="paper pad tf-positions">
        <h3>多空部位</h3>
        {!held.length && <p>目前沒有部位。在市場擬單，睡覺或快轉時確認後就會按當日畫面價成交。</p>}
        {held.map((s) => {
          const p = l.positions[s],
            gain = positionGain(p, day.close[s])
          return (
            <button key={s} className="barlink" onClick={() => select(s)}>
              <span>
                {company(s, study)}　{p.shares < 0 ? '空單' : '多單'} {sharesText(Math.abs(p.shares))} 股
                <sub>
                  均價 {money(p.cost)}　{p.shares < 0 ? '回補市值' : '市值'}{' '}
                  {money(day.close[s] * Math.abs(p.shares))}
                </sub>
                {p.shares < 0 && (
                  <sub className="gold">收盤達 {priceText(coverPrice(p.cost))} 強制回補</sub>
                )}
              </span>
              <Color n={gain} value={money(gain)} />
            </button>
          )
        })}
        <h3>成交簿</h3>
        {!l.trades.length && <p className="muted">還沒有成交紀錄。</p>}
        {[...l.trades].reverse().map((t, i) => (
          <p className="row" key={i}>
            <span>
              {t.date}　{company(t.order.sym, study)}
              <sub>
                {t.order.side === 'buy' || t.order.side === 'cover' ? (
                  <ArrowUpRight size={14} />
                ) : (
                  <ArrowDownRight size={14} />
                )}
                {t.reason === 'forced'
                  ? '強制回補'
                  : t.reason === 'final'
                    ? '期末回補'
                    : sideName[t.order.side]}{' '}
                {sharesText(t.shares)} 股 × {priceText(t.price)}
              </sub>
              {(t.order.side === 'cover' || t.order.side === 'sell') && (
                <sub>
                  實現損益 <Color n={t.pnl} value={money(t.pnl)} />
                </sub>
              )}
            </span>
            <b>{money(t.amount)}</b>
          </p>
        ))}
        <button className="primary wide" onClick={() => select(day.news.focus)}>
          前往市場 <ChevronRight />
        </button>
      </section>
    </div>
  )
}
