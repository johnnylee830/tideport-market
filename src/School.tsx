import { useEffect, useRef, useState } from 'react'
import { BookOpen, CheckCircle2, ChevronRight, SlidersHorizontal } from 'lucide-react'
import type { LessonId, Log } from './contracts'
import { courses, sections } from './courses'
import { Overlay } from './App'
import './school.css'

export function Shelf({
  today,
  complete,
  learn,
  required,
}: {
  today: LessonId
  complete: ReadonlySet<string>
  learn: (id: LessonId) => void
  required: boolean
}) {
  return (
    <section className="paper pad school-shelf">
      <div className="row">
        <small>港邊自習室　/　金融小學堂</small>
        <span className="tag">
          已完成 {complete.size} / {Object.keys(courses).length}
        </span>
      </div>
      <h2>今天想弄懂什麼？</h2>
      <button className="lesson-call" onClick={() => learn(today)}>
        <BookOpen />
        {required ? '今日必修' : '搭配今日焦點'}　{courses[today].title}
        <ChevronRight />
      </button>
      <div className="shelf-grid">
        {sections.map(([section, ids], i) => (
          <div key={section}>
            <small>
              0{i + 1}　{section}
            </small>
            {ids.map((id) => (
              <button key={id} className="barlink" onClick={() => learn(id)}>
                <span>{courses[id].title}</span>
                {complete.has(id) ? (
                  <CheckCircle2 className="mint" aria-label="已完成" />
                ) : (
                  <ChevronRight />
                )}
              </button>
            ))}
          </div>
        ))}
      </div>
    </section>
  )
}

export function Lesson({
  id,
  required,
  log,
  close,
}: {
  id: LessonId
  required: boolean
  log: Log
  close: () => void
}) {
  const lesson = courses[id],
    {
      title,
      range: [label, min, max, step, start, unit],
    } = lesson
  const [value, setValue] = useState(start),
    [answer, choose] = useState(-1),
    [graded, grade] = useState(false)
  const last = useRef(start),
    finished = useRef(false),
    elapsed = useRef(0),
    began = useRef<number | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const prefix = required ? 'forced:' : ''
  useEffect(() => {
    const back = document.activeElement
    heading.current?.focus({ preventScroll: true })
    const visibility = () => {
      const now = performance.now()
      if (began.current !== null) elapsed.current += now - began.current
      began.current = document.hidden ? null : now
    }
    visibility()
    document.addEventListener('visibilitychange', visibility)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      if (back instanceof HTMLElement) back.focus({ preventScroll: true })
    }
  }, [])
  function dismiss(done = false) {
    if (finished.current) return
    finished.current = true
    const seconds =
      Math.round(
        (elapsed.current + (began.current === null ? 0 : performance.now() - began.current)) / 100,
      ) / 10
    if (done && graded) log('K', prefix + '完成課程', JSON.stringify({ id, title, required }))
    log('system', 'lesson-time', JSON.stringify({ id, title, seconds, required }))
    close()
  }
  function interact(n: number) {
    if (last.current === n) return
    last.current = n
    log('I', '操作教材', JSON.stringify({ id, title, value: n }))
  }
  const correct = lesson.key === answer
  return (
    <Overlay close={() => dismiss()}>
      <small>金融小學堂　/　{required ? '今日必修' : '自由選讀'}</small>
      <h2 tabIndex={-1} ref={heading} className="lesson-heading">
        {title}
      </h2>
      <p>{lesson.text}</p>
      <div className="experiment">
        <small>
          <SlidersHorizontal size={16} /> 動手試算　·　獨立範例
        </small>
        <p>{lesson.example}</p>
        <label>
          <span className="row">
            {label}
            <b className="gold">
              {value}
              {unit}
            </b>
          </span>
          <input
            type="range"
            aria-label={label}
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => setValue(+e.target.value)}
            onPointerUp={(e) => interact(+e.currentTarget.value)}
            onKeyUp={(e) => interact(+e.currentTarget.value)}
            onBlur={(e) => interact(+e.currentTarget.value)}
          />
        </label>
        <output aria-live="polite">{lesson.result(value)}</output>
      </div>
      <div className="lesson-quiz">
        <small>理解檢核　/　單選</small>
        <h3>{lesson.question}</h3>
        {lesson.options.map((s, i) => (
          <button
            key={s}
            disabled={graded}
            aria-pressed={answer === i}
            className={graded && i === lesson.key ? 'solution' : answer === i ? 'picked' : ''}
            onClick={() => choose(i)}
          >
            <span>{'ABC'[i]}</span>
            {s}
          </button>
        ))}
      </div>
      {graded ? (
        <>
          <aside role="status">
            <b className="mint">
              {correct ? '答對了' : '正解是 ' + 'ABC'[lesson.key] + '　' + lesson.options[lesson.key]}
            </b>
            <div>{lesson.why}</div>
          </aside>
          <button className="wide primary" onClick={() => dismiss(true)}>
            完成課程，回到遊戲
          </button>
        </>
      ) : (
        <button
          className="wide primary"
          disabled={answer < 0}
          onClick={() => {
            grade(true)
            log('Q', prefix + '回答理解檢核', JSON.stringify({ id, title, correct, answer, required }))
          }}
        >
          送出答案
        </button>
      )}
    </Overlay>
  )
}
