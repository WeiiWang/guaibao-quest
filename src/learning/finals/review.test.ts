import { expect, it } from 'vitest'
import { curriculum, emptyProgress, lookup, plan, reviewState, settle, type FinalsProgress, type Round } from './round'

const day = '2026-12-31'
const next = '2027-01-01'
const later = '2027-01-06'
const id = 'zh7-1'
const answer = lookup(id).q.answer
const old: FinalsProgress = { solved: [id], missed: [id], drafts: {}, best: {} }

function play(p: FinalsProgress, when: string, value: string, mode: Round['mode'] = 'review') {
  return settle(p, { subject: 'zh', mode, ids: [id], answers: [value] }, when).progress
}

it.each(['lesson', 'mix', 'review'] as const)('%s 舊存檔訂正後當天不再列錯題，隔日或更晚再答對才通過', mode => {
  expect(reviewState('zh', old, day).active).toEqual([id])
  const once = play(old, day, answer, mode)
  const twice = play(once, day, answer, mode)
  expect(reviewState('zh', twice, day)).toEqual({ active: [], waiting: [id] })
  expect(plan('zh', 'review', twice, day).ids).toEqual([])
  expect(plan('zh', 'lesson', twice, day, curriculum.zh[0]).ids).not.toContain(id)
  for (const date of [next, later]) {
    expect(reviewState('zh', twice, date)).toEqual({ active: [id], waiting: [] })
    expect(plan('zh', 'review', twice, date).ids).toEqual([id])
    expect(plan('zh', 'lesson', twice, date, curriculum.zh[0]).ids).toContain(id)
    expect(reviewState('zh', play(twice, date, answer, mode), later)).toEqual({ active: [], waiting: [] })
  }
})

it.each([day, next, later])('等待中或到期答錯重新訂正，日期 %s', date => {
  const wrong = play(play(old, day, answer), date, '錯', 'mix')
  expect(reviewState('zh', wrong, date)).toEqual({ active: [id], waiting: [] })
  expect(play(wrong, date, answer).correctedOn).toEqual({ [id]: date })
})

it('同一份跨日考卷依每題作答日期複驗，交卷前不改錯題或分數', () => {
  const exam = plan('zh', 'exam', emptyProgress(), day)
  const [first, second, third, fourth] = exam.ids
  const p = { ...emptyProgress(), solved: [first, second, fourth], missed: [third],
    correctedOn: { [first]: day, [second]: day, [fourth]: day } }
  const answers = exam.ids.map(key => lookup(key).q.answer)
  const draft = settle(p, { ...exam, answers: answers.slice(0, 1) }, day).progress
  expect(draft.correctedOn).toEqual(p.correctedOn)
  expect(draft.missed).toEqual([third])
  expect(draft.best).toEqual({})
  const resumed = plan('zh', 'exam', draft, next)
  answers[3] = '錯'
  const done = settle(draft, { ...resumed, answers }, next).progress
  expect(done.last?.zh).toBe(95)
  expect(done.correctedOn).toEqual({ [first]: day, [third]: next })
  expect(reviewState('zh', done, next)).toEqual({ active: [fourth, first], waiting: [third] })
  expect(reviewState('math', done, next)).toEqual({ active: [], waiting: [] })
})

it('舊考卷缺作答日期也能續考，不把既有答案算成隔天複驗', () => {
  const exam = plan('zh', 'exam', emptyProgress(), day)
  const key = exam.ids[0]
  const answers = exam.ids.map(k => lookup(k).q.answer)
  const p = { ...emptyProgress(), correctedOn: { [key]: day }, drafts: { zh: { ...exam, answers: answers.slice(0, 1) } } }
  const resumed = plan('zh', 'exam', p, next)
  expect(resumed.answers).toEqual([answers[0]])
  expect(settle(p, { ...resumed, answers }, next).progress.correctedOn).toEqual(p.correctedOn)
})
