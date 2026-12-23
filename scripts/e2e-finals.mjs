// pnpm dev --port 5182 --strictPort，再執行 pnpm e2e:finals
import assert from 'node:assert/strict'
import { freshApp, launch, openParentTab } from './e2e-lib.mjs'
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
  let examSubject
  let listened = false
  async function answer(wrong = false) {
    const id = await by('question').getAttribute('data-id')
    const q = await page.evaluate(async id => (await import('/src/learning/finals/round.ts')).lookup(id).q, id)
    if (examSubject) {
      const listen = page.getByRole('button', { name: '唸題', exact: true })
      if (examSubject === 'zh' || /[ㄅ-ㄩ]|讀音|怎麼讀|讀什麼/.test(q.prompt)) {
        assert.equal(await listen.count(), 0)
      } else {
        await listen.waitFor()
        if (!listened) {
          await page.evaluate(async () => (await import('/src/db/db.ts')).db.settings.update('main', { voiceOn: false }))
          await listen.waitFor({ state: 'detached' })
          await page.evaluate(async () => (await import('/src/db/db.ts')).db.settings.update('main', { voiceOn: true }))
          await listen.click()
          const spoken = await page.evaluate(() => window.__gqVoiceMiss?.at(-1)?.text)
          assert.equal(spoken, q.prompt.replaceAll('□', '空格').replaceAll('×', '乘以').replaceAll('＋', '加')
            .replaceAll('－', '減').replaceAll('＝', '等於'))
          listened = true
        }
      }
    }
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
  await checkWidth()
  await click('還要練')
  await page.getByText('吃太多會變□（ㄆㄤˋ）', { exact: true }).waitFor()
  await click('回選關')
  await by('bonus').click()
  await page.getByText('吃太多會變□（ㄆㄤˋ）', { exact: true }).waitFor()
  await click('只練「還要練」的字（1）')
  await page.getByText('新□服（ㄧ）', { exact: true }).waitFor()
  await click('對答案')
  await click('我寫對了')
  await page.getByText('吃太多會變□（ㄆㄤˋ）', { exact: true }).waitFor()
  await click('第 10 課')
  for (let i = 0; i < 3; i++) {
    await click('對答案')
    await click('我寫對了')
  }
  await page.getByText('雪□（ㄌㄧˊ）', { exact: true }).waitFor()
  await click('對答案')
  assert.equal(await page.locator('.fq-writing > div').innerText(), '梨')
  await click('我寫對了')
  await click('對答案')
  await click('我寫對了')
  await click('對答案')
  await page.getByText('課本寫「臺」。', { exact: true }).waitFor()
  await click('第 12 課')
  await click('對答案')
  await click('我寫對了')
  await page.getByText('小狗餓了，□想吃東西（ㄊㄚ）', { exact: true }).waitFor()
  assert.equal(await page.getByText('動物用「牠」。', { exact: true }).count(), 0)
  await click('對答案')
  await page.getByText('動物用「牠」。', { exact: true }).waitFor()
  assert.equal(await page.locator('.fq-writing > div').innerText(), '牠')
  await click('第 7 課')
  for (const char of '胖針明東臣簡敢西單聰街直棒眼滿哪思') {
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
  assert.match(await by('zh7').innerText(), /答對過 5／20 題/)
  assert.match(await by('zh7').innerText(), /食物已拿到/)
  let wrongId
  for (const subject of ['zh', 'math']) {
    examSubject = subject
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
    examSubject = undefined
    await by('result').waitFor()
    assert.match(await by('result').innerText(), subject === 'zh' ? /95 分/ : /100 分/)
    await shot(subject + '-result')
    if (subject === 'zh') {
      wrongId = first
      await click('重練錯題')
      assert.equal(await answer(), first)
      await by('next').click()
      await by('result').waitFor()
    }
    await click('回去選關')
    assert.ok(await by('review').isDisabled())
    if (subject === 'zh') assert.match(await by('review').innerText(), /明天再考 1 題/)
  }
  assert.ok(seen.has('setClock'), '考卷要實際撥鐘')
  assert.ok(listened, '數學考卷實際按過唸題')
  await by('zh').click()
  await page.evaluate(async () => (await import('/src/domain/clock.ts')).shiftClock(86400000))
  await by('review').getByText('還有 1 題').waitFor()
  for (const [width, height] of [[390, 844], [768, 1024], [1024, 768]]) {
    await page.setViewportSize({ width, height })
    await checkWidth()
    await shot('progress-' + width)
  }
  await by('review').click()
  assert.equal(await answer(), wrongId)
  await by('next').click()
  await click('回去選關')
  await by('review').getByText('沒有錯題').waitFor()
  assert.ok(await by('review').isDisabled())
  await click('回地圖')
  await click('回首頁')
  await openParentTab(page, '本週')
  await click('期末闖關另計，前往學習報告看進度')
  await by('report').waitFor()
  assert.match(await by('report').innerText(), /寫對 24／118 字/)
  assert.equal(await by('report').locator('tbody tr').count(), 11)
  for (const [subject, score] of [['zh', 95], ['math', 100]]) {
    const text = await page.getByTestId('report-finals-' + subject).innerText()
    assert.ok(text.includes('上次 ' + score + ' 分') && text.includes('最高 ' + score + ' 分'))
  }
  for (const [width, height] of [[390, 844], [768, 1024], [1024, 768]]) {
    await page.setViewportSize({ width, height })
    await checkWidth()
    assert.ok(await by('report').evaluate(el => el.scrollWidth <= el.clientWidth + 1))
    await shot('report-' + width)
    if (process.env.SHOTS) await by('report').screenshot({ path: process.env.SHOTS + '/detail-' + width + '.png' })
  }
  assert.deepEqual(errors, [])
  console.log('期末闖關通過，涵蓋', [...seen].join(', '))
} finally {
  await browser.close()
}
