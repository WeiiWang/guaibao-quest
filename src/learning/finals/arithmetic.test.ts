import { expect, it } from 'vitest'
import { makeRng } from '../rng'
import { curriculum, emptyProgress, lookup, plan, settle, type Round } from './round'
import type { Question } from './question'

const unit = curriculum.math[0]
const added = unit.questions.slice(16)
const groups = ['change', 'budget', 'compare-then-change', 'combine-then-compare', 'chain-compare', 'original-total']
const numbers = (s: string) => (s.match(/\d+/g) ?? []).map(Number)
const add = (a: number, b: number) => ({ a, op: '＋', b, result: a + b })
const subtract = (a: number, b: number) => ({ a, op: '－', b, result: a - b })
type Step = ReturnType<typeof add>

// 從題幹取數，按情境獨立列式，不以答案或解說反推。
function solve(q: Question): Step[] {
  const [a, b, c] = numbers(q.prompt)
  switch (q.group) {
    case 'change':
      return [add(a, b), subtract(c, a + b)]
    case 'budget':
      return [add(b, c), a >= b + c ? subtract(a, b + c) : subtract(b + c, a)]
    case 'compare-then-change': {
      const first = q.prompt.includes('多') ? add(a, b) : subtract(a, b)
      const second = /送出|拿走/.test(q.prompt) ? subtract : add
      return [first, second(first.result, c)]
    }
    case 'combine-then-compare':
      return [add(a, b), q.prompt.includes('少') ? subtract(c, a + b) : subtract(a + b, c)]
    case 'chain-compare': {
      const signs = q.prompt.match(/[多少短]/g)
      expect(signs).toHaveLength(2)
      const first = (signs![0] === '多' ? add : subtract)(a, b)
      return [first, (signs![1] === '多' ? add : subtract)(first.result, c)]
    }
    case 'original-total':
      expect(q.prompt).toMatch(/賣出.*賣出.*還剩|用掉.*用掉.*還剩/)
      return [add(a, b), add(a + b, c)]
    default: throw new Error(q.id)
  }
}

function readSteps(text: string): Step[] {
  const steps = [...text.matchAll(/(\d+)([＋－])(\d+)＝(\d+)/g)].map(([, a, op, b, result]) => {
    const step = (op === '＋' ? add : subtract)(Number(a), Number(b))
    if (op === '－') expect(step.a, text).toBeLessThanOrEqual(100)
    expect(Number(result), text).toBe(step.result)
    return step
  })
  expect(steps, text).toHaveLength(2)
  return steps
}

// 每個錯誤選項也要能從題目裡的數字算出來，且不得碰巧得到正解。
function verifyChoices(q: Question, expected: Step[]) {
  if (q.kind !== 'pick') throw new Error(q.id)
  const [a, b, c] = numbers(q.prompt)
  const [first, last] = expected
  if (q.group === 'budget') {
    const balance = a - first.result
    const values = q.options.map(option => {
      expect(option).toMatch(/^(夠，還剩|不夠，還差) \d+ 元$/)
      const value = numbers(option)[0] * (option.startsWith('夠') ? 1 : -1)
      expect(value === balance).toBe(option === q.answer)
      return value
    })
    // 把還剩看成還差、只扣掉第二樣的價錢。
    expect(new Set(values)).toEqual(new Set([balance, -balance, a - c]))
    return
  }
  const options = q.options.map(option => {
    const steps = readSteps(option)
    expect(steps[1].result === last.result).toBe(option === q.answer)
    if (option === q.answer) expect(steps).toEqual(expected)
    return steps
  })
  let distractors: Step[][]
  switch (q.group) {
    case 'change':
      // 用價差當總價、只扣第一樣。
      distractors = [[subtract(a, b), subtract(c, a - b)], [first, subtract(c, a)]]
      break
    case 'compare-then-change':
      // 比少用加法、拿錯大盒的數量來減。
      distractors = [[add(a, b), subtract(a + b, c)], [first, subtract(a, c)]]
      break
    case 'combine-then-compare':
      // 先求兩班的差、算出第三班與第一班的差後又加回去。
      distractors = [[subtract(b, a), subtract(c, b - a)], [subtract(c, a), add(b, c - a)]]
      break
    case 'chain-compare':
      distractors = [[subtract(a, b), subtract(a - b, c)], [first, add(first.result, c)]]
      break
    case 'original-total':
      distractors = [[first, subtract(first.result, c)], [subtract(a, b), add(a - b, c)]]
      break
    default: throw new Error(q.id)
  }
  expect(options).toHaveLength(3)
  expect(options).toEqual(expect.arrayContaining([expected, ...distractors]))
}

it('第六單元各題不可使用同一組三個已知數，即使順序不同', () => {
  const used = new Set<string>()
  for (const q of unit.questions) {
    const given = numbers(q.prompt).slice(0, 3)
    if (given.length < 3) continue
    const key = given.sort((a, b) => a - b).join(',')
    expect(used.has(key), q.id).toBe(false)
    used.add(key)
  }
})

it('第六單元新增六組，每組三題輸入一題選擇，題號連續，所有數都在 100 以內', () => {
  expect(added).toHaveLength(24)
  groups.forEach((group, i) => {
    const four = added.slice(i * 4, i * 4 + 4)
    expect(four.every(q => q.group === group)).toBe(true)
    expect(four.map(q => q.kind)).toEqual(['number', 'number', 'number', 'pick'])
  })
  added.forEach((q, i) => {
    expect(q.id).toBe('math6-' + (17 + i))
    expect(numbers(q.prompt)).toHaveLength(3)
    for (const text of [q.prompt, q.answer, q.why, ...(q.kind === 'pick' ? q.options : [])]) {
      expect(text).not.toMatch(/[×÷()（）+-]|[＋－]\d+[＋－]/)
      expect(numbers(text).every(n => n >= 0 && n <= 100), q.id + ' ' + text).toBe(true)
    }
  })
})

it.each(added)('$id 由題意驗算兩步、解說、答案與各選項', q => {
  const expected = solve(q)
  const result = expected[1].result
  expect(readSteps(q.why)).toEqual(expected)
  expect(numbers(q.why).at(-1)).toBe(result)
  expect(q.why).toMatch(/。[^。]*\d+ [元隻顆株根條塊杯個艘公枝分朵張][^。]*。$/)
  expect(result).toBeGreaterThanOrEqual(1)
  expect(result).toBeLessThanOrEqual(99)
  if (q.kind === 'number') expect(Number(q.answer)).toBe(result)
  else verifyChoices(q, expected)
})

it('兩批新增題各至少一半需要進位或退位', () => {
  const regroup = ({ a, b, op }: Step) => [10, 100].some(place =>
    op === '＋' ? a % place + b % place >= place : a % place < b % place)
  for (const batch of [added.slice(0, 16), added.slice(16)]) {
    expect(batch.filter(q => solve(q).some(regroup)).length).toBeGreaterThanOrEqual(batch.length / 2)
  }
})

it.each(['lesson', 'exam'] as const)('新進度 %s 每次分組不同，兩千次涵蓋第六單元全部題目', mode => {
  const seen = new Set<string>()
  const p = emptyProgress()
  const n = mode === 'lesson' ? 5 : 4
  for (let seed = 1; seed <= 2000; seed++) {
    const round = plan('math', mode, p, '2027-01-03', unit, makeRng(seed))
    const ids = round.ids.filter(id => lookup(id).lesson === unit)
    expect(ids).toHaveLength(n)
    expect(new Set(ids.map(id => lookup(id).q.group ?? lookup(id).q.kind)).size).toBe(n)
    ids.forEach(id => seen.add(id))
  }
  expect(seen).toEqual(new Set(unit.questions.map(q => q.id)))
})

it('擴充前的數學草稿保留原題序和已填答案，交卷不更動既有答對與錯題紀錄', () => {
  const ids = curriculum.math.flatMap(u => u.questions.slice(0, 4).map(q => q.id))
  const answers = ids.map(id => lookup(id).q.answer)
  const draft: Round = { subject: 'math', mode: 'exam', ids, answers: answers.slice(0, 7), answeredOn: Array(7).fill('2027-01-02') }
  const p = { ...emptyProgress(), drafts: { math: draft }, solved: ['math6-12'], missed: ['math6-13'] }
  const resumed = plan('math', 'exam', p, '2027-01-03')
  expect(resumed).toEqual(draft)
  const done = settle(p, { ...resumed, answers: [...resumed.answers, ...answers.slice(7)] }, '2027-01-03').progress
  expect(done.last?.math).toBe(100)
  expect(done.solved).toContain('math6-12')
  expect(done.missed).toEqual(['math6-13'])
})
