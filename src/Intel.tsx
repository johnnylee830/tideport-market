import { useId, useState } from 'react'
import {
  BookOpen,
  CalendarDays,
  ChevronDown,
  ExternalLink,
  FileSearch,
  Newspaper,
  Smartphone,
} from 'lucide-react'
import type { Day, LessonId, Log } from './contracts'
import { intelligence, type Channel, type IntelItem } from './history/intel'
import './intel.css'

type Props = {
  day: Day
  study: boolean
  log: Log
  initial?: Channel
  learn?: (id: LessonId) => void
}
const tabs = [
  { id: 'news', label: '新聞', icon: Newspaper },
  { id: 'phone', label: '手機', icon: Smartphone },
  { id: 'calendar', label: '事件日曆', icon: CalendarDays },
] as const

export function Intel(props: Props) {
  return <Desk key={props.day.date + '-' + props.initial} {...props} />
}

function Desk({ day, study, log, initial = 'news', learn }: Props) {
  const [channel, setChannel] = useState<Channel>(initial)
  const reports = intelligence(day, study)
  return (
    <section className="tp-intel" aria-label="今日情報">
      <div className="ti-head">
        <h2>市場情報</h2>
        <time dateTime={day.date}>{day.date}</time>
      </div>
      <div className="ti-tabs" role="group" aria-label="情報管道">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" aria-pressed={id === channel} onClick={() => setChannel(id)}>
            <Icon size={17} aria-hidden="true" /> {label}
            <span aria-hidden="true">{reports.filter((r) => r.channel === id).length}</span>
          </button>
        ))}
      </div>
      <p className="ti-context">
        {channel === 'calendar'
          ? '追蹤至 ' + day.nextDate + '　行程可能調整。風險提醒為教學情境。'
          : channel === 'phone'
            ? '群組內容為虛構。試算提醒採用假設金額。'
            : '企業剪報標明原始發布日。行情預設採教學模擬。'}
      </p>
      {reports
        .filter((r) => r.channel === channel)
        .map((item) => (
          <Report key={item.id} {...{ item, study, log, learn }} />
        ))}
    </section>
  )
}

function Report({ item, study, log, learn }: Pick<Props, 'study' | 'log' | 'learn'> & { item: IntelItem }) {
  const [open, setOpen] = useState(false)
  const [source, setSource] = useState(false)
  const uid = useId()
  const { id, channel, tag, title, published, due, body, evidence, lesson } = item
  const read = () => {
    if (!open) {
      const scheduled = channel === 'calendar'
      log(
        scheduled ? 'F' : 'N',
        scheduled ? '查看事件日曆' : channel === 'phone' ? '閱讀手機訊息' : '閱讀新聞剪報',
        JSON.stringify({ channel, id, tag, published, due }),
      )
    }
    setOpen(!open)
    setSource(false)
  }
  const verify = () => {
    if (!source)
      log('S', '查閱情報來源', JSON.stringify({ channel: 'source', from: channel, id, tag, published, due }))
    setSource(!source)
  }
  return (
    <article className="ti-item" data-channel={channel}>
      <button className="ti-title" type="button" onClick={read} aria-expanded={open} aria-controls={uid}>
        <span>
          <span className="ti-tag">{tag}</span>
          <time dateTime={due ?? published}>{due ?? published}</time>
          <b>{title}</b>
        </span>
        <ChevronDown aria-hidden="true" size={20} />
      </button>
      <div className="ti-content" id={uid} hidden={!open}>
        <p>{body}</p>
        <div className="ti-actions">
          <button type="button" onClick={verify} aria-expanded={source} aria-controls={uid + '-source'}>
            <FileSearch size={16} />
            {source ? '收起來源' : '查閱來源'}
          </button>
          {learn && (
            <button type="button" onClick={() => learn(lesson)}>
              <BookOpen size={16} />
              相關課程
            </button>
          )}
        </div>
        <div className="ti-evidence" id={uid + '-source'} hidden={!source}>
          <b>{item.source}</b>　<time dateTime={published}>{published}</time>
          <p>{evidence}</p>
          {!study && item.url && (
            <a href={item.url} rel="noopener noreferrer" target="_blank">
              查閱原文 <ExternalLink size={14} />
            </a>
          )}
        </div>
      </div>
    </article>
  )
}
