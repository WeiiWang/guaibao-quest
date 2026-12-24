import 'fake-indexeddb/auto'
import { it, expect } from 'vitest'
import { GuaibaoDB } from '../../db/db'
import { Repo } from '../../db/repo'
import { openPicnic, saveFinals } from '../../db/finals'
import { makeRng } from '../rng'
import { answered, examLabel, schedule } from './picnic'
import { groupKey, picnicPlan } from './picnicPlan'
import { emptyProgress, lessons, lookup, plan, settle } from './round'

const day = '2027-01-10'
it('按本地日期分科，當天和考後不出題', () => {
  expect(examLabel('zh')).toBe('1/12（二）')
  expect(examLabel('math')).toBe('1/13（三）')
  const dates = [day, '2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14']
  expect(dates.map(date => schedule(date))).toEqual([
    { zh: 5, math: 5, note: '離國語考試還有 2 天。' },
    { zh: 10, math: 0, note: '明天考國語。' },
    { zh: 0, math: 10, note: '今天考國語，加油！明天考數學。' },
    { zh: 0, math: 0, note: '數學考試加油！' },
    { zh: 0, math: 0, note: '考完了，你好棒！' },
  ])
  expect(dates.map(d => picnicPlan(emptyProgress(), d).map(r => r.subject))).toEqual([['zh','math'],['zh'],['math'],[],[]])
})

it('錯題含到期複驗，每段限制比例，補題時先照顧不熟的課和未學的考法', () => {
  const p = emptyProgress()
  const ids = lessons.slice(0, 6).map(u => u.questions[0].id)
  p.solved = [...ids]
  p.missed = ids.slice(0, 3)
  p.correctedOn = { [ids[3]]: '2027-01-09', [ids[4]]: '2027-01-11' }
  for (const [when, limit] of [[day, 2], ['2027-01-11', 4]] as const) {
    const r = picnicPlan(p, when, makeRng(52))[0]
    expect(r.ids.filter(id => ids.slice(0, 4).includes(id))).toHaveLength(limit)
    expect(r.ids).not.toContain(ids[4])
    expect(new Set(r.ids.map(id => groupKey(lookup(id).q))).size).toBe(r.ids.length)
  }
  const mixed = picnicPlan({ ...emptyProgress(), solved: ['zh7-1'] }, day, makeRng(9))
  expect(new Set(mixed[0].ids.map(id => lookup(id).lesson.id))).toEqual(new Set(['zh8','zh9','zh10','zh11','zh12']))
  expect(mixed.every(r => r.mode === 'mix' && r.ids.length === 5 && r.ids.every(id => lookup(id).lesson.subject === r.subject))).toBe(true)
})

it('雙分頁、隔夜、考卷與補送都以交易中的進度為準', async () => {
  const db = new GuaibaoDB('test-daily')
  const tab = new GuaibaoDB('test-daily')
  try {
    const repo = new Repo(db)
    await repo.onboard({ pin: '1234', childName: '測試', petName: '' })
    const draft = plan('zh','exam',emptyProgress(),day)
    draft.answers = ['錯']
    await saveFinals(draft, db, day)
    const [parts, other] = await Promise.all([openPicnic(day,db), openPicnic(day,tab)])
    expect(parts).toEqual(other)
    expect((await openPicnic('2027-01-13',db))).toEqual([])
    const midnight = '2027-01-11'
    let count = 0
    for (const r of parts) {
      for (const id of r.ids) {
        const today = count < 3 ? day : midnight
        if (count === 3) await openPicnic(midnight, tab)
        r.answers.push(lookup(id).q.answer)
        const alt = { ...r, answers: [...r.answers.slice(0,-1), '錯'] }
        const both = await Promise.all([saveFinals(r,db,today,day),saveFinals(alt,tab,today,day)])
        expect(both.filter(x => x.conflict)).toHaveLength(1)
        const after = await openPicnic(day,tab)
        expect(answered(after)).toBe(++count)
        expect(after.find(s => s.subject === r.subject)?.answers).toEqual(r.answers)
      }
    }
    const final = (await saveFinals(parts[1],db,midnight,day)).progress
    expect(final.lights).toEqual([day])
    expect(answered(final.picnics![midnight])).toBe(0)
    expect(plan('zh','exam',final,midnight).answers).toEqual(['錯'])
    expect(final.solved).toHaveLength(10)
    expect(final.missed).toEqual([])
  } finally { tab.close(); await db.delete() }
})

it.each([10,7])('連續十九天，每十題答對 %i 題', correct => {
  const rng = makeRng(37)
  let p = emptyProgress()
  let n = 0
  const seen = new Set<string>()
  for (let i = 0; i < 19; i++) {
    const date = new Date(Date.UTC(2026,11,25+i)).toISOString().slice(0,10)
    const parts = picnicPlan(p,date,rng)
    for (const r of parts) {
      expect(new Set(r.ids).size).toBe(r.ids.length)
      expect(new Set(r.ids.map(id => groupKey(lookup(id).q))).size).toBe(r.ids.length)
      for (const id of r.ids) {
        const q = lookup(id).q
        seen.add(groupKey(q))
        r.answers.push(n++ % 10 * 7 % 10 < correct ? q.answer : '錯')
        p = settle(p,r,date).progress
      }
    }
  }
  expect(n).toBe(190)
  const coverage = lessons.map(u => {
    const groups = new Set(u.questions.map(groupKey))
    return [u.id,[...groups].filter(g => seen.has(g)).length,groups.size]
  })
  console.log('picnic coverage',correct,JSON.stringify(coverage))
  expect(coverage.every(([,got,total]) => got === total)).toBe(true)
})

it('國語排句與閱讀輪流出現，考前十題兩半都有，優先錯題也不會連兩天同篇', () => {
  for (const correct of [10, 7]) {
    const rng = makeRng(37)
    let p = emptyProgress()
    let last: string[] = []
    for (let i = 0; i < 18; i++) {
      const date = new Date(Date.UTC(2026, 11, 25 + i)).toISOString().slice(0, 10)
      const parts = picnicPlan(p, date, rng)
      const qs = parts[0].ids.map(id => lookup(id).q)
      const texts = qs.flatMap(q => q.passageId ? [q.passageId] : [])
      expect(texts.length).toBeLessThanOrEqual(qs.length / 5)
      expect(texts.some(key => last.includes(key))).toBe(false)
      last = texts
      for (let j = 0; j < qs.length; j += 5) {
        const varied = qs.slice(j, j + 5).filter(q => q.kind === 'order' || q.passageId)
        expect(varied.length).toBeGreaterThan(0)
        if (correct === 10) expect(varied).toHaveLength(1)
      }
      if (correct === 10 && i < 17) expect(texts).toHaveLength(i % 2)
      p.picnics = { ...p.picnics, [date]: parts }
      for (const r of parts) {
        for (const id of r.ids) {
          r.answers.push(r.answers.length % 5 * 2 < correct ? lookup(id).q.answer : '錯')
          p = settle(p, r, date).progress
        }
      }
    }
  }
})
