import { createElement } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { expect, it } from 'vitest'
import { lessons } from '../../../learning/finals/round'
import passages from '../../../learning/finals/passages.json'
import { Passage, soundAt, explanationText } from './Passage'

const all = lessons.flatMap(unit => unit.questions)
it('舊題沒出現的國字都有旁注，多音字和輕聲照句子讀', () => {
  const old = JSON.stringify(all.filter(q => !q.passageId))
  const chars = [...new Set(JSON.stringify(passages).match(/\p{Script=Han}/gu))].filter(c => !old.includes(c))
  for (const char of chars) expect(soundAt(char, 0), char).toMatch(/^[˙ㄅ-ㄩ][ㄅ-ㄩˊˋˇ]*$/)
  expect(soundAt('背包', 0)).toBe('ㄅㄟ')
  expect(soundAt('背不動', 0)).toBe('ㄅㄟ')
  expect(soundAt('縫好', 0)).toBe('ㄈㄥˊ')
  expect(soundAt('謝謝', 1)).toBe('˙ㄒㄧㄝ')
})

it('閱讀補注七字，「種」只按種樹的用法讀第四聲', () => {
  expect([...'端殼灘撿縮餓種'].map(c => soundAt(c, 0))).toEqual([
    'ㄉㄨㄢ', 'ㄎㄜˊ', 'ㄊㄢ', 'ㄐㄧㄢˇ', 'ㄙㄨㄛ', 'ㄜˋ', 'ㄓㄨㄥˋ',
  ])
  // 新用法（例如「一種」、「種子」）須先依上下文分讀音，再擴充這份清單。
  const treeUses = ['時候種的', '是誰種的', '不是種樹', '所以種樹', '樹剛種下', '爸爸種的']
  for (const [id, story] of Object.entries(passages)) {
    const text = JSON.stringify(story)
    for (const { index } of text.matchAll(/種/g)) {
      expect(treeUses, id + ' 請先核對「種」的讀音').toContain(text.slice(index - 2, index + 2))
    }
  }
})

it('閱讀題只有送出後才標亮，兩段引文都標出，也只講選到的錯因', () => {
  for (const q of all.filter(q => q.passageId)) {
    const show = (reveal: boolean) => render(createElement(Passage, { q, reveal }))
    expect(show(false)).not.toContain('<mark>')
    const marked = [...show(true).matchAll(/<mark>(.*?)<\/mark>/g)].map(m => m[1].replace(/<[^>]+>/g, ''))
    expect(marked.join('')).toBe(q.evidence!.replaceAll('……', ''))
    expect(explanationText(q, q.answer)).toBe(q.why)
    for (const [wrong, reason] of Object.entries(q.whyWrong!)) {
      expect(explanationText(q, wrong)).toBe(reason + q.why)
      expect(explanationText({ ...q, whyWrong: undefined }, wrong)).toBe(q.why)
    }
  }
})
