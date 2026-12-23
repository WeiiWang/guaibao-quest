import { expect, it } from 'vitest'
import { emptyProgress, type FinalsProgress } from './round'
import { markWriting, practiceWords, writingStart } from './writing'

it('第 11 課用從椅子上起身的情境區分「站」和「佔」', () => {
  expect(practiceWords.find(w => w.unit.number === 11 && w.char === '站'))
    .toMatchObject({ clue: '從椅子上□起來', sound: 'ㄓㄢˋ' })
})

it('練字接續未寫對的字，可以只練標記過的字，熟悉後仍能再練', () => {
  const p = emptyProgress()
  const first = markWriting(p, '衣', false, false)
  expect(writingStart(first).char).toBe('胖')
  expect(writingStart(first, true).char).toBe('衣')
  expect(writingStart(first, false, 8).char).toBe('烏')
  const second = markWriting(first, '烏', false, false)
  expect(writingStart(second, false, 8).char).toBe('渴')
  expect(writingStart(markWriting(second, '衣', true, true), true).char).toBe('烏')
  const all = practiceWords.reduce((p, w) => markWriting(p, w.char, true, false), p)
  expect(Object.keys(all.writing!)).toHaveLength(118)
  expect(writingStart(all).char).toBe('衣')
  expect(writingStart(markWriting(all, '衣', true, false)).char).toBe('胖')
  expect(writingStart(markWriting(all, '沉', false, false)).char).toBe('沉')
  expect(all.solved).toEqual([])
  expect(all.best).toEqual({})
})

// 教育百科 115 學年度上學期國語二年級康軒版，依官方課序留一份獨立核對表。
// https://pedia.cloud.edu.tw/Bookmark/Textword?category=國語&year=115_1&degree=2&press=康軒版
const official = [
  [7, '衣胖針簡單聰明臣敢東西直棒街滿眼哪思', '裳慌'],
  [8, '渴烏喝瓶法森林物旅行午裝許石難忘哈但', '熊鴉'],
  [9, '象操粗腿柱砍幾部搖沖首牽沉少沿然紀竟', '曹秤'],
  [10, '雪梨夜卻冷冬臺季相反煙火待雖春貨期飯', '灣綻'],
  [11, '皮具飛者洋寒北嘴伸飽沙急服站翅膀充念', '戴扁'],
  [12, '灰涼牠鼓絡欣發居冒冰圍咪幸團聚愉鍋妙', '聊'],
] as const

it.each(official)('第 %i 課完整收錄官方習寫字，複習字排在後面', (number, required, reading) => {
  const row = practiceWords.filter(w => w.unit.number === number)
  expect(row.slice(0, required.length).map(w => w.char).sort()).toEqual([...required].sort())
  expect(row.slice(0, required.length).every(w => !w.review)).toBe(true)
  expect(row.slice(required.length).every(w => w.review)).toBe(true)
  for (const w of row) {
    expect(reading).not.toContain(w.char)
    expect(w.clue).toContain('□')
    expect(w.clue).not.toContain(w.char)
    expect(w.sound).toMatch(/^[ㄅ-ㄩ]+[ˊˇˋ]?$/)
  }
})

it('共 108 個習寫字和 10 個複習字，不重複，前後提示不透露答案', () => {
  expect(practiceWords.filter(w => !w.review)).toHaveLength(108)
  expect(practiceWords.filter(w => w.review)).toHaveLength(10)
  expect(new Set(practiceWords.map(w => w.char)).size).toBe(118)
  for (const [i, w] of practiceWords.entries()) {
    const next = practiceWords[(i + 1) % practiceWords.length]
    expect(w.clue).not.toContain(next.char)
    expect(next.clue).not.toContain(w.char)
  }
  const chars = practiceWords.map(w => w.char)
  expect(chars.indexOf('明')).toBeLessThan(chars.indexOf('聰'))
  expect(Math.abs(chars.indexOf('翅') - chars.indexOf('膀'))).toBeGreaterThan(1)
})

// 取自 5dfba9a，避免從新版清單推算出測試資料。
const previous = '衣針單臣敢街滿烏渴喝瓶森林旅行午裝許哈象部竟沉操粗腿柱砍搖沖牽少沿紀陪重相冬冷梨夜臺煙待春貨飯新祝信樂皮寒洋具者伸沙急充遠暖冰灰涼鼓絡欣居冒圍咪幸團聚愉鍋妙熱愛'

it('已完成舊版 80 字的孩子可直接續練全部 38 個新字', () => {
  const writing = Object.fromEntries([...previous].map(c => [c, 'correct' as const]))
  let p: FinalsProgress = { ...emptyProgress(), writing, writingNext: '衣' }
  const seen = new Set<string>()
  for (let i = 0; i < 38; i++) {
    const { char } = writingStart(p)
    expect(previous).not.toContain(char)
    seen.add(char)
    p = markWriting(p, char, true, false)
  }
  expect(seen.size).toBe(38)
  expect(p.writing).toMatchObject(writing)
  expect(Object.keys(p.writing!)).toHaveLength(118)
})

it('練新字保留原本的寫對與還要練，按字找回舊進度', () => {
  const p: FinalsProgress = { ...emptyProgress(), writing: { 衣: 'correct', 針: 'retry' }, writingNext: '針' }
  expect(writingStart(p).char).toBe('針')
  const updated = markWriting(p, '胖', true, false)
  expect(updated.writing).toEqual({ 衣: 'correct', 針: 'retry', 胖: 'correct' })
  expect(writingStart(updated, true).char).toBe('針')
})
