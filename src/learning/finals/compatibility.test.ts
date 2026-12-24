import { createHash } from 'node:crypto'
import { it, expect } from 'vitest'
import { emptyProgress, lessons, lookup, plan, settle, type Round } from './round'

const bank = lessons.flatMap(u => u.questions)

it('與 8615176 的 375 題順序、計分欄位、選項和字卡逐項相容', () => {
  const rows = bank.filter(q => !q.passageId).map(q => [q.id, q.kind, q.group, q.answer,
    q.kind === 'pick' ? q.options : null, q.kind === 'order' ? q.parts : null])
  expect(rows).toHaveLength(375)
  expect(createHash('sha256').update(JSON.stringify(rows)).digest('hex'))
    .toBe('a8034858c9178c870d19fb0d83a828c7a91b1e2f997a4b2ed25b3a02808eaa8f')
})

// 8615176 以 makeRng(37) 抽出的兩份考卷，各作答七題。
const drafts: Round[] = [
  { subject: 'zh', mode: 'exam',
    ids: 'zh9-11 zh8-森 zh8-11 zh9-2 zh8-practice5 zh7-7 zh8-許 zh7-practice5 zh11-practice4 zh12-6 zh10-practice4 zh10-灣 zh10-臺 zh11-扁 zh9-10 zh11-10 zh7-街 zh12-鼓 zh12-11 zh12-practice4'.split(' '),
    answers: ['讓大象上船。在水面處畫線。讓大象下船。搬石頭到船上。', '森', '為了看得更清楚，我戴上了眼鏡。', 'ㄆㄟˊ', '流', '單', 'ㄒㄩˇ'] },
  { subject: 'math', mode: 'exam',
    ids: 'math7-55 math8-28 math6-22 math7-43 math6-39 math6-30 math9-54 math8-16 math10-17 math9-36 math8-8 math10-14 math10-7 math6-26 math8-27 math7-46 math9-1 math7-56 math9-48 math10-21'.split(' '),
    answers: ['3', '30', '12', '積', '20', '26', '6'] },
]
it.each(drafts)('續考 $subject 保留舊題序、已填答案與得分', draft => {
  const p = { ...emptyProgress(), drafts: { [draft.subject]: { ...draft, answeredOn: Array(7).fill('2026-12-23') } } }
  const r = plan(draft.subject, 'exam', p, '2026-12-24')
  expect(r).toMatchObject(draft)
  const answers = [...r.answers, ...r.ids.slice(7).map(id => lookup(id).q.answer)]
  expect(settle(p, { ...r, answers }, '2026-12-24').progress.last?.[draft.subject]).toBe(100)
})

it('填空提示和字數、起頭和字卡、注音和詞語相符', () => {
  for (const q of bank) {
    expect(q.prompt + q.why).not.toMatch(/份數|聲母|韻母|豎心旁|部件/)
    if (!q.id.startsWith('zh')) continue
    if (q.kind === 'order' && q.prompt.startsWith('從「')) {
      // 這兩句要指定前兩張，才能排除同樣通順的另一種語序。
      const count = ['zh10-12', 'zh12-11'].includes(q.id) ? 2 : 1
      expect(q.prompt.startsWith('從「' + q.parts.slice(0, count).join('') + '」開始')).toBe(true)
    }
    if (/^[ㄅ-ㄩ]/.test(q.answer)) expect(q.prompt).toMatch(/^「[^」]+」的「.」怎麼讀？$/)
    if (!q.prompt.includes('□') || q.prompt.includes('標點')) continue
    expect(q.prompt).toContain(q.answer.length === 1 ? '哪個字' : '哪個詞')
  }
  expect(lookup('zh7-3').q.prompt).toBe('「我想買一件新□服。」該填哪個字？')
  expect(lookup('zh7-3').q.sound).toBeUndefined()
})

it('數量問題的解說最後一句有正確數量和題目問的單位', () => {
  // 「先寫一盤有幾顆。」只是提示先寫什麼，題目問的是連加怎麼改成乘法。
  const problems = bank.filter(q => q.id.startsWith('math') && q.prompt.includes('幾') && !q.prompt.includes('用乘法怎麼寫'))
  expect(problems).toHaveLength(91)
  for (const q of problems) {
    const unit = q.prompt.match(/幾(公分|小時|分鐘|時幾分|.)/)![1]
    const last = q.why.split('。').at(-2)!.replace(/\s/g, '')
    if (unit === '時幾分') {
      expect(last, q.id).toContain(q.answer.replace(/\s/g, ''))
      continue
    }
    const ns = q.answer.match(/\d+/g)!.map(Number)
    const total = q.id === 'math6-14' ? q.prompt.match(/\d+/g)!.reduce((n, x) => n + Number(x), 0)
      : q.answer.includes('×') ? ns[0] * ns[1] : ns.at(-1)
    expect(last, q.id).toMatch(new RegExp(`(^|[^0-9])${total}${unit}`))
    const context = q.prompt.match(/^每(排|盒). (\d+) .[^，]*，[^\d]*(\d+) /)
    if (q.kind === 'number' && context) {
      const [, container, a, b] = context
      expect(Number(total)).toBe(Number(a) * Number(b))
      expect(q.why).toContain(`每${container} ${a} ${unit}，有 ${b} ${container}。`)
    }
  }
})
