// pnpm dev --port 5182 --strictPort，再執行 pnpm e2e:finals
import assert from 'node:assert/strict'
import { freshApp, launch } from './e2e-lib.mjs'
const browser = await launch()
try {
  const { page, errors } = await freshApp(browser, { width: 1024, height: 768 })
  page.setDefaultTimeout(4500)
  const by = name => page.getByTestId('finals-' + name)
  const click = name => page.getByRole('button', { name, exact: true }).click()
  const checkWidth = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  const shot = async name => {
    if (process.env.SHOTS) {
      await page.waitForTimeout(380)
      await page.screenshot({ path: process.env.SHOTS + '/' + name + '.png', fullPage: true })
    }
  }
  const seen = new Set()
  async function answer(wrong = false) {
    const id = await by('question').getAttribute('data-id')
    const q = await page.evaluate(async id => (await import('/src/learning/finals/round.ts')).lookup(id).q, id)
    if (!seen.has(q.kind)) {
      seen.add(q.kind)
      await shot(q.kind)
    }
    if (q.cups && !seen.has('cups')) {
      seen.add('cups')
      await shot('cups')
    }
    await checkWidth()
    if (q.kind === 'pick' || q.kind === 'scale') {
      if (wrong) await page.locator('.fq-options button').filter({ hasNotText: q.answer }).first().click()
      else await click(q.answer)
    } else if (q.kind === 'number') {
      for (const n of wrong ? '0' : q.answer) await click(n)
    } else if (q.kind === 'order') {
      for (const part of wrong ? [...q.parts].reverse() : q.parts) await click(part)
    } else if (!wrong) {
      assert.ok(await by('submit').isDisabled())
      await page.getByText('先按按鈕撥動指針，再確定答案。').waitFor()
      const [h, m] = q.answer.split(':').map(Number)
      for (let i = 0; i < h % 12; i++) await click('進 1 時')
      for (let i = 0; i < m / 5; i++) await click('進 5 分')
    }
    assert.ok(await by('submit').isEnabled())
    await by('submit').click()
    await page.waitForFunction(id => document.querySelector('[data-testid=finals-question]')?.dataset.id !== id || document.querySelector('[data-testid=finals-next]'), id)
    return id
  }
  await page.getByTestId('candy-map').click()
  await by('go').waitFor()
  await checkWidth()
  await shot('map')
  await by('go').click()
  await by('zh7').waitFor()
  for (const [width, height] of [[1024, 768], [390, 844], [768, 1024], [1280, 800]]) {
    await page.setViewportSize({ width, height })
    await checkWidth()
    await shot('menu-' + width)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await by('bonus').click()
  const grid = page.locator('.fq-writing canvas')
  const box = await grid.boundingBox()
  await page.mouse.move(box.x + 10, box.y + 15)
  await page.mouse.down()
  await page.mouse.move(box.x + 70, box.y + 15)
  await page.mouse.up()
  const hasInk = () => grid.evaluate(el => el.getContext('2d').getImageData(0, 0, 500, 500).data.some(x => x > 0))
  assert.ok(await hasInk())
  await click('重寫')
  assert.ok(!await hasInk())
  await click('對答案')
  await shot('writing')
  await click('還要練')
  await page.getByText('一根縫衣□（ㄓㄣ）', { exact: true }).waitFor()
  await click('回選關')
  await by('bonus').click()
  await page.getByText('一根縫衣□（ㄓㄣ）', { exact: true }).waitFor()
  await click('只練「還要練」的字（1）')
  await page.getByText('新□服（ㄧ）', { exact: true }).waitFor()
  await click('對答案')
  await click('我寫對了')
  await page.getByText('一根縫衣□（ㄓㄣ）', { exact: true }).waitFor()
  await click('第 10 課')
  for (let i = 0; i < 3; i++) {
    await click('對答案')
    await click('我寫對了')
  }
  await page.getByText('雪□（ㄌㄧˊ）', { exact: true }).waitFor()
  await click('對答案')
  assert.equal(await page.locator('.fq-writing > div').innerText(), '梨')
  await click('第 7 課')
  for (const char of '針單臣敢街滿') {
    await click('對答案')
    assert.equal(await page.locator('.fq-writing > div').innerText(), char)
    await click('我寫對了')
  }
  await page.getByText('□鴉（ㄨ）', { exact: true }).waitFor()
  await checkWidth()
  await click('回選關')
  await by('math').click()
  await by('bonus').click()
  await shot('match')
  const cards = page.locator('.fq-pairs > div:first-child button')
  for (const expr of await cards.allTextContents()) {
    const [a, b] = expr.split(' × ').map(Number)
    await click(expr)
    await click(String(a * b))
  }
  await page.getByText('五顆都採到了！').waitFor()
  await click('回選關')
  await by('math8').click()
  for (let i = 0; i < 5; i++) {
    await answer()
    await by('next').click()
  }
  assert.ok(seen.has('setClock'), '單課要實際撥鐘')
  seen.delete('setClock')
  await click('回去選關')
  await by('zh').click()
  await page.setViewportSize({ width: 1024, height: 768 })
  await by('zh7').click()
  for (let i = 0; i < 5; i++) {
    await answer()
    await by('next').click()
  }
  await by('result').waitFor()
  assert.match(await by('result').innerText(), /蘋果已放進背包/)
  await click('回去選關')
  for (const subject of ['zh', 'math']) {
    await by(subject).click()
    await by('exam').click()
    const first = await answer(subject === 'zh')
    assert.equal(await by('next').count(), 0)
    await click('回選關')
    await page.reload()
    await page.getByTestId('candy-map').click()
    await by('go').click()
    await by(subject).click()
    assert.match(await by('exam').innerText(), /繼續挑戰/)
    await by('exam').click()
    for (let i = 1; i < 20; i++) await answer()
    await by('result').waitFor()
    assert.match(await by('result').innerText(), subject === 'zh' ? /95 分/ : /100 分/)
    await shot(subject + '-result')
    if (subject === 'zh') {
      await click('重練錯題')
      assert.equal(await answer(), first)
      await by('next').click()
      await by('result').waitFor()
    }
    await click('回去選關')
    assert.ok(await by('review').isDisabled())
  }
  assert.ok(seen.has('setClock'), '考卷要實際撥鐘')
  assert.deepEqual(errors, [])
  console.log('期末闖關通過，涵蓋', [...seen].join(', '))
} finally {
  await browser.close()
}
