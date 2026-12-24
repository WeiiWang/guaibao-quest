import { createElement } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { expect, it } from 'vitest'
import { lessons, lookup } from '../../../learning/finals/round'
import { answerText, CorrectAnswer, Reading } from './FinalsText'
import { Diagram, FinalsTask } from './FinalsTask'

it('18 題改錯字顯示劃掉的錯字和正字，改正後整句與解說一致', () => {
  const qs = lessons.flatMap(l => l.questions.filter(q => q.group === 'proofread'))
  expect(qs).toHaveLength(18)
  for (const q of qs) {
    expect(q.correction).toMatch(/^\p{Script=Han}$/u)
    const sentence = q.prompt.split('」')[0].slice(1)
    expect(q.why.endsWith(sentence.replace(q.answer, q.correction!))).toBe(true)
    expect(render(createElement(CorrectAnswer, { q }))).toContain(`<s class="fq-mistake">${q.answer}</s> → <b>${q.correction}</b>`)
  }
})

it('選字後仍能確認注音，不提示對錯', () => {
  const { prompt, sound } = lookup('zh11-伸').q
  for (const text of ['伸', '身']) {
    const html = render(createElement(Reading, { text: prompt, fill: { text, sound } }))
    expect(html).toContain('<i>ㄕㄣ</i><b>' + text + '</b>')
    expect(html).not.toContain('is-right')
  }
})

it('讀鐘和解答的數字在指針上層，筆畫有淺色外框', () => {
  const clocks = lessons.flatMap(l => l.questions.filter(q => q.clock || q.kind === 'setClock'))
  expect(clocks).toHaveLength(18)
  for (const q of clocks) {
    const html = render(createElement(Diagram, { q }))
    expect(html.indexOf('<text')).toBeGreaterThan(html.lastIndexOf('<path'))
    expect(html.match(/paint-order="stroke"/g)).toHaveLength(12)
  }
})

it('存檔時五種操作的所有按鈕都鎖住，重試時恢復輸入', () => {
  for (const id of ['zh11-伸', 'math6-1', 'zh7-11', 'math8-15', 'math10-1']) {
    const q = lookup(id).q
    const buttons = (busy: boolean) => render(createElement(FinalsTask, { q, busy, label: '確定', submit: () => {} })).match(/<button[^>]*>/g)!
    expect(buttons(true).length).toBeGreaterThan(1)
    expect(buttons(true).every(b => b.includes('disabled'))).toBe(true)
    expect(buttons(false).some(b => !b.includes('disabled'))).toBe(true)
  }
})

it('標點選項和選好的格子都有完整的名稱', () => {
  const names: Record<string, string> = { '？': '問號', '、': '頓號', '。': '句號', '：': '冒號', '！': '驚嘆號' }
  for (const id of ['zh7-10', 'zh9-practice5', 'zh12-practice5']) {
    const q = lookup(id).q
    if (q.kind !== 'pick') throw new Error(id)
    expect(render(createElement(CorrectAnswer, { q }))).toContain(q.answer + '（' + names[q.answer] + '）')
    const task = render(createElement(FinalsTask, { q, busy: false, label: '確定', submit: () => {} }))
    for (const text of q.options) {
      expect(answerText(text)).toBe(text + '（' + names[text] + '）')
      const label = 'aria-label="' + names[text] + '"'
      expect(task).toContain(label)
      expect(render(createElement(Reading, { text: q.prompt, fill: { text } }))).toContain(label)
    }
  }
})
