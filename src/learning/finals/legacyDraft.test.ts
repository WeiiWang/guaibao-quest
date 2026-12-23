import { expect, it } from 'vitest'
import { curriculum, emptyProgress, lookup, plan, reviewState, score, settle, type Round } from './round'
import type { Subject } from './question'

// 固定使用正式版 9bdf42a 的實際答案，不能從現行題庫推導。
const cases = [
  ['zh7-12', '騙子說要做新衣。國王穿上看不見的新衣。小孩說出真話。', '國王穿上看不見的新衣。騙子說要做新衣。小孩說出真話。'],
  ['math6-13', '46－17＋8', '46－17－8'],
  ['math6-15', '39＋11＋15', '39－11＋15'],
  ['math6-16', '57－18－12', '57－18＋12'],
] as const
const day = '2027-01-05'
const correct = (id: string) => lookup(id).q.answer

// 前七題已作答，續考一題後再存檔、重開，剩下的全對。
function finish(subject: Subject, entries: [string, string][], modern = false) {
  const ids = entries.map(([id]) => id)
  const others = curriculum[subject].flatMap(u => u.questions.slice(0, 4).map(q => q.id))
  ids.push(...others.slice(0, 20 - ids.length))
  const answers = [...entries.map(([, value]) => value), ...ids.slice(entries.length, 7).map(correct)]
  const saved: Round = { subject, mode: 'exam', ids, answers: [...answers] }
  if (modern) saved.answeredOn = answers.map(() => day)
  const p = { ...emptyProgress(), drafts: { [subject]: saved } }
  const resumed = plan(subject, 'exam', p, day)
  expect(saved.answers).toEqual(answers)
  expect(resumed.ids).toEqual(ids)
  expect(resumed.answers).toHaveLength(7)
  const draft = settle(p, { ...resumed, answers: [...resumed.answers, correct(ids[7])] }, day).progress
  expect(draft.missed).toEqual([])
  expect(draft.last).toBeUndefined()
  const again = plan(subject, 'exam', draft, day)
  const done = { ...again, answers: [...again.answers, ...ids.slice(8).map(correct)] }
  const result = settle(draft, done, day).progress
  const errors = done.ids.filter((id, i) => done.answers[i] !== correct(id))
  expect(result.last?.[subject]).toBe(score(done) * 5)
  expect(result.best?.[subject]).toBe(result.last?.[subject])
  expect(reviewState(subject, result, day).active).toEqual(errors)
  expect(result.drafts[subject]).toBeUndefined()
  return { answers: done.answers, points: result.last?.[subject], errors }
}

it.each(cases)('%s 舊正解續考應得滿分，舊錯答保留原文並列入錯題', (id, right, wrong) => {
  const subject = lookup(id).lesson.subject
  expect(finish(subject, [[id, right]])).toMatchObject({ points: 100, errors: [] })
  const failed = finish(subject, [[id, wrong]])
  expect(failed).toMatchObject({ points: 95, errors: [id] })
  expect(failed.answers[0]).toBe(wrong)
})

it.each(cases)('%s 新版草稿只接受現行正解，不套用舊答案', (id, right) => {
  const subject = lookup(id).lesson.subject
  expect(finish(subject, [[id, correct(id)]], true)).toMatchObject({ points: 100, errors: [] })
  expect(finish(subject, [[id, right]], true)).toMatchObject({ points: 95, errors: [id] })
})

it('前七題含兩個舊版數學正解，續考全對仍得 100 分', () => {
  expect(finish('math', [['math6-13', '46－17＋8'], ['math6-16', '57－18－12']]))
    .toMatchObject({ points: 100, errors: [] })
})
