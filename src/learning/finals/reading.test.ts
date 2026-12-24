import { createHash } from 'node:crypto'
import { expect, it } from 'vitest'
import { makeRng } from '../rng'
import passages from './passages.json'
import { picnicPlan } from './picnicPlan'
import { evidenceRanges } from './reading'
import { curriculum, emptyProgress, lookup, plan, settle } from './round'

const today = '2027-01-11'
const reading = (ids: string[]) => ids.map(id => lookup(id).q).filter(q => q.passageId)

it('逐字保留修訂後定稿、每課最後兩篇各兩題，選項、錯因及每段依據都能對回原文', () => {
  expect(createHash('sha256').update(JSON.stringify(Object.values(passages))).digest('hex'))
    .toBe('2a7e5c86c86486740a3c25fc633cae1ea2d7be6d59497c0ec8ac7c7b6ab915a4')
  for (const u of curriculum.zh) {
    const ids = ['01', '02'].flatMap(n => [1, 2].map(i => u.id + '-read' + n + '-' + i))
    expect(u.questions.slice(-4).map(q => q.id)).toEqual(ids)
    ids.forEach((id, i) => {
      const q = lookup(id).q
      if (q.kind !== 'pick' || !q.passageId) throw new Error(id)
      const story = passages[q.passageId as keyof typeof passages]
      expect(story.lesson).toBe(u.number)
      const { explanation, ...fields } = story.questions[i % 2]
      expect(q).toMatchObject({ ...fields, why: explanation, group: 'reading' })
      expect(q.options.filter(opt => opt !== q.answer).sort()).toEqual(Object.keys(q.whyWrong!).sort())
      const ranges = evidenceRanges(story.passage, q.evidence!)
      expect(ranges.every(r => r.from >= 0 && r.to > r.from)).toBe(true)
      expect(ranges.map(r => story.passage.slice(r.from, r.to)).join('……')).toBe(q.evidence)
    })
  }
})

it('國語新卷一篇連兩題、續考不拆散，練習至多一題，兩種都能抽遍', () => {
  const seen = { lesson: new Set<string>(), mix: new Set<string>(), exam: new Set<string>() }
  const p = emptyProgress()
  for (let seed = 1; seed <= 600; seed++) {
    const rng = makeRng(seed)
    for (const mode of ['lesson', 'mix', 'exam'] as const) {
      const r = plan('zh', mode, p, today, curriculum.zh[seed % 6], rng)
      const qs = reading(r.ids)
      qs.forEach(q => seen[mode].add(q.id))
      if (mode !== 'exam') expect(qs.length).toBeLessThanOrEqual(1)
      else {
        expect(qs).toHaveLength(2)
        const n = r.ids.indexOf(qs[0].id)
        const key = qs[0].passageId
        expect(r.ids.slice(n, n + 2)).toEqual([key + '-1', key + '-2'])
        expect(r.ids.filter(id => lookup(id).lesson === lookup(qs[0].id).lesson)).toHaveLength(4)
        const answers = r.ids.slice(0, n + 1).map(id => lookup(id).q.answer)
        const draft = settle(p, { ...r, answers }, today).progress
        expect(plan('zh', 'exam', draft, today)).toMatchObject({ ids: r.ids, answers })
      }
    }
  }
  for (const set of Object.values(seen)) expect(set.size).toBe(24)
})

it('同篇錯題留待下一回，野餐不重複昨天的篇章，十題日最多兩篇', () => {
  const pair = ['zh7-read01-1','zh7-read01-2']
  const p = { ...emptyProgress(), missed: pair }
  const retry = plan('zh', 'review', p, today)
  expect(retry.ids).toHaveLength(1)
  const after = settle(p, { ...retry, answers: [lookup(retry.ids[0]).q.answer] }, today)
  expect(plan('zh', 'review', after.progress, today).ids).toEqual(pair.filter(id => !retry.ids.includes(id)))
  p.missed = curriculum.zh.flatMap(u => u.questions.filter(q => q.passageId).map(q => q.id))
  for (const [day, date, limit] of [['2026-12-31','2027-01-01',1], ['2027-01-10',today,2]] as const) {
    const yesterday = picnicPlan(p, day)
    const first = reading(yesterday[0].ids)
    expect(first).toHaveLength(1)
    const next = picnicPlan({ ...p, picnics: { [day]: yesterday } }, date)[0]
    const keys = reading(next.ids).map(q => q.passageId)
    expect(next.ids).toHaveLength(limit * 5)
    expect(new Set(keys).size).toBe(limit)
    expect(keys).not.toContain(first[0].passageId)
  }
})
