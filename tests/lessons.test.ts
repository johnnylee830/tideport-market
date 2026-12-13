import { it, expect } from 'vitest'
import { courses, sections } from '../src/courses'
import { STUDY_VERSION } from '../src/contracts'
import { append, move, mandatoryLesson, finishedCourses, newGame } from '../src/game'
import { createMarket } from '../src/market'
import { lessonForDay } from '../src/history/intel'

it('十九堂教材各有一個可重算的例子和有解析的單選題', () => {
  const ids = sections.flatMap(([, ids]) => ids)
  expect(ids).toHaveLength(19)
  expect(ids.slice().sort()).toEqual(Object.keys(courses).sort())
  for (const id of ids) {
    const c = courses[id]
    const [, min, max, step, start] = c.range
    expect(start).toBeGreaterThanOrEqual(min)
    expect(start).toBeLessThanOrEqual(max)
    expect(c.options[c.key]).toBeTruthy()
    expect(new Set(c.options).size).toBe(3)
    expect(c.why).toBeTruthy()
    for (let n = min; n <= max; n += step) expect(c.result(n)).not.toMatch(/NaN|Infinity|undefined/)
    expect(c.result(min)).not.toEqual(c.result(max))
  }
  expect(courses.rates.result(3)).toContain('$300.00')
  expect(courses.short.result(120)).toContain('-$200.00')
  expect(courses.split.result(4)).toContain('$480.00')
})

for (const days of [10, 36] as const) {
  it(days + ' 日每個當日主題首次必修，序列化後仍保留，重複主題免重修', () => {
    const tape = createMarket('study', 0, undefined, days)
    let g = newGame('study', 0, tape, 0, {
      group: 'A',
      design: 'required',
      participant: 'fixture',
      version: STUDY_VERSION,
      roleId: 'student',
      studyDays: days,
      code: 'test',
    })
    g.phase = 'play'
    const seen = new Set<string>()
    for (const [index, d] of tape.entries()) {
      const id = lessonForDay(d),
        detail = JSON.stringify({ id, title: courses[id].title, required: true })
      expect(mandatoryLesson(g, d)).toBe(!seen.has(id))
      if (!seen.has(id)) {
        g = append(g, d, 'L', 'forced:開啟小學堂', detail)
        for (const how of ['sleep', 'timer', 'wait', 'skip'] as const)
          expect(move(g, tape, index + 1, how)).toBe(g)
        g = append(
          g,
          d,
          'Q',
          'forced:回答理解檢核',
          JSON.stringify({ ...JSON.parse(detail), answer: 1, correct: false }),
        )
        expect(move(g, tape, index + 1, 'sleep')).toBe(g)
        g = JSON.parse(JSON.stringify(append(g, d, 'K', 'forced:完成課程', detail)))
        seen.add(id)
      }
      expect(mandatoryLesson(g, d)).toBe(false)
      g = move(g, tape, index + 1, 'wait')
      expect(g.record.decisions).toHaveLength(index + 1)
    }
    expect(finishedCourses(g)).toEqual(seen)
    expect(g.phase).toBe('transfer')
  })
}
