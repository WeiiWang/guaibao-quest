import { expect, it } from 'vitest'
import { makeRng } from '../rng'
import { curriculum, emptyProgress, lookup, plan } from './round'
import { writingWords } from './vocabulary'

const numbers = (text: string) => (text.match(/\d+/g) ?? []).map(Number)
const zh = curriculum.zh.flatMap(u => u.questions.filter(q => q.id.includes('-practice')))
const math = curriculum.math.flatMap((u, i) => u.questions.slice([32, 52, 24, 52, 20][i]))
const fresh = [...zh, ...math]

// 獨立核對正詞，不能只檢查解說和答案是否互相吻合。
const words = ['衣服 一直 大街', '森林 午休 玻璃瓶', '搖動 牽手 紀律', '白飯 等待 正反面', '玩具 伸長 吃飽', '火鍋 幸福 涼快']
// 教育部《重編國語辭典修訂本》dictView.jsp 的字詞欄，ID 依序為 9938、11549、4520、3407、8232、7177。
const radicals = new Map([['聰', '耳'], ['忘', '心'], ['砍', '石'], ['梨', '木'], ['翅', '羽'], ['欣', '欠']])
const synonyms = new Map([['簡單', '容易'], ['趕緊', '連忙']])

it('國語各課接在既有生字之後，數學五單元依次新增 8、8、8、8、3 題', () => {
  for (const u of curriculum.zh) {
    const extra = u.questions.filter(q => q.id.includes('-practice'))
    expect(extra.map(q => q.id)).toEqual([1, 2, 3, 4, 5].map(i => u.id + '-practice' + i))
    expect(extra.map(q => q.group)).toEqual(['proofread', 'proofread', 'proofread', 'radical',
      ['synonym', 'fill-word', 'punctuation', 'fill-word', 'synonym', 'punctuation'][u.number - 7]])
    expect(u.questions.filter(q => !q.passageId).at(-6)?.group).toMatch(/^vocabulary-/)
  }
  expect(curriculum.math.map(u => u.questions.length)).toEqual([40, 60, 32, 60, 23])
  expect(fresh).toHaveLength(65)
  for (const q of math) {
    const text = [q.prompt, q.why, q.answer, ...(q.kind === 'pick' ? q.options : [])].join('。')
    expect(text.replaceAll('長針（分針）', '長針').replaceAll('短針（時針）', '短針').replaceAll(' ', '')).not.toMatch(/[（）()]|\d+[＋－×]\d+[＋－×]\d+/)
    if (q.kind === 'number') expect(q.answer).toMatch(/^[1-9]\d?$/)
    for (const [, a, op, b, value] of text.matchAll(/(\d+)\s*([＋－×])\s*(\d+)\s*＝\s*(\d+)/g)) {
      const x = Number(a), y = Number(b)
      expect(Number(value)).toBe(op === '×' ? x * y : op === '＋' ? x + y : x - y)
    }
  }
})

it('zh12-practice2 用「幸福快樂」辨別「辛」和「幸」', () => {
  const q = lookup('zh12-practice2').q
  if (q.kind !== 'pick') throw new Error(q.id)
  // 改「住」仍留下「辛福」。把「福」改為「苦」會變成「辛苦快樂」，
  // 要說兩種感受通常會說「辛苦又快樂」。這裡改「辛」才能組成「幸福快樂」。
  expect(q.options).toEqual(['辛', '住', '福'])
  expect(q.answer).toBe('辛')
  expect(q.correction).toBe('幸')
  expect(q.prompt).toContain('小熊一家住在森林裡，過著辛福快樂的日子。')
  expect(q.why).toContain('過著幸福快樂的日子。')
})

it.each(zh)('$id 由句子、正詞、部首或語境判斷唯一正解', q => {
  if (q.kind !== 'pick') throw new Error(q.id)
  const unit = lookup(q.id).lesson.number
  const allowed = writingWords(unit).filter(w => !w.review).map(w => w.char)
  const quoted = [...q.prompt.matchAll(/「([^」]+)」/g)].map(m => m[1])
  const [sentence, term] = quoted
  switch (q.group) {
    case 'proofread': {
      expect(q.prompt).toContain('這句話有一個錯字，是哪一個字？')
      for (const option of q.options) {
        expect(option).toMatch(/^\p{Script=Han}$/u)
        expect(sentence).toContain(option)
      }
      expect([...sentence].filter(c => c === q.answer)).toHaveLength(1)
      const word = words[unit - 7].split(' ')[Number(q.id.at(-1)) - 1]
      expect(sentence).not.toContain(word)
      const repairs = q.options.flatMap(wrong => allowed.flatMap(right => {
        const fixed = sentence.replace(wrong, right)
        return fixed.includes(word) ? [{ wrong, right, fixed }] : []
      }))
      expect(repairs).toHaveLength(1)
      const [{ wrong, right, fixed }] = repairs
      expect(q.answer).toBe(wrong)
      expect(q.why).toContain('把「' + wrong + '」改成「' + right + '」')
      expect(q.why).toContain('「' + word + '」')
      expect(q.why.endsWith(fixed)).toBe(true)
      break
    }
    case 'radical':
      expect(allowed).toContain(sentence)
      expect(radicals.get(sentence)).toBe(q.answer)
      expect(q.why).toContain(q.answer + '部')
      break
    case 'synonym':
      expect(sentence).toContain(term)
      expect(synonyms.get(term)).toBe(q.answer)
      expect(q.why).toContain(sentence.replace(term, q.answer))
      break
    case 'fill-word': {
      const phrases = ['水從壺口流出來', '樹枝上長出了綠色的嫩芽']
      expect(q.options.filter(o => phrases.some(p => q.prompt.replace('□', o).includes(p)))).toEqual([q.answer])
      expect(q.why).toContain(q.answer)
      break
    }
    case 'punctuation': {
      const [line] = q.prompt.split('空格')
      const mark = line.includes('問我□「') ? '：' : line.includes('白菜□豆腐和香菇') ? '、' : ''
      expect(q.answer).toBe(mark)
      expect(q.why).toContain(line.replace('□', mark))
      break
    }
    default: throw new Error(q.id)
  }
})

for (const u of [curriculum.math[1], curriculum.math[3]]) {
  const qs = u.questions.slice(52)
  it(u.id + ' 四種被乘數都練到，兩種倍數比較都含多和少', () => {
    const factors = u.number === 7 ? [2, 5, 4, 8] : [3, 6, 9, 7]
    expect(new Set(qs.slice(0, 6).map(q => numbers(q.prompt)[0]))).toEqual(new Set(factors))
    for (const group of ['multiple-count', 'multiple-value']) {
      const rows = qs.filter(q => q.group === group)
      expect(rows).toHaveLength(3)
      expect(new Set(rows.map(q => numbers(q.prompt)[1] > numbers(q.prompt)[3])).size).toBe(2)
    }
    expect(qs.filter(q => q.group === 'compare-product')).toHaveLength(2)
  })
  it.each(qs)('$id 先算出乘積後比大小、差值或相差的份數', q => {
    const [a, left, third, fourth, fifth] = numbers(q.prompt)
    if (q.group === 'compare-product') {
      expect([fourth, fifth]).toEqual([a, left])
      expect(q.answer).toBe(a * left === third ? '一樣大' : a * left > third ? '比較大' : '比較小')
      return
    }
    expect(third).toBe(a)
    const diff = a * left - third * fourth
    const count = q.prompt.includes('幾個')
    expect(q.group).toBe(count ? 'multiple-count' : 'multiple-value')
    if (count) {
      expect(numbers(q.prompt).slice(4)).toEqual([a, left, a])
      expect(q.prompt).toContain(diff > 0 ? '多了幾個' : '少了幾個')
    } else {
      expect(fifth).toBeUndefined()
      expect(q.prompt).toContain('相差多少')
      const x = a * left, y = a * fourth
      const gap = Math.abs(left - fourth)
      expect(numbers(q.why)).toEqual([
        a, left, x, a, fourth, y, Math.max(x, y), Math.min(x, y), Math.abs(diff), Math.abs(diff),
        a, Math.max(left, fourth), Math.min(left, fourth), gap, gap, a, a, gap, a * gap,
      ])
    }
    expect(Number(q.answer)).toBe(Math.abs(diff) / (count ? a : 1))
  })
}

it.each(curriculum.math[2].questions.slice(24))('$id 從分針刻度或時刻換算', q => {
  const ns = numbers(q.prompt)
  if (q.group === 'hour-shift') {
    const [h, m, delta] = ns.length === 3 ? ns : [ns[0], 0, ns[1]]
    const minutes = h * 60 + m + (q.prompt.includes('小時前') ? -1 : 1) * delta * 60
    expect(minutes).toBeGreaterThan(0)
    expect(minutes).toBeLessThan(12 * 60)
    expect(numbers(q.answer)).toEqual(m ? [Math.floor(minutes / 60), minutes % 60] : [minutes / 60])
  } else if (q.prompt.includes('時針')) {
    expect(q.prompt).toContain('幾小時')
    expect(q.prompt).toContain('大格')
    const minutesPerTurn = 12 * 60
    expect(Number(q.answer) * 60).toBe(ns[0] * minutesPerTurn / 12)
  } else {
    const minutes = ns.at(-1)! * (q.prompt.includes('大格') ? 60 / 12 : 1)
    expect(numbers(q.answer)).toEqual(ns.length === 2 ? [ns[0], minutes] : [minutes])
  }
})

it.each(curriculum.math[4].questions.slice(20))('$id 每個大物件都換成相同數量的小物件', q => {
  const [one, per, count] = numbers(q.prompt)
  expect(one).toBe(1)
  expect([2, 3]).toContain(count)
  expect(Number(q.answer)).toBe(per * count)
  expect(Number(q.answer)).toBeLessThanOrEqual(20)
})

it.each(['zh', 'math'] as const)('%s 錯題按考法輪抽，含隔日複驗，只有同組時仍能補滿', subject => {
  const ids = fresh.filter(q => q.id.startsWith(subject)).map(q => q.id)
  const day = '2027-01-03'
  const p = { ...emptyProgress(), missed: ids.slice(0, -1), correctedOn: { [ids.at(-1)!]: '2027-01-02' } }
  const seen = new Set<string>()
  for (let seed = 1; seed <= 300; seed++) {
    const r = plan(subject, 'review', p, day, undefined, makeRng(seed))
    expect(new Set(r.ids.map(id => lookup(id).q.group)).size).toBe(5)
    r.ids.forEach(id => seen.add(id))
  }
  expect(seen).toEqual(new Set(ids))
  const same = ids.filter(id => lookup(id).q.group === lookup(ids[0]).q.group)
  const r = plan(subject, 'review', { ...emptyProgress(), missed: same }, day)
  expect(new Set(r.ids).size).toBe(Math.min(same.length, 5))
})

it('全新進度的單課和考卷都保留讀鐘、撥鐘，也能抽到所有新增的時間題', () => {
  const unit = curriculum.math[2]
  for (const mode of ['lesson', 'exam'] as const) {
    const seen = new Set<string>()
    for (let seed = 1; seed <= 100; seed++) {
      const { ids } = plan('math', mode, emptyProgress(), '2027-01-03', unit, makeRng(seed))
      expect(ids.some(id => lookup(id).q.clock)).toBe(true)
      expect(ids.some(id => lookup(id).q.kind === 'setClock')).toBe(true)
      ids.forEach(id => seen.add(id))
    }
    for (const q of unit.questions.slice(24)) expect(seen.has(q.id)).toBe(true)
  }
})
