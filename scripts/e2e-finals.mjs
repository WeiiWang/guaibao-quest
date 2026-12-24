// pnpm dev --port 5182 --strictPort，再執行 pnpm e2e:finals
import assert from 'node:assert/strict'
import { freshApp as setup, launch, openParentTab, touchSender } from './e2e-lib.mjs'
const browser = await launch()
async function freshApp(browser, viewport, opts) {
  return setup(browser, viewport, { ...opts, fixedTime: new Date('2026-12-26T12:00:00') })
}
const optionName = text => ({ '？': '問號', '。': '句號', '、': '頓號', '！': '驚嘆號', '：': '冒號' })[text] ?? text

async function chooseWrongOption(page, answer) {
  // 逐字比對整個選項，「ㄇㄧˇ」和「ㄇㄧˋ」都包含正解「ㄇㄧ」。
  const buttons = page.locator('.fq-options button')
  const index = (await buttons.allTextContents()).findIndex(text => text !== answer)
  assert.ok(index >= 0, '應有不同於正解的選項：' + answer)
  await buttons.nth(index).click()
}

async function practiceCase(browser, id, viewport = { width: 360, height: 640 }) {
  const t = await freshApp(browser, viewport)
  const { page } = t
  page.setDefaultTimeout(6000)
  await page.evaluate(async id => {
    const { db } = await import('/src/db/db.ts')
    const { emptyProgress } = await import('/src/learning/finals/round.ts')
    await db.settings.update('main', { finals: { ...emptyProgress(), missed: [id] }, voiceOn: true })
    location.hash = 'finals'
  }, id)
  // 等整頁上移 14px 的進場動畫結束，再量格子、按鈕和鐘面的座標。
  await page.getByTestId('finals').evaluate(async el => {
    await Promise.all(el.getAnimations().filter(a => a.animationName === 'screen-in').map(a => a.finished))
  })
  const by = name => page.getByTestId('finals-' + name)
  if (id.startsWith('math')) await by('math').click()
  await by('review').click()
  assert.equal(await by('question').getAttribute('data-id'), id)
  return { ...t, by }
}

// 寵物本身也是按鈕。比完整的框，避免只測中心點而漏掉被擋的下緣。
async function checkBuddy(card) {
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const pet = card.querySelector('.fq-buddy')
  if (!pet.getClientRects().length) return []
  const problems = new Set()
  const targets = [...card.querySelectorAll('button:not(.fq-buddy), .fq-explain')].filter(el =>
    el.getClientRects().length && getComputedStyle(el).visibility === 'visible')
  for (const el of targets.filter(el => el.matches('button:enabled'))) {
    const r = el.getBoundingClientRect()
    const x = r.left + r.width / 2, y = r.top + r.height / 2
    const points = [[x, y], [x, r.top + 2], [x, r.bottom - 2], [r.left + 2, y], [r.right - 2, y]]
    if (points.some(([px, py]) => !el.contains(document.elementFromPoint(px, py)))) {
      problems.add(`${el.textContent} 中心或邊緣點不到`)
    }
  }
  const check = () => {
    const p = pet.getBoundingClientRect()
    for (const el of targets) {
      const r = el.getBoundingClientRect()
      const dx = Math.min(p.right, r.right) - Math.max(p.left, r.left)
      const dy = Math.min(p.bottom, r.bottom) - Math.max(p.top, r.top)
      if (dx > 0 && dy > 0) problems.add(`寵物蓋住 ${el.className || el.textContent} ${dy.toFixed(1)}px`)
    }
  }
  check()
  // 歪頭、跳起和答對歡呼的最高點都可能比靜止時高。
  for (const animation of pet.getAnimations()) {
    const time = animation.currentTime
    for (const frame of animation.effect.getKeyframes()) {
      animation.currentTime = frame.computedOffset * animation.effect.getTiming().duration
      check()
    }
    animation.currentTime = time
  }
  return [...problems]
}

// 短題看卡片位置，長題、閱讀和圖表看確定鍵能否留在首屏。
async function portraitQuestions() {
  const issues = []
  // 裝置全高、Safari 有工具列（前三台為模擬器實測）與主畫面扣除狀態列的視窗。
  const sizes = [[768, 1024], [820, 1180], [810, 994], [820, 1094], [744, 1047], [768, 938],
    [820, 1156], [810, 1060], [768, 1004]]
  for (const id of ['zh7-1', 'zh7-3', 'zh7-10', 'zh7-12', 'zh10-read01-2', 'zh8-read02-2',
    'math6-24', 'math6-27', 'math8-13', 'math10-10']) {
    const { page, by, ctx, errors } = await practiceCase(browser, id, { width: 768, height: 1024 })
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height })
      const layout = await by('question').evaluate(async card => {
        await document.fonts.ready
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        const rect = el => el.getBoundingClientRect()
        const paper = rect(card)
        const send = rect(card.querySelector('[data-testid=finals-submit]'))
        const options = [...card.querySelectorAll('.fq-options button')]
        const buttons = [...card.querySelectorAll('button')].filter(el =>
          el.getClientRects().length && getComputedStyle(el).visibility === 'visible')
        return {
          font: parseFloat(getComputedStyle(card.querySelector('.fq-ask')).fontSize),
          options: options.map(el => rect(el).height),
          optionFont: options.map(el => parseFloat(getComputedStyle(el).fontSize)),
          reading: card.matches('.fq-reading'), side: !!card.querySelector('.has-side'), long: !!card.querySelector('.is-long'),
          center: (paper.top + paper.bottom) / 2 / innerHeight,
          gap: send.top - rect(card.querySelector('.fq-work')).bottom,
          top: send.top, bottom: send.bottom, scrollY,
          minButton: Math.min(...buttons.map(el => rect(el).height)),
          overflow: document.documentElement.scrollWidth > innerWidth + 1,
        }
      })
      // 原本就用大字的平板不可縮小。標點筆畫小，須維持 3rem。
      const large = width >= 780 && height >= 960
      const minFont = large ? 39.2 : 36
      const minOption = layout.reading ? 100 : layout.side ? (large ? 116 : 100)
        : layout.long ? (large ? 104 : 100) : (large ? 136 : 120)
      const minOptionFont = id === 'zh7-10' ? 48 : id === 'zh7-1' ? minFont : 0
      const blocked = await by('question').evaluate(checkBuddy)
      if (blocked.length) issues.push(`${width}×${height} ${id} ${blocked.join('、')}`)
      if (layout.font < minFont || layout.options.some(h => h < minOption) || layout.minButton < 48 ||
          (minOptionFont && (!layout.optionFont.length || layout.optionFont.some(px => px < minOptionFont))) ||
          layout.center < .4 || layout.center > .6 || layout.gap < 0 || layout.gap > 44 ||
          layout.scrollY !== 0 || layout.top < 0 || layout.bottom > height || layout.overflow) {
        issues.push(`${width}×${height} ${id} ${JSON.stringify(layout)}`)
      }
    }
    if (id === 'zh7-1' || id === 'zh7-10') {
      if (id === 'zh7-1') {
        await page.getByRole('button', { name: 'ㄆㄤˋ', exact: true }).click()
        await by('submit').click()
        await by('next').waitFor()
      }
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height })
        if (id === 'zh7-10') await page.getByTestId('companion').evaluate(el => el.click())
        const blocked = await by('question').evaluate(checkBuddy)
        if (blocked.length) issues.push(`${width}×${height} ${id} ${blocked.join('、')}`)
      }
    }
    assert.deepEqual(errors, [])
    await ctx.close()
  }
  for (const [width, height] of sizes) await portraitTransition(width, height, issues)
  assert.equal(issues.length, 0, ['直向題卡與解說置中、題字和選項不縮小，確定鍵緊跟作答區且不用捲動', ...issues].join('\n'))
}

// 連做兩道相近長度的短題。解說有自己的高度，三個狀態的卡片中心應保持一致。
// 每個尺寸用同一個視窗做完三步，避免 WebKit 縮放時將前個視窗的高度算進位移。
async function portraitTransition(width, height, issues) {
  const t = await trip({ width, height }, { seen: ['finals-intro'], ctxOpts: { reducedMotion: 'reduce' } })
  await t.page.evaluate(async () => {
    const { db } = await import('/src/db/db.ts')
    const { emptyProgress } = await import('/src/learning/finals/round.ts')
    await db.settings.update('main', { finals: { ...emptyProgress(), missed: ['zh7-1', 'zh7-2'] } })
  })
  await t.go()
  await t.by('review').click()
  const position = () => t.by('question').evaluate(async card => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const { top, bottom } = card.getBoundingClientRect()
    return { top, center: (top + bottom) / 2, send: card.querySelector('.fq-send').getBoundingClientRect().bottom, scrollY }
  })
  const ask = await position()
  const first = await t.answer(true)
  await t.by('next').waitFor()
  const feedback = await position()
  await t.by('next').click()
  await t.by('submit').waitFor()
  assert.notEqual(await t.by('question').getAttribute('data-id'), first.id)
  const states = [ask, feedback, await position()]
  if (states.some(s => s.scrollY !== 0 || s.send > height || Math.abs(s.center - ask.center) > 2 ||
      s.center < height * .4 || s.center > height * .6 || Math.abs(s.top - ask.top) > height * .08)) {
    issues.push(`${width}×${height} 作答、解說、下一題 ${JSON.stringify(states)}`)
  }
  assert.deepEqual(t.errors, [])
  await t.ctx.close()
}

async function checkVerdict(page, right) {
  const state = await page.locator('.fq-cheer > strong').first().evaluate(el => {
    const icon = el.querySelector(':scope > svg')
    const color = getComputedStyle(el).color
    const height = () => el.parentElement.getBoundingClientRect().height
    const after = height()
    if (!icon) return { color, check: false }
    const check = icon.getAttribute('aria-hidden') === 'true' && icon.getBoundingClientRect().width > 0
    // 還原成原本的純文字，連同旁邊的食物獎勵一起量。
    icon.remove()
    el.classList.remove('fq-correct')
    const before = height()
    el.classList.add('fq-correct')
    el.prepend(icon)
    return { color, check, before, after }
  })
  assert.equal(state.color, right ? 'rgb(15, 85, 64)' : 'rgb(133, 75, 35)')
  assert.equal(state.check, right)
  if (right) assert.equal(state.after, state.before, '加上勾勾不改變回饋列高度')
}

async function numberBlank() {
  const { page, by, ctx, errors } = await practiceCase(browser, 'math9-31', { width: 1024, height: 768 })
  const gap = page.locator('.fq-ask .fq-blank')
  const before = await gap.boundingBox()
  for (const digit of ['2', '8']) {
    await page.getByRole('button', { name: digit, exact: true }).click()
    assert.deepEqual(await gap.boundingBox(), before)
  }
  assert.equal(await gap.locator('b').innerText(), '28')
  await by('submit').click()
  await by('next').waitFor()
  assert.equal(await gap.locator('b').innerText(), '28')
  assert.deepEqual(errors, [])
  await ctx.close()
}

async function checkEmptySound(gap, sound) {
  await gap.waitFor()
  const state = await gap.evaluate(el => {
    const label = el.querySelector('i')
    const r = el.getBoundingClientRect()
    const s = label.getBoundingClientRect()
    const marks = [el, ...el.querySelectorAll('*')].flatMap(node =>
      ['::before', '::after'].map(pseudo => getComputedStyle(node, pseudo).content))
    return {
      text: el.textContent, children: [...el.children].map(n => n.tagName),
      marks: marks.filter(c => c !== 'none' && c !== 'normal'),
      dx: (s.left + s.right - r.left - r.right) / 2,
      dy: (s.top + s.bottom - r.top - r.bottom) / 2,
    }
  })
  assert.deepEqual(state.children, ['I'])
  assert.equal(state.text, sound === 'ㄧ' ? '注音 ㄧ' : sound)
  assert.deepEqual(state.marks, [], '空格內不能用偽元素畫底線或符號')
  assert.ok(Math.abs(state.dx) < 1 && Math.abs(state.dy) < 1, '未填的注音要置中：' + JSON.stringify(state))
  assert.ok(await gap.locator('i').isVisible())
  if (sound === 'ㄧ') assert.ok(await gap.locator('small').isVisible())
}

async function blankFeedback() {
  const { page, by, ctx, errors } = await practiceCase(browser, 'zh11-伸')
  const gap = page.locator('.fq-ask .fq-blank')
  await checkEmptySound(gap, 'ㄕㄣ')
  const emptyBox = await gap.boundingBox()
  assert.equal(await gap.locator('b').count(), 0)
  assert.equal(await page.getByRole('button', { name: '唸題', exact: true }).count(), 0)
  const before = await by('submit').boundingBox()
  await page.getByRole('button', { name: '身', exact: true }).click()
  assert.equal(await gap.locator('b').innerText(), '身')
  assert.equal(await gap.locator('i').innerText(), 'ㄕㄣ')
  assert.ok(await gap.locator('i').isVisible())
  assert.deepEqual(await gap.boundingBox(), emptyBox)
  const word = await gap.locator('b').boundingBox()
  assert.ok(word.x + word.width <= (await gap.locator('i').boundingBox()).x)
  assert.deepEqual(await by('submit').boundingBox(), before)
  await by('submit').click()
  await by('next').waitFor()
  assert.equal(await gap.locator('b').innerText(), '伸')
  assert.equal((await gap.boundingBox()).width, emptyBox.width)
  const listen = await page.getByRole('button', { name: '唸解法' }).boundingBox()
  assert.ok(listen.y + listen.height <= (await by('next').boundingBox()).y)
  assert.deepEqual(errors, [])
  await ctx.close()
}

async function retryAndRepeat() {
  const { page, ctx, errors } = await freshApp(browser, { width: 390, height: 664 })
  page.setDefaultTimeout(6000)
  const by = name => page.getByTestId('finals-' + name)
  await page.evaluate(async () => {
    const { getDb } = await import('/src/db/db.ts')
    const { emptyProgress, plan } = await import('/src/learning/finals/round.ts')
    const db = getDb()
    const p = emptyProgress()
    const paper = plan('zh', 'exam', p, '2026-12-24')
    paper.ids[0] = paper.ids[1] = 'zh11-伸'
    p.drafts.zh = paper
    await db.settings.update('main', { finals: p })
    location.hash = 'finals'
  })
  await by('exam').click()
  await page.getByRole('button', { name: '身', exact: true }).click()
  await page.evaluate(async () => {
    const db = (await import('/src/db/db.ts')).getDb()
    const transaction = db.transaction
    db.transaction = function (mode, tables, ...rest) {
      if (mode !== 'rw' || !Array.isArray(tables) || !tables.includes(db.inventory)) {
        return transaction.call(this, mode, tables, ...rest)
      }
      db.transaction = transaction
      return new Promise((_, reject) => { window.failSave = () => reject(new Error('test')) })
    }
  })
  await by('submit').click()
  await page.waitForFunction(() => !!window.failSave)
  assert.equal(await page.locator('.fq-options button:disabled').count(), 3)
  await page.locator('.fq-options button').evaluateAll(nodes => nodes.forEach(n => n.click()))
  const gap = page.locator('.fq-ask .fq-blank')
  assert.equal(await gap.locator('b').innerText(), '身')
  await page.evaluate(() => window.failSave())
  await page.getByText('沒有存好，請再按一次。').waitFor()
  assert.ok(await by('submit').isEnabled())
  assert.equal(await page.locator('.fq-options button:disabled').count(), 0)
  assert.equal(await gap.locator('b').innerText(), '身')
  await by('submit').click()
  await page.locator('.fq-status b').filter({ hasText: '2 / 20' }).waitFor()
  assert.equal(await gap.locator('b').count(), 0)
  assert.equal(await page.locator('.fq-options [aria-pressed=true]').count(), 0)
  assert.ok(await by('submit').isDisabled())
  const answers = await page.evaluate(async () => (await (await import('/src/db/db.ts')).getDb().settings.get('main')).finals.drafts.zh.answers)
  assert.deepEqual(answers, ['身'])
  assert.deepEqual(errors, [])
  await ctx.close()
}

async function checkNoSelection(page) {
  assert.equal(await page.evaluate(() => getSelection().toString()), '', '拖指針時不能反白文字')
}

async function longFeedback() {
  const { page, by, ctx, errors } = await practiceCase(browser, 'math6-32', { width: 390, height: 664 })
  const answer = await page.evaluate(async () => (await import('/src/learning/finals/round.ts')).lookup('math6-32').q.answer)
  await chooseWrongOption(page, answer)
  await by('submit').click()
  await by('next').waitFor()
  const why = await page.locator('.fq-why').boundingBox()
  const foot = await page.locator('.fq-foot').boundingBox()
  // 8615176 在相同尺寸下有 100px 需要往下捲才讀得到。
  assert.ok(why.y + why.height - foot.y <= 100)
  // 小手機上，孩子選錯的兩道算式也要各自完整。
  await page.setViewportSize({ width: 360, height: 640 })
  const sums = await page.locator('.fq-cheer strong').first().evaluate(el =>
    [...el.querySelectorAll('.fq-word')].filter(word => /^\d+[＋－]\d+＝\d+，?$/.test(word.textContent)).map(word =>
      new Set(Array.from(word.getClientRects(), rect => Math.round(rect.top))).size))
  assert.deepEqual(sums, [1, 1])
  await page.setViewportSize({ width: 390, height: 664 })
  await page.locator('.fq-why').scrollIntoViewIfNeeded()
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await page.waitForFunction(() => document.querySelector('.fq-why').getBoundingClientRect().bottom <= document.querySelector('.fq-foot').getBoundingClientRect().top)
  assert.deepEqual(errors, [])
  await ctx.close()
}

async function punctuationFeedback() {
  const { page, ctx, by, errors } = await practiceCase(browser, 'zh9-practice5')
  await page.getByRole('button', { name: '問號', exact: true }).click()
  await by('submit').click()
  await by('next').waitFor()
  assert.match(await page.locator('.fq-cheer strong').first().innerText(), /「？（問號）」/)
  assert.match(await page.locator('.fq-answer').innerText(), /：（冒號）/)
  await by('next').click()
  await by('result').waitFor()
  assert.match(await page.locator('.fq-corrections .fq-yours').innerText(), /？（問號）/)
  assert.match(await page.locator('.fq-corrections .fq-answer').innerText(), /：（冒號）/)
  assert.deepEqual(errors, [])
  await ctx.close()

  // innerText 不會反映自動換行。用最長的標點名稱，確認窄螢幕上也能一行讀完。
  const narrow = await practiceCase(browser, 'zh12-practice5')
  await narrow.page.getByRole('button', { name: '驚嘆號', exact: true }).click()
  await narrow.by('submit').click()
  await narrow.by('next').waitFor()
  const wrong = narrow.page.locator('.fq-cheer strong').getByText('「！（驚嘆號）」。', { exact: true })
  // Chromium 會把同一行的引號和內文分成不同方框，比對它們的垂直位置。
  const lines = await wrong.evaluate(el => new Set(Array.from(el.getClientRects(), rect => Math.round(rect.top))).size)
  assert.equal(lines, 1)
  assert.deepEqual(narrow.errors, [])
  await narrow.ctx.close()
}

async function dragWithThumb() {
  const { page, ctx, by, errors } = await practiceCase(browser, 'math8-17', { width: 820, height: 1180 })
  const face = page.locator('.fq-adjust svg')
  const box = await face.boundingBox()
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  const r = box.width * 80 / 220
  const thumb = { id: 1, x: 8, y }
  const finger = { id: 2, x, y: y - r }
  const send = await touchSender(ctx, page)
  await face.evaluate(el => el.addEventListener('pointerdown', e => { window.clockPrimary = e.isPrimary }, { once: true }))
  await send('touchStart', [thumb])
  await send('touchStart', [thumb, finger])
  await send('touchMove', [thumb, { id: 2, x: x + r, y }])
  await send('touchEnd', [])
  await send.detach()
  assert.equal(await page.evaluate(() => window.clockPrimary), false)
  assert.equal(await face.locator('path[stroke="#c33f31"]').getAttribute('transform'), 'rotate(90)')
  assert.ok(await by('submit').isEnabled())
  await checkNoSelection(page)
  assert.deepEqual(errors, [])
  await ctx.close()
}

async function dragOutsideClock() {
  for (const viewport of [{ width: 390, height: 664 }, { width: 820, height: 1180 }]) {
    const { page, ctx, errors } = await practiceCase(browser, 'math8-17', viewport)
    const face = page.locator('.fq-adjust svg')
    if (process.env.E2E_BROWSER === 'webkit') {
      assert.equal(await face.evaluate(el => getComputedStyle(el).webkitUserSelect), 'none')
      assert.equal(await face.locator('text').first().evaluate(el => getComputedStyle(el).webkitUserSelect), 'none')
    }
    const box = await face.boundingBox()
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    // 先按在兩針疊起來的內圈，避開數字，再拖過數字、文字和按鈕。
    const startY = y - box.height * 42 / 220
    assert.notEqual(await page.evaluate(([x, y]) => document.elementFromPoint(x, y).localName, [x, startY]), 'text')
    await page.mouse.move(x, startY)
    await page.mouse.down()
    for (const target of [face.locator('text').nth(3), page.locator('.fq-adjust b').first(),
      page.locator('.fq-adjust button').last(), page.locator('.fq-work .fq-hint')]) {
      const r = await target.boundingBox()
      await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2, { steps: 6 })
      await checkNoSelection(page)
    }
    await page.mouse.up()
    await checkNoSelection(page)
    assert.ok(await page.getByTestId('finals-submit').isEnabled())
    assert.deepEqual(errors, [])
    await ctx.close()
  }
}

async function dragClocks() {
  for (const [id, answer] of [['math8-15', '12:45'], ['math8-17', '11:50'], ['math8-18', '2:35']]) {
    const { page, ctx, by, errors } = await practiceCase(browser, id, { width: 820, height: 1180 })
    const face = page.locator('.fq-adjust svg')
    const box = await face.boundingBox()
    const point = (angle, radius) => ({
      id: 1,
      x: box.x + box.width * (0.5 + radius * Math.sin(angle * Math.PI / 180) / 220),
      y: box.y + box.height * (0.5 - radius * Math.cos(angle * Math.PI / 180) / 220),
    })
    // WebKit 的合成觸控沒有原生 pointer capture，以滑鼠測試移出鐘面。
    const send = process.env.E2E_BROWSER === 'webkit' ? null : await touchSender(ctx, page)
    async function drag(from, to, radius, outside = false) {
      const start = point(from, radius)
      if (send) await send('touchStart', [start])
      else {
        await page.mouse.move(start.x, start.y)
        await page.mouse.down()
      }
      const steps = Math.ceil(Math.abs(to - from) / 20)
      for (let i = 1; i <= steps; i++) {
        const p = point(from + (to - from) * i / steps, outside ? 124 : radius)
        if (send) await send('touchMove', [p])
        else await page.mouse.move(p.x, p.y)
      }
      if (send) await send('touchEnd', [])
      else await page.mouse.up()
      await checkNoSelection(page)
      assert.equal((await face.boundingBox()).y, box.y)
    }
    async function check(h, m) {
      await face.locator(`path[stroke="#c33f31"][transform="rotate(${m * 6})"]`).waitFor({ state: 'attached' })
      await face.locator(`path[stroke="#25517a"][transform="rotate(${h * 30 + m / 2})"]`).waitFor({ state: 'attached' })
    }
    assert.ok(await by('submit').isDisabled())
    if (id === 'math8-15') {
      if (send) {
        // 第二指在內圈移動，不能搶走第一指正在轉的長針。
        const first = point(0, 80)
        await send('touchStart', [first])
        await send('touchStart', [first, { ...point(0, 44), id: 2 }])
        await send('touchMove', [first, { ...point(90, 44), id: 2 }])
        await send('touchEnd', [])
        await check(12, 0)
      }
      await drag(0, 270, 80)
      await check(12, 45)
    } else if (id === 'math8-17') {
      await drag(0, -60, 80)
      await check(11, 50)
      await drag(-60, 0, 80)
      await check(12, 0)
      await drag(0, -60, 80)
      await drag(355, 325, 44)
      await check(10, 50)
      await drag(325, 355, 44)
      await check(11, 50)
    } else {
      await drag(0, 60, 44)
      await check(2, 0)
      await drag(0, 210, 80, true)
      await check(2, 35)
    }
    await send?.detach()
    await by('submit').click()
    await by('next').waitFor()
    assert.equal(await page.locator('.fq-cheer strong').first().innerText(), '答對了！')
    assert.equal(await page.locator('.fq-answer .fq-line').innerText(), answer)
    assert.ok(await page.evaluate(async id => (await (await import('/src/db/db.ts')).getDb().settings.get('main')).finals.solved.includes(id), id))
    assert.deepEqual(errors, [])
    await ctx.close()
  }
}

// ---------- 野餐旅程（故事開著） ----------
const FOODS = 5
/** 開好孩子、打開故事。done：已經拿到食物的課；partial：{ 課: 答對過幾題 }；seen：看過的故事 */
async function trip(viewport, { done = [], partial = {}, seen, voiceOn = true, ...opts } = {}) {
  const { ctx, page, errors } = await freshApp(browser, viewport, opts)
  page.setDefaultTimeout(9000)
  // 記下唸了什麼：機器語音記原文，預錄音檔記網址（音檔補上前後都量得到）
  await page.evaluate(() => {
    window.__said = []
    // 掛在 prototype：WebKit 會回收 speechSynthesis 物件，直接掛在上面的會不見
    if (window.speechSynthesis) Object.getPrototypeOf(window.speechSynthesis).speak = u => window.__said.push(u.text)
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      if (this.src.includes('/voice/')) window.__said.push(this.src)
      return play.call(this)
    }
  })
  await page.evaluate(async ({ done, partial, seen, voiceOn }) => {
    localStorage.setItem('gq-story-test', '1')
    const { lessons, emptyProgress } = await import('/src/learning/finals/round.ts')
    const counts = { ...Object.fromEntries(done.map(id => [id, 5])), ...partial }
    const solved = lessons.flatMap(u => u.questions.slice(0, counts[u.id] ?? 0).map(q => q.id))
    const settings = { voiceOn, ...(seen ? { storySeen: seen } : {}), ...(solved.length ? { finals: { ...emptyProgress(), solved } } : {}) }
    await (await import('/src/db/db.ts')).db.settings.update('main', settings)
  }, { done, partial, seen, voiceOn })
  await page.waitForTimeout(100)
  const by = name => page.getByTestId('finals-' + name)
  const go = async () => {
    await page.evaluate(() => (location.hash = 'finals'))
    await by('trail').waitFor()
  }
  const story = key => page.waitForSelector(`[data-testid=story][data-page="${key}"]`)
  const noStory = () => page.waitForFunction(() => !document.querySelector('[data-testid=story]'))
  const skip = async () => {
    await page.getByTestId('story-skip').click()
    await noStory()
  }
  const settings = () => page.evaluate(async () => (await import('/src/db/db.ts')).db.settings.get('main'))
  const question = async () => {
    const id = await by('question').getAttribute('data-id')
    return page.evaluate(async id => (await import('/src/learning/finals/round.ts')).lookup(id).q, id)
  }
  /** 填好答案、還沒送出 */
  const fill = async (right = true) => {
    const q = await question()
    const press = name => page.getByRole('button', { name, exact: true }).click()
    if (q.kind === 'pick' || q.kind === 'scale') {
      if (right) await press(optionName(q.answer))
      else await chooseWrongOption(page, q.answer)
    } else if (q.kind === 'order') for (const part of right ? q.parts : [...q.parts].reverse()) await press(part)
    else if (q.kind === 'number') for (const n of right ? q.answer : '0') await press(n)
    else {
      const [h, m] = right ? q.answer.split(':').map(Number) : [0, 0]
      if (!right) {
        await press('進 5 分')
        if (q.answer === '12:05') await press('進 5 分')
      }
      for (let i = 0; i < h % 12; i++) await press('進 1 時')
      for (let i = 0; i < m / 5; i++) await press('進 5 分')
      if (right && h % 12 === 0 && m === 0) for (const name of ['進 5 分', '退 5 分']) await press(name)
    }
    return q
  }
  const answer = async right => {
    const q = await fill(right)
    await by('submit').click()
    return q
  }
  const basket = async () => (await by('basket').innerText()).replace(/\s/g, '')
  return { ctx, page, errors, by, go, story, noStory, skip, settings, question, answer, fill, basket }
}
const at = t => t.by('walker').getAttribute('data-at')
const noWalk = t => t.page.waitForFunction(() => !document.querySelector('[data-testid=finals-walker]').dataset.walking)

/** 開頭 → 進站 → 五題 → 拿到食物 → 收尾 → 走到下一站 */
async function journey() {
  const t = await trip({ width: 390, height: 664 })
  const { page, by } = t
  const tap = async () => {
    await page.waitForTimeout(520)
    await page.mouse.click(195, 200)
  }
  await t.go()
  await t.story('finals.intro.1')
  await tap()
  await t.story('finals.intro.2')
  await tap()
  await t.noStory()
  // 手機第一眼：現在這一站、下一站、寵物都在畫面裡；三種直向尺寸和 iPad 都不橫向溢出
  for (const [width, height] of [[360, 640], [390, 664], [820, 1180], [1024, 768], [1180, 820]]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(150)
    for (const subject of ['math', 'zh']) {
      await by(subject).click()
      const m = await page.evaluate(() => {
        const r = s => document.querySelector(s).getBoundingClientRect()
        const stops = [r('[data-state=here]'), r('[data-state=next]'), r('[data-testid=finals-walker]')]
        const signs = [...document.querySelectorAll('.fq-sign')].every(e => e.getBoundingClientRect().right <= e.parentElement.getBoundingClientRect().right + 1)
        return { wide: document.documentElement.scrollWidth - innerWidth, seen: stops.every(b => b.top >= 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth), signs, missions: ['bonus', 'mix', 'review', 'exam'].map(n => r(`[data-testid=finals-${n}]`)).map(b => [Math.round(b.bottom), b.height]), end: r('[data-testid=finals-picnic]').bottom, view: innerHeight, locked: document.querySelectorAll('.fq-stop:disabled, .fq-stop[aria-disabled=true]').length }
      })
      assert.ok(m.wide <= 1 && m.seen && m.signs, `${width} ${subject} ${JSON.stringify(m)}`)
      assert.equal(m.locked, 0, '每一站都能點')
      // 四個任務按鈕不用捲就按得到；iPad 橫向連終點都在同一頁
      assert.ok(m.missions.every(([bottom, h]) => bottom <= m.view && h >= 48), `${width} ${subject} ${JSON.stringify(m)}`)
      if (width > height) assert.ok(m.end <= m.view, `${width} ${subject} ${JSON.stringify(m)}`)
    }
  }
  await page.setViewportSize({ width: 390, height: 664 })
  assert.equal(await at(t), 'zh7')
  assert.equal(await page.locator('.fq-stop').count(), 7)
  // 終點還沒開：點了只有提示，不會卡住
  await by('picnic').click()
  await page.getByText('再拿 11 份食物，就能開野餐會！').waitFor()
  // 連點同一站，只演一次、只開一回合
  await by('zh7').dblclick()
  await t.story('finals.zh7.enter')
  assert.equal(await page.getByTestId('story').count(), 1)
  await tap()
  await t.noStory()
  await by('question').waitFor()
  await by('basket').evaluate(el => el.scrollIntoView())
  for (let i = 1; i <= FOODS; i++) {
    await t.answer()
    await by('next').waitFor()
    const won = i === FOODS
    const fly = await page.evaluate(() => {
      const el = document.querySelector('[data-testid=finals-fly]')
      return { won: el?.dataset.won === 'true', flies: !!el, confetti: document.querySelectorAll('.adv-confetti').length, told: document.querySelectorAll('[data-testid=finals-won]').length }
    })
    assert.deepEqual(fly, { flies: true, won, confetti: Number(won), told: Number(won) }, '只有拿到食物才放彩帶')
    await page.waitForFunction(n => document.querySelector('[data-testid=finals-basket]').innerText.replace(/\s/g, '') === n + '/11', won ? 1 : 0)
    if (won) await page.evaluate(() => (window.__said = []))
    // 動畫還在飛，下一題也沒有被蓋住
    const free = await page.evaluate(() => {
      const next = document.querySelector('[data-testid=finals-next]')
      const b = next.getBoundingClientRect()
      return { flying: !!document.querySelector('[data-testid=finals-fly]'), hit: document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2) === next && !next.disabled }
    })
    assert.ok(free.hit, '下一題被蓋住')
    if (won) assert.ok(free.flying)
    await checkVerdict(page, true)
    await by('next').click()
    if (!won) assert.equal(await page.evaluate(() => document.querySelectorAll('.fq-track .right').length), i)
  }
  await by('closing').getByText('蘋果全都撿好了！果園送我們一顆又大又紅的蘋果。').waitFor()
  await page.waitForFunction(() => window.__said.some(x => x.startsWith('蘋果全都撿好了') || x.includes('/voice/')))
  assert.equal(await page.getByRole('button', { name: '回去選關', exact: true }).count(), 0)
  await by('onward').click()
  await by('walker').waitFor()
  assert.equal(await by('walker').getAttribute('data-walking'), 'true')
  const x1 = (await by('walker').boundingBox()).x
  await page.waitForTimeout(700)
  assert.ok((await by('walker').boundingBox()).x > x1 + 5, '寵物真的往前走')
  await noWalk(t)
  assert.equal(await at(t), 'zh8')
  // 看過的站不再演；拿到食物的站再練，不再有收尾
  await enterAndRead(by('zh7'))
  await by('question').waitFor()
  assert.equal(await page.getByTestId('story').count(), 0)
  await t.answer(false)
  await by('next').waitFor()
  assert.equal(await by('fly').count(), 0, '答錯不飛食物')
  await page.getByRole('button', { name: '回選關', exact: true }).click()
  await by('walker').waitFor()
  assert.equal(await by('walker').getAttribute('data-walking'), null, '沒有拿到新的食物就不走')
  // 綜合、錯題：不演進站故事，答對一樣會飛
  for (const mode of ['mix', 'review']) {
    await by(mode).click()
    await by('question').waitFor()
    assert.equal(await page.getByTestId('story').count(), 0)
    await t.answer()
    await by('fly').waitFor()
    await page.getByRole('button', { name: '回選關', exact: true }).click()
    await by('trail').waitFor()
    assert.equal(await by('fly').count(), 0, '離開就收掉')
  }
  const { storySeen } = await t.settings()
  assert.deepEqual(storySeen, ['finals-intro', 'finals-zh7'])
  // 走路的時候照樣能點站
  await by('zh8').click()
  await t.story('finals.zh8.enter')
  await t.skip()
  for (let i = 0; i < FOODS; i++) {
    await t.answer()
    await by('next').click()
  }
  await by('onward').click()
  await by('walker').waitFor()
  assert.equal(await page.evaluate(() => {
    const walking = document.querySelector('[data-testid=finals-walker]').dataset.walking
    document.querySelector('[data-testid=finals-zh9]').click()
    return walking
  }), 'true')
  await t.story('finals.zh9.enter')
  // 演到一半離開期末闖關：故事關掉後停在新的畫面，沒有卡住
  await page.evaluate(() => (location.hash = 'map'))
  await page.getByTestId('map').waitFor()
  if (await page.getByTestId('story').count()) await t.skip()
  await page.getByTestId('map').waitFor()
  assert.deepEqual(t.errors, [])
  await t.ctx.close()
}

/** 挑戰 100 分：作答中，答對和答錯的畫面、動畫、聲音要完全一樣 */
async function examClues() {
  // 每一課都只差一題就拿到食物：最容易在作答中露出獎勵的狀態
  const ids = ['zh7', 'zh8', 'zh9', 'zh10', 'zh11', 'zh12']
  const t = await trip({ width: 1024, height: 768 }, { partial: Object.fromEntries(ids.map(id => [id, 4])), seen: ['finals-intro'] })
  const { page, by } = t
  await t.go()
  // 先讓一般答對的食物飛到一半，再進考卷，不能把動畫帶進去
  await by('mix').click()
  await t.answer()
  await by('fly').waitFor()
  await page.getByRole('button', { name: '回選關', exact: true }).click()
  await page.waitForTimeout(300)
  const menu = await by('trail').innerText()
  await by('exam').click()
  await by('question').waitFor()
  assert.equal(await page.getByTestId('story').count(), 0)
  const before = await t.basket()
  const record = () => page.evaluate(() => {
    const log = { clues: [], anims: new Set(), poses: new Set(), baskets: new Set(), tracks: new Set(), sfx: structuredClone(window.__gqAudio().played) }
    window.__clue = log
    const look = () => {
      for (const e of document.querySelectorAll('.fq-fly, .fq-feedback, .fq-won, .fq-closing, .adv-confetti, .fq-track .right, .fq-track .retry, .is-won, .toast, [data-testid=finals-next]')) log.clues.push(e.className)
      for (const e of document.querySelectorAll('.fq .companion')) log.poses.add(e.dataset.pose)
      const basket = document.querySelector('[data-testid=finals-basket]')
      log.baskets.add(basket.innerText.replace(/\s/g, ''))
      for (const a of basket.getAnimations({ subtree: true })) log.anims.add('basket ' + a.playState)
      log.tracks.add([...document.querySelectorAll('.fq-track i')].filter(i => i.className).map(i => i.className).join())
    }
    log.watch = new MutationObserver(look)
    log.watch.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true })
    log.timer = setInterval(look, 16)
    look()
  })
  const report = () => page.evaluate(() => {
    const log = window.__clue
    clearInterval(log.timer)
    log.watch.disconnect()
    const now = window.__gqAudio().played
    const sfx = Object.fromEntries(Object.entries(now).map(([k, v]) => [k, v.file + v.synth - (log.sfx[k] ? log.sfx[k].file + log.sfx[k].synth : 0)]).filter(([, n]) => n))
    return { clues: log.clues, anims: [...log.anims], poses: [...log.poses], baskets: [...log.baskets], tracks: [...log.tracks], sfx }
  })
  const results = []
  for (let i = 0; i < 19; i++) {
    const right = i % 2 === 0
    // 前六次送出後已觀察 1 秒，後面的換題也等同位置的連點保護結束。
    if (i > 6) await page.waitForTimeout(550)
    await t.fill(right)
    const full = i < 6
    if (full) await record()
    const id = await by('question').getAttribute('data-id')
    await by('submit').click()
    await page.waitForFunction(id => document.querySelector('[data-testid=finals-question]')?.dataset.id !== id, id)
    if (!full) {
      assert.equal(await page.locator('.fq-fly, .fq-feedback, .adv-confetti, .fq-track .right, .fq-track .retry').count(), 0)
      assert.equal(await t.basket(), before)
      continue
    }
    await page.waitForTimeout(1000) // 比食物飛完還久
    const r = await report()
    assert.deepEqual(r.clues, [], `第 ${i + 1} 題有對錯線索`)
    assert.deepEqual(r.anims, [])
    assert.deepEqual(r.poses, ['think'])
    assert.deepEqual(r.baskets, [before], '籃子的數字不能變')
    assert.ok(r.tracks.every(x => /^(sent(,sent)*)?$/.test(x)), r.tracks.join(' | '))
    results.push(JSON.stringify(r.sfx))
  }
  assert.equal(new Set(results).size, 1, '答對和答錯的聲音要一樣 ' + results.join())
  assert.equal(results[0], '{"tap":1}', '真的有量到聲音，而且只有按鈕聲')
  // 作答中離開：選關也看不出對錯，寵物不走
  const { finals } = await t.settings()
  await page.getByRole('button', { name: '回選關', exact: true }).click()
  await by('trail').waitFor()
  assert.equal(await t.basket(), before)
  assert.equal(await by('trail').innerText(), menu, '食物進度不能先變')
  assert.equal(await by('walker').getAttribute('data-walking'), null)
  assert.equal(finals.missed.length, 0)
  await by('exam').click()
  await t.answer()
  await by('result').waitFor()
  assert.equal(await by('closing').count(), 0, '考卷不放故事收尾')
  assert.equal(await by('fly').count(), 0)
  assert.deepEqual(t.errors, [])
  await t.ctx.close()
}

/** 舊存檔：練到一半、整科完成、11 站都完成 */
async function oldSaves() {
  const all = ['zh7', 'zh8', 'zh9', 'zh10', 'zh11', 'zh12', 'math6', 'math7', 'math8', 'math9', 'math10']
  {
    const t = await trip({ width: 360, height: 640 }, { done: ['zh7', 'zh9', 'math6', 'math7', 'math8', 'math9', 'math10'] })
    await t.go()
    await t.story('finals.intro.1')
    await t.skip()
    assert.equal(await at(t), 'zh8')
    assert.equal(await t.basket(), '7/11')
    await t.by('math').click()
    assert.equal(await at(t), 'picnic')
    await t.page.getByText('數學走完了，換走國語！').waitFor()
    // 已經拿到食物的站不補演
    await t.by('math6').click()
    await t.by('question').waitFor()
    assert.equal(await t.page.getByTestId('story').count(), 0)
    assert.deepEqual(t.errors, [])
    await t.ctx.close()
  }
  {
    // 都完成、沒看過開頭：跳過開頭（記成看過），直接演大結局
    const t = await trip({ width: 390, height: 664 }, { done: all })
    await t.go()
    await t.story('finals.finale.1')
    await t.skip()
    assert.deepEqual([...(await t.settings()).storySeen].sort(), ['finals-finale', 'finals-intro'])
    await t.page.evaluate(() => (location.hash = 'map'))
    await t.page.getByTestId('map').waitFor()
    await t.go()
    await t.page.waitForTimeout(500)
    assert.equal(await t.page.getByTestId('story').count(), 0, '大結局不自動重播')
    await t.page.evaluate(async () => {
      const { db } = await import('/src/db/db.ts')
      await db.settings.update('main', { 'finals.lights': ['2026-12-25'] })
    })
    await t.by('picnic').click()
    await t.story('finals.finale.1')
    const night = t.page.getByTestId('picnic-night')
    await night.waitFor()
    assert.match(await night.ariaSnapshot(), /亮了 1 個小燈/)
    await t.skip()
    assert.equal(await t.by('trail').count(), 1)
    assert.deepEqual(t.errors, [])
    await t.ctx.close()
  }
  {
    // 差最後一題：拿到第 11 份、走到野餐會，再演大結局
    const t = await trip({ width: 390, height: 664 }, { done: all.slice(1), partial: { zh7: 4 }, seen: ['finals-intro', 'finals-zh7'] })
    await t.go()
    await enterAndRead(t.by('zh7'))
    let won = false
    for (let i = 0; i < FOODS; i++) {
      await t.answer()
      await t.by('next').waitFor()
      won ||= (await t.by('won').count()) > 0
      await t.by('next').click()
    }
    assert.ok(won)
    await t.by('onward').click()
    await t.by('walker').waitFor()
    assert.equal(await t.by('walker').getAttribute('data-walking'), 'true')
    assert.equal(await t.page.getByTestId('story').count(), 0, '先走到，再演')
    await t.story('finals.finale.1')
    await t.skip()
    assert.equal(await at(t), 'picnic')
    assert.deepEqual(t.errors, [])
    await t.ctx.close()
  }
}

/** 路繞到最左邊那一段時，寵物也要整隻在畫面裡 */
async function leftTurn() {
  for (const [width, height, id, before, goal] of [[390, 664, 'zh10', ['zh7', 'zh8', 'zh9'], 'zh11'], [820, 1180, 'zh12', ['zh7', 'zh8', 'zh9', 'zh10', 'zh11'], 'picnic']]) {
    const t = await trip({ width, height }, { done: before, partial: { [id]: 4 }, seen: ['finals-intro', 'finals-' + id] })
    await t.go()
    await enterAndRead(t.by(id))
    for (let i = 0; i < FOODS; i++) {
      await t.answer()
      await t.by('next').click()
    }
    await t.page.evaluate(() => {
      window.__gap = []
      const look = () => {
        const pet = document.querySelector('[data-testid=finals-walker]')
        if (pet?.dataset.walking) {
          const a = pet.getBoundingClientRect()
          const b = pet.parentElement.getBoundingClientRect()
          window.__gap.push(Math.min(a.left - b.left, b.right - a.right))
        }
        requestAnimationFrame(look)
      }
      look()
    })
    await t.by('onward').click()
    await t.by('walker').waitFor()
    await noWalk(t)
    const gap = await t.page.evaluate(() => window.__gap)
    assert.ok(gap.length > 5 && Math.min(...gap) >= 0, `${width} 走路時跑出畫面 ${Math.min(...gap)}`)
    assert.equal(await at(t), goal)
    assert.deepEqual(t.errors, [])
    await t.ctx.close()
  }
}

/** 減少動態、關掉語音：不飛、不走，流程照樣走完 */
async function calmAndQuiet() {
  const t = await trip({ width: 390, height: 664 }, { partial: { zh7: 4 }, seen: ['finals-intro'], voiceOn: false, ctxOpts: { reducedMotion: 'reduce' } })
  await t.go()
  await enterAndRead(t.by('zh7'))
  await t.story('finals.zh7.enter')
  await t.skip()
  for (let i = 0; i < FOODS; i++) {
    await t.answer()
    await t.by('next').waitFor()
    assert.equal(await t.by('fly').count(), 0)
    await t.by('next').click()
  }
  await t.by('closing').waitFor()
  await t.page.waitForTimeout(300)
  assert.deepEqual(await t.page.evaluate(() => window.__said), [], '語音關掉就不唸')
  assert.equal(await t.basket(), '1/11')
  await t.by('onward').click()
  await t.by('walker').waitFor()
  assert.equal(await t.by('walker').getAttribute('data-walking'), null)
  assert.equal(await at(t), 'zh8')
  assert.deepEqual(t.errors, [])
  await t.ctx.close()
}

// 等原位置的連點保護結束再選答案。menuTaps 另外驗證半秒內的連點。
async function enterAndRead(button) {
  await button.click()
  await button.page().waitForTimeout(550)
}

async function dailyPicnic() {
  const t = await trip({ width: 390, height: 664 }, { seen: ['finals-intro'], done: ['zh7','zh8','zh9','zh10'] })
  const { page, by, settings } = t
  const start = page.getByTestId('picnic-go')
  await t.go()
  await page.waitForTimeout(300)
  assert.ok(await page.locator('.fq-subjects').evaluate(el => el.getBoundingClientRect().bottom <= innerHeight))
  assert.ok(await start.evaluate(el => el.getBoundingClientRect().top >= 0))
  assert.match(await page.getByTestId('picnic-card').ariaSnapshot(), /0 個小燈/)
  await enterAndRead(start)
  await by('question').waitFor()
  const day = '2026-12-26'
  const parts = (await settings()).finals.picnics[day]
  for (const [i, id] of parts.flatMap(r => r.ids).entries()) {
    if (i === 2) {
      await page.reload()
      await start.waitFor()
      assert.match(await start.innerText(), /接著做 2\/10/)
      await enterAndRead(start)
    }
    if (i === 5) {
      await page.getByTestId('picnic-break').getByText('接著做數學 5 題').click()
      await page.evaluate(async () => (await import('/src/domain/clock.ts')).shiftClock(86400000))
    }
    assert.equal((await t.answer(i !== 0)).id, id)
    if (i === 4) assert.equal(await by('next').innerText(), '下一步')
    await by('next').click()
  }
  const done = page.getByTestId('picnic-done')
  await done.waitFor()
  assert.match(await done.ariaSnapshot(), /小燈亮了！共 1 個/)
  const message = done.locator(':scope > b')
  assert.equal(await message.innerText(), '今天答對 9 題。\n你把 10 題都做完了，好棒！')
  assert.equal(await message.evaluate(el => {
    const range = document.createRange()
    range.selectNodeContents(el)
    return new Set([...range.getClientRects()].filter(r => r.width).map(r => Math.round(r.top))).size
  }), 2, '兩句各佔一行')
  assert.equal(await done.locator('.fq-corrections article').count(), 1)
  assert.deepEqual((await settings()).finals.lights, [day])
  await done.getByText('再練別的').click()
  assert.equal(await start.innerText(), '出發')
  assert.deepEqual(t.errors, [])
  await t.ctx.close()
}

async function homePicnic() {
  const t = await trip({ width: 360, height: 640 }, { seen: ['finals-intro'] })
  const { page, by, settings } = t
  const entry = page.getByTestId('home-picnic')
  const map = page.getByTestId('candy-map')
  const back = () => page.getByRole('button', { name: '回首頁', exact: true }).click()
  assert.equal(await entry.count(), 0)
  // 舊版只有未交卷的考卷草稿，還沒有 hasAnswered 或練習紀錄。
  for (const subject of ['zh', 'math']) {
    await page.evaluate(async subject => {
      const { db } = await import('/src/db/db.ts')
      const { emptyProgress, plan, lookup } = await import('/src/learning/finals/round.ts')
      const finals = emptyProgress()
      const draft = plan(subject, 'exam', finals, '2026-12-26')
      draft.answers = draft.ids.slice(0, 10).map(id => lookup(id).q.answer)
      finals.drafts[subject] = draft
      await db.settings.update('main', { finals })
    }, subject)
    await entry.waitFor()
    assert.match(await entry.innerText(), /還沒開始/)
    await page.evaluate(async subject => {
      const { db } = await import('/src/db/db.ts')
      await db.settings.update('main', { ['finals.drafts.' + subject + '.answers']: [] })
    }, subject)
    await entry.waitFor({ state: 'detached' })
  }
  await page.evaluate(async () => {
    const { db } = await import('/src/db/db.ts')
    const { emptyProgress } = await import('/src/learning/finals/round.ts')
    await db.settings.update('main', { finals: { ...emptyProgress(), missed: ['zh7-1'] } })
  })
  await entry.waitFor()
  assert.match(await entry.innerText(), /還沒開始/)
  assert.equal(await map.locator('button').count(), 0)
  await entry.click()
  await t.answer()
  await by('next').waitFor()
  await back()
  assert.match(await entry.innerText(), /1\/10/)
  const day = '2026-12-26'
  const parts = (await settings()).finals.picnics[day]
  await entry.click()
  assert.equal(await by('question').getAttribute('data-id'), parts[0].ids[1])
  await back()
  await page.evaluate(async ({ parts, day }) => {
    const { lookup } = await import('/src/learning/finals/round.ts')
    const { saveFinals } = await import('/src/db/finals.ts')
    for (const r of parts) {
      for (const id of r.ids.slice(r.answers.length, r.subject === 'math' ? 4 : 5)) {
        r.answers.push(lookup(id).q.answer)
        await saveFinals(r, undefined, day, day)
      }
    }
  }, { parts, day })
  await entry.getByText('9/10').waitFor()
  await entry.click()
  assert.equal((await t.answer()).id, parts[1].ids[4])
  await by('next').click()
  await page.getByTestId('picnic-done').getByText('回家').click()
  assert.match(await entry.innerText(), /今天完成了/)
  await entry.click()
  await by('trail').waitFor()
  await back()
  await map.click()
  await by('go').click()
  await page.getByRole('button', { name: '回地圖', exact: true }).click()
  await page.getByTestId('map').waitFor()
  await page.evaluate(async () => {
    const { db } = await import('/src/db/db.ts')
    await db.settings.update('main', { dailyLimitMin: 15 })
    await db.playTime.put({ date: '2027-01-12', seconds: 896, bonusSeconds: 0 })
  })
  await page.clock.setFixedTime(new Date('2027-01-12T12:00:00'))
  await page.reload()
  await entry.click()
  await by('question').waitFor()
  assert.match(await by('question').getAttribute('data-id'), /^math/)
  await page.getByTestId('lock-screen').waitFor()
  assert.equal(await by('question').count() + await entry.count(), 0)
  assert.deepEqual(t.errors, [])
  await t.ctx.close()
}

async function center(button) {
  const r = await button.boundingBox()
  return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]
}

// 第二下仍在原座標，即使畫面已經換了也不重新尋找目標。
async function tapTwice(page, button, checkTransition = false) {
  const xy = await center(button)
  if (checkTransition) await page.evaluate(() => {
    window.__hits = 0
    window.addEventListener('click', window.__countHit = () => window.__hits++)
  })
  await page.touchscreen.tap(...xy)
  await page.waitForTimeout(100)
  await page.touchscreen.tap(...xy)
  if (checkTransition) assert.equal(await page.evaluate(() => {
    window.removeEventListener('click', window.__countHit)
    return window.__hits
  }), 1, '連點不能穿過換頁')
}

async function menuTaps() {
  const t = await trip({ width: 390, height: 664 }, {
    seen: ['finals-intro', 'finals-zh7'], ctxOpts: { hasTouch: true, reducedMotion: 'reduce' },
  })
  const { page, by } = t
  await t.go()
  for (const label of ['出發', '接著做', '課卡']) {
    const button = label === '課卡' ? by('zh7') : page.getByTestId('picnic-go')
    if (label !== '課卡') await button.filter({ hasText: label }).waitFor()
    await button.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await tapTwice(page, button, true)
    await by('question').waitFor()
    assert.ok(await by('submit').isDisabled(), label + '連點後題目要空白')
    if (label === '出發') {
      await page.waitForTimeout(550)
      await t.answer()
      await by('next').waitFor()
    }
    await page.locator('button.back').click()
  }
  assert.deepEqual(t.errors, [])
  await t.ctx.close()
}

async function touchSafety() {
  await menuTaps()
  const opts = { seen: ['finals-intro'], ctxOpts: { hasTouch: true, reducedMotion: 'reduce' } }
  for (const [width, height] of [[360, 640], [390, 664], [621, 900]]) {
    const t = await trip({ width, height }, opts)
    const { page, by } = t
    await page.evaluate(async () => {
      const { db } = await import('/src/db/db.ts')
      const { emptyProgress } = await import('/src/learning/finals/round.ts')
      await db.settings.update('main', { finals: { ...emptyProgress(), missed: ['zh7-12'] } })
    })
    await t.go()
    await by('review').click()
    const cards = page.locator('.fq-order > div button')
    await cards.first().waitFor()
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).overscrollBehaviorY), 'none')
    assert.ok(await page.evaluate(() => {
      const protectedText = el => {
        const s = getComputedStyle(el)
        return (s.webkitUserSelect || s.userSelect) === 'none' &&
          (!CSS.supports('-webkit-touch-callout', 'none') || s.webkitTouchCallout === 'none')
      }
      const sample = document.createElement('p')
      const input = document.createElement('input')
      document.body.append(sample, input)
      const ok = [sample, input].every(el => getComputedStyle(el).userSelect !== 'none')
      sample.remove()
      input.remove()
      return ok && protectedText(document.querySelector('.fq-ask')) && [...document.querySelectorAll('button')].every(protectedText)
    }))
    // 額外在 Chromium 用觸控事件下拉。WebKit 的合成指標不會觸發瀏覽器原生手勢。
    const touch = process.env.E2E_BROWSER === 'webkit' ? null : await touchSender(t.ctx, page)
    if (touch) {
      await page.evaluate(() => { window.__pullStart = true })
      const point = { id: 1, x: width / 2, y: 150 }
      await touch('touchStart', [point])
      for (let dy = 30; dy <= 390; dy += 30) await touch('touchMove', [{ ...point, y: point.y + dy }])
      await touch('touchEnd', [])
      await page.waitForTimeout(250)
      assert.equal(await page.evaluate(() => window.__pullStart), true)
    }
    const before = await center(cards.nth(1))
    await tapTwice(page, cards.first())
    assert.equal(await page.locator('.fq-order-chip').count(), 1)
    assert.deepEqual(await center(cards.nth(1)), before)
    const submit = await by('submit').boundingBox()
    assert.ok(submit.y + submit.height <= height)
    assert.ok(await cards.evaluateAll((all, y) => all.every(el => {
      const r = el.getBoundingClientRect()
      return r.bottom <= y && r.height >= 44 && r.left >= 0 && r.right <= innerWidth
    }), submit.y))
    if (touch) {
      await touch('touchStart', [{ id: 1, x: before[0], y: before[1] }])
      await page.waitForTimeout(700)
      await touch('touchEnd', [])
      await touch.detach()
    } else {
      await page.mouse.move(...before)
      await page.mouse.down()
      await page.waitForTimeout(700)
      await page.mouse.up()
    }
    assert.equal(await page.evaluate(() => getSelection().toString()), '')
    assert.equal(await page.locator('.fq-order-chip').count(), 2)
    await cards.last().click()
    assert.ok(await by('submit').isEnabled())
    assert.deepEqual(await by('submit').boundingBox(), submit, '排完最後一張後，確定留在原位')
    await t.ctx.close()
  }

  for (const [width, height] of [[390, 664], [768, 1024], [820, 1180], [1180, 820]]) {
    await checkTransitions({ width, height }, opts)
  }
}

async function checkTransitions(viewport, opts) {
  const t = await trip(viewport, opts)
  const tablet = viewport.width >= 621
  const { page, by } = t
  const layout = () => page.locator('.fq-quiz').evaluate(async el => {
    // 換頁後等捲動復位與版面更新，再記錄作答前的位置。
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const box = node => {
      const r = node.getBoundingClientRect()
      return [r.x, r.y + scrollY, r.width, r.height].map(Math.round)
    }
    return [...el.querySelectorAll('.fq-blank, .fq-work output, .fq-send')].map(box)
  })
  const checkGap = async () => {
    const gap = await page.locator('.fq-quiz').evaluate(el =>
      el.querySelector('.fq-send').getBoundingClientRect().top - el.querySelector('.fq-work').getBoundingClientRect().bottom)
    if (tablet) assert.ok(gap >= 0 && gap <= 44, '平板上確定要跟著答案，實際距離 ' + gap)
  }
  await page.evaluate(async () => {
    const { db } = await import('/src/db/db.ts')
    const { emptyProgress, plan, lookup } = await import('/src/learning/finals/round.ts')
    const p = emptyProgress()
    const day = '2026-12-26'
    const draft = p.drafts.zh = plan('zh', 'exam', p, day)
    draft.ids = [...new Set(['zh7-1', 'zh10-12', ...draft.ids])].slice(0, 20)
    const part = (subject, ids, n) => ({ subject, mode: 'mix', ids, answers: ids.slice(0, n).map(id => lookup(id).q.answer) })
    p.picnics = { [day]: [part('zh', ['zh7-1', 'zh7-2', 'zh7-3', 'zh7-4', 'zh7-5'], 3),
      part('math', ['math6-1', 'math8-2', 'math7-3', 'math8-13', 'math6-5'], 0)] }
    await db.settings.update('main', { finals: p })
  })
  await t.go()
  await by('exam').click()
  await by('submit').waitFor()
  const before = await layout()
  await t.fill()
  assert.deepEqual(await layout(), before)
  await checkGap()
  const position = await center(by('submit'))
  if (tablet) assert.ok(await page.locator('.fq-buddy').evaluate(el => {
    const r = el.getBoundingClientRect()
    return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
  }), '底部按鈕不可蓋住寵物')
  await tapTwice(page, by('submit'), true)
  assert.equal(await by('question').getAttribute('data-id'), 'zh10-12')
  if (!tablet) assert.deepEqual(await center(by('submit')), position)
  const empty = await layout()
  const cards = page.locator('.fq-order > div button')
  const second = await center(cards.nth(1))
  await tapTwice(page, cards.first())
  assert.equal(await page.locator('.fq-order-chip').count(), 1)
  assert.deepEqual(await center(cards.nth(1)), second)
  assert.deepEqual(await layout(), empty)
  assert.equal((await t.settings()).finals.drafts.zh.answers.length, 1)
  await page.locator('button.back').click()
  await enterAndRead(page.getByTestId('picnic-go'))
  for (let i = 3; i < 10; i++) {
    if (i === 5) await tapTwice(page, page.getByTestId('picnic-break').locator('button.primary'), true)
    await by('question').waitFor()
    assert.ok(await by('submit').isDisabled())
    const unfilled = await layout()
    await t.fill(i !== 3)
    assert.deepEqual(await layout(), unfilled, '選好答案後格子和確定不可移動')
    await checkGap()
    if (!tablet) assert.deepEqual(await center(by('submit')), position)
    const submitPos = await center(by('submit'))
    if (i === 3) await tapTwice(page, by('submit'), true)
    else if (i === 4) {
      await page.touchscreen.tap(...submitPos)
      await by('next').waitFor()
      const point = tablet ? await center(by('next')) : submitPos
      for (let n = 0; n < 3; n++) {
        await page.waitForTimeout(300)
        await page.touchscreen.tap(...point)
      }
      await page.waitForTimeout(250)
      assert.equal(await by('question').getAttribute('data-id'), 'zh7-5')
      assert.equal(await by('next').getAttribute('aria-disabled'), 'true', '最後一下後還不到半秒')
    } else await by('submit').click()
    const next = by('next')
    await next.waitFor()
    if (!tablet) assert.deepEqual(await center(next), position)
    if (i === 3) {
      assert.equal(await next.getAttribute('aria-disabled'), 'true')
      if (tablet) {
        const moved = await center(next)
        assert.notDeepEqual(moved, submitPos)
        await page.touchscreen.tap(...moved)
      }
      await next.evaluate(el => el.click())
      assert.equal(await by('question').getAttribute('data-id'), 'zh7-4')
    }
    await page.waitForSelector('[data-testid=finals-next][aria-disabled=false]')
    await tapTwice(page, next, true)
  }
  await tapTwice(page, page.getByTestId('picnic-done').getByText('回家'), true)
  await page.getByTestId('candy-map').waitFor()
  for (const day of [11, 12, 13]) {
    await page.clock.setFixedTime(new Date('2027-01-' + day + 'T12:00:00'))
    await page.evaluate(() => window.dispatchEvent(new Event('gq-time')))
    await t.go()
    assert.equal(await by(day === 12 ? 'math' : 'zh').getAttribute('aria-pressed'), 'true')
    await page.locator('button.back').click()
    await page.getByTestId('map').waitFor()
  }
  assert.deepEqual(t.errors, [])
  await t.ctx.close()
}

// 依實際卡片底部判斷應否顯示。另在同一幀切換顯隱，比對主按鈕位置。
async function readingLinks(page, expected) {
  const state = await page.locator('.fq-reading').evaluate(async card => {
    await document.fonts.ready
    const frames = []
    for (let i = 0; i < 6; i++) {
      await new Promise(resolve => requestAnimationFrame(resolve))
      const links = [...card.querySelectorAll('.fr-link')]
      frames.push({
        overflow: card.getBoundingClientRect().bottom + scrollY > innerHeight,
        labels: links.filter(el => el.getClientRects().length && getComputedStyle(el).visibility === 'visible').map(el => el.textContent),
      })
    }
    const measure = () => {
      const button = card.querySelector('.fq-send').getBoundingClientRect()
      return [button.x, button.y, button.width, button.height, card.getBoundingClientRect().height]
    }
    const before = measure()
    card.toggleAttribute('data-fits')
    const after = measure()
    card.toggleAttribute('data-fits')
    return { frames, before, after }
  })
  const last = state.frames.at(-1)
  assert.deepEqual(state.before, state.after, '導覽顯隱不能改變主按鈕位置或卡片高度')
  // 轉向或字體重排時可以切換一次，不能反覆顯隱。最後三幀的高度判斷和按鈕要一致。
  const changes = state.frames.filter((frame, i, frames) => i && frame.labels.length !== frames[i - 1].labels.length)
  assert.ok(changes.length <= 1, JSON.stringify(state.frames))
  assert.deepEqual(state.frames.at(-3), last)
  assert.deepEqual(state.frames.at(-2), last)
  if (expected !== undefined) assert.equal(last.overflow, expected, JSON.stringify(last))
  const target = await page.locator('.fq-feedback').count() ? '看解法' : '看題目'
  assert.deepEqual(last.labels, last.overflow ? [target, '再看短文'] : [])
  return last.overflow
}

async function checkZhuyinWidth(page) {
  const sizes = await page.locator('.fq-reading .fr-char i').evaluateAll(notes => {
    const measured = notes.map(el => ({
      sound: el.dataset.sound, em: parseFloat(getComputedStyle(el).fontSize),
      width: el.getBoundingClientRect().width, height: el.getBoundingClientRect().height,
      letters: el.dataset.letters.length,
    }))
    // 桌面瀏覽器會從直排字母推算寬度，iOS Safari 卻可能算成 0。
    // 暫時移除字母，確認每個旁注本身就有預留一個字寬。
    const style = document.createElement('style')
    style.textContent = '.fq-reading .fr-char i::before { content: none !important }'
    document.head.append(style)
    try {
      return measured.map((size, i) => ({ ...size, emptyWidth: notes[i].getBoundingClientRect().width }))
    } finally {
      style.remove()
    }
  })
  assert.ok(sizes.length > 0, '短文應有旁注')
  for (const s of sizes) {
    assert.ok(s.width > 0 && Math.abs(s.width - s.em) < 0.5, JSON.stringify(s))
    assert.equal(s.emptyWidth, s.width, '旁注不能靠字母撐寬 ' + JSON.stringify(s))
    assert.ok(s.height >= s.letters * s.em - 1, JSON.stringify(s))
  }
}

async function readingRotation() {
  const t = await trip({ width: 820, height: 1180 }, { seen: ['finals-intro'] })
  const { page, by } = t
  await t.go()
  const questions = await page.evaluate(async () =>
    (await import('/src/learning/finals/round.ts')).lessons.flatMap(l => l.questions).filter(q => q.passageId))
  assert.equal(questions.length, 24)
  for (const q of questions) {
    await page.evaluate(async id => {
      const { db } = await import('/src/db/db.ts')
      const { emptyProgress } = await import('/src/learning/finals/round.ts')
      await db.settings.update('main', { finals: { ...emptyProgress(), missed: [id] } })
    }, q.id)
    await by('review').click()
    await page.locator('.fq-reading').waitFor()
    assert.equal(await by('question').getAttribute('data-id'), q.id)
    for (const feedback of [false, true]) {
      if (feedback) {
        await t.answer(false)
        await by('next').waitFor()
      }
      for (const [width, height, overflow] of [[820,1180,false],[1180,820,false],[390,664,true],[360,640,true],[820,1180,false]]) {
        await page.setViewportSize({ width, height })
        await readingLinks(page, overflow)
        await checkZhuyinWidth(page)
      }
      if (q === questions[0]) {
        // 字型改變造成重排，沒有 resize 事件。還原後須再次隱藏。
        const size = await page.locator('.fr-page p').evaluate(p => getComputedStyle(p).fontSize)
        const style = await page.addStyleTag({ content: '.fr-page p { font-size: 48px !important }' })
        const waitForSize = px => page.waitForFunction(s => getComputedStyle(document.querySelector('.fr-page p')).fontSize === s, px)
        await waitForSize('48px')
        await readingLinks(page, true)
        await style.evaluate(el => el.remove())
        await waitForSize(size)
        await readingLinks(page, false)
      }
    }
    await page.locator('button.back').click()
    // 等選關頁看見空清單，才放入下一題，避免連續兩次「還有 1 題」讀到上一題。
    await page.evaluate(async () => (await import('/src/db/db.ts')).db.settings.update('main', { 'finals.missed': [] }))
    await by('review').getByText('沒有錯題').waitFor()
  }
  assert.deepEqual(t.errors, [])
  await t.ctx.close()
}

async function readingReviewCount() {
  const t = await trip({ width: 360, height: 640 }, { seen: ['finals-intro'] })
  const { page, by } = t
  await page.evaluate(async () => {
    const { db } = await import('/src/db/db.ts')
    const { emptyProgress } = await import('/src/learning/finals/round.ts')
    const missed = ['zh8-read01-1', 'zh8-read01-2', 'zh7-read02-1', 'zh9-read01-1']
    await db.settings.update('main', { finals: { ...emptyProgress(), missed } })
  })
  await t.go()
  assert.match(await by('review').innerText(), /還有 4 題/)
  assert.match(await by('zh8').innerText(), /錯題 2 題/)
  await by('review').click()
  // 四題分屬三篇，第一輪全錯。第二輪全對仍有同篇另一題，第三輪才練完。
  for (const [count, remaining] of [[3, 4], [3, 1], [1, 0]]) {
    const stories = new Set()
    for (let i = 0; i < count; i++) {
      await by('question').waitFor()
      assert.equal(await page.locator('.fq-track i').count(), count)
      const q = await t.answer(remaining !== 4)
      stories.add(q.passageId)
      await by('next').click()
    }
    assert.equal(stories.size, count)
    await by('result').waitFor()
    const button = by('result').getByRole('button', { name: /繼續練/ })
    if (remaining) {
      assert.equal(await button.innerText(), `繼續練錯題（還有 ${remaining} 題）`)
      await enterAndRead(button)
    } else {
      assert.equal(await button.count(), 0)
      await page.getByText('回去選關', { exact: true }).click()
      assert.ok(await by('review').isDisabled())
      assert.match(await by('review').innerText(), /明天再考 4 題/)
    }
  }
  assert.deepEqual(t.errors, [])
  await t.ctx.close()
}

async function readingPractice() {
  const t = await trip({ width: 390, height: 664 }, { seen: ['finals-intro'] })
  const { page, by } = t
  const id = 'zh8-read01-2'
  const source = await page.evaluate(async id => {
    const { db } = await import('/src/db/db.ts')
    const { emptyProgress, lookup } = await import('/src/learning/finals/round.ts')
    const { stories } = await import('/src/learning/finals/reading.ts')
    await db.settings.update('main', { finals: { ...emptyProgress(), missed: [id] } })
    return stories[lookup(id).q.passageId].passage
  }, id)
  await t.go()
  assert.match(await by('zh8').innerText(), /錯題 1 題/)
  await by('review').click()
  const article = page.locator('.fr-page')
  const options = page.locator('.fr-choices button')
  await article.waitFor()
  assert.equal(await article.locator('p').textContent(), source)
  assert.equal(await article.locator('mark').count(), 0)
  assert.equal(await options.count(), 4)
  await page.getByText('唸短文', { exact: true }).click()
  await page.waitForFunction(text => window.__said.includes(text), source)
  const q = await t.question()
  await page.getByText('唸題', { exact: true }).click()
  await page.waitForFunction(text => window.__said.includes(text), q.prompt)
  const wrong = q.options.find(value => value !== q.answer)
  for (const [width, height] of [[360,640],[390,664],[820,1180],[1180,820]]) {
    await page.setViewportSize({ width, height })
    const ask = page.locator('.fq-ask')
    const a = await article.boundingBox(), b = await ask.boundingBox()
    assert.ok(width === 1180 ? a.x + a.width <= b.x : a.y + a.height <= b.y + 1)
    assert.ok(await article.locator('p').evaluate(el => parseFloat(getComputedStyle(el).fontSize) >= 20))
    const links = await readingLinks(page, width <= 390)
    if (links) await article.getByText('看題目').click()
    await page.getByRole('button', { name: wrong, exact: true }).click()
    if (links) {
      await page.getByText('再看短文').click()
      assert.ok((await article.boundingBox()).y >= -1)
      await article.getByText('看題目').click()
    }
    assert.equal(await page.locator('.fr-choices [aria-pressed=true]').textContent(), wrong)
    assert.ok(await by('submit').isEnabled())
  }
  await by('submit').click()
  await by('next').waitFor()
  const highlights = async () => (await article.locator('mark').allTextContents()).join('')
  assert.equal(await highlights(), q.evidence.replaceAll('……', ''))
  assert.equal(await page.locator('.fq-why').textContent(), q.whyWrong[wrong] + q.why)
  await by('next').click()
  await by('result').waitFor()
  assert.equal(await highlights(), q.evidence.replaceAll('……', ''))
  assert.deepEqual(t.errors, [])
  await t.ctx.close()
}

async function revisitReport() {
  const { page, errors } = await freshApp(browser, { width: 390, height: 664 })
  const q = await page.evaluate(async () => {
    const { db } = await import('/src/db/db.ts')
    const { emptyProgress, plan, lookup } = await import('/src/learning/finals/round.ts')
    const { saveFinals } = await import('/src/db/finals.ts')
    const id = 'zh8-read01-2'
    const p = { ...emptyProgress(), missed: [id] }
    for (let i = 0; i < 2; i++) {
      const r = { ...plan('zh', 'review', p, '2026-12-26'), answers: ['錯'] }
      await saveFinals(r, db, '2026-12-26')
      await saveFinals(r, db, '2026-12-26')
    }
    return lookup(id).q
  })
  await openParentTab(page, '本週')
  await page.getByRole('button', { name: '期末闖關另計，前往學習報告看進度' }).click()
  const list = page.getByTestId('finals-revisit')
  const item = list.locator('details')
  await list.waitFor()
  assert.equal(await item.count(), 1)
  assert.match(await item.locator('summary').innerText(), /2026-12-26 · 共 2 次/)
  assert.ok(!await item.locator('.fq-answer').isVisible())
  await item.locator('summary').click()
  await item.locator('.fq-answer').waitFor()
  assert.ok(await item.locator('.fr-heading h3').evaluate(el => {
    const title = document.createRange()
    title.selectNodeContents(el)
    return title.getBoundingClientRect().width < parseFloat(getComputedStyle(el).fontSize) * (el.textContent.length + 1)
  }), '篇名的詞不要被拉到左右兩邊')
  for (const text of [q.prompt, q.answer, q.why]) assert.ok((await item.textContent()).includes(text))
  assert.equal((await item.locator('mark').allTextContents()).join(''), q.evidence.replaceAll('……', ''))
  for (const [width, height] of [[360, 640], [390, 664], [820, 1180], [1180, 820]]) {
    await page.setViewportSize({ width, height })
    assert.ok(await list.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1))
  }
  assert.deepEqual(errors, [])
  await page.context().close()
}

async function readingFeedback() {
  const id = 'zh8-read01-2'
  for (const [width, height] of [[360, 640], [390, 664], [820, 1180], [1180, 820], [768, 820]]) {
    for (const right of [false, true]) {
      const { ctx, page, by, errors } = await practiceCase(browser, id, { width, height })
      const q = await page.evaluate(async id => (await import('/src/learning/finals/round.ts')).lookup(id).q, id)
      const article = page.locator('.fr-page')
      if (await readingLinks(page)) await article.getByText('看題目').click()
      const choice = right ? q.answer : q.options.find(value => value !== q.answer)
      await page.getByRole('button', { name: choice, exact: true }).click()
      await by('submit').click()
      await by('next').waitFor()
      await checkVerdict(page, right)
      const visible = async () => {
        const info = await page.evaluate(() => {
          const get = selector => document.querySelector(selector)
          const bottom = Math.min(innerHeight, get('.fq-foot').getBoundingClientRect().top)
          const bounds = ['.fq-ask', '.fq-cheer:first-child strong', '.fq-answer'].map(selector => {
            const { top, bottom, height } = get(selector).getBoundingClientRect()
            return { top, bottom, height }
          })
          const ask = get('.fq-ask')
          const description = ask.getAttribute('aria-describedby')?.split(' ').map(id => document.getElementById(id)?.textContent)
          return { bounds, bottom, focus: ask === document.activeElement, description, scrollY }
        })
        assert.ok(info.bounds.every(r => r.height > 0 && r.top >= 0 && r.bottom <= info.bottom + 1),
          JSON.stringify({ width, height, right, info }))
        assert.ok(info.focus)
        assert.ok(info.description[0].startsWith(right ? '答對了' : '還差一點'))
        assert.equal(info.description[1].replace(/\s/g, ''), '正確答案' + q.answer)
        return info.scrollY
      }
      const y = await visible()
      if (width === 1180 || width === 820) assert.equal(y, 0)
      if (width <= 390) assert.ok(y > 0)
      if (await readingLinks(page)) {
        await page.getByText('再看短文', { exact: true }).click()
        assert.ok((await article.boundingBox()).y >= -1)
        assert.equal((await article.locator('mark').allTextContents()).join(''), q.evidence.replaceAll('……', ''))
        await article.getByText('看解法').click()
        await visible()
      }
      assert.deepEqual(errors, [])
      await ctx.close()
    }
  }
}

async function scrollHint() {
  for (const width of [360, 390]) {
    const { ctx, page, by } = await practiceCase(browser, 'math6-32', { width, height: width === 360 ? 640 : 664 })
    const q = await page.evaluate(async () => (await import('/src/learning/finals/round.ts')).lookup('math6-32').q)
    await chooseWrongOption(page, q.answer)
    await by('submit').click()
    const arrow = page.getByRole('button', { name: '往下看解法' })
    await arrow.waitFor()
    await arrow.click()
    await arrow.waitFor({ state: 'hidden' })
    assert.ok(await page.locator('.fq-why').evaluate(el => el.getBoundingClientRect().bottom <= document.querySelector('.fq-foot').getBoundingClientRect().top + 1))
    assert.equal(await by('question').getAttribute('data-id'), 'math6-32')
    await page.evaluate(() => window.scrollTo(0, 0))
    await arrow.waitFor()
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await arrow.waitFor({ state: 'hidden' })
    await ctx.close()
  }
}

try {
  await portraitQuestions()
  await readingPractice()
  await readingReviewCount()
  await readingRotation()
  await readingFeedback()
  await scrollHint()
  await revisitReport()
  await touchSafety()
  await homePicnic()
  await dailyPicnic()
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
  // 練字的題目：空格畫成填空格子，注音寫在格子裡（不能再出現看起來像「口」的「□」）
  const clue = (text, sound) => page.waitForFunction(([text, sound]) => {
    const h2 = document.querySelector('.fq-practice h2')?.cloneNode(true)
    const blanks = [...h2?.querySelectorAll('.fq-blank') ?? []]
    const sounds = blanks.map(b => b.querySelector('i')?.textContent)
    blanks.forEach(b => b.replaceWith('□'))
    return h2?.textContent === text && sounds.length > 0 && sounds.every(s => s === sound)
  }, [text, sound])
  const blank = page.locator('.fq-ask .fq-blank')
  const seen = new Set()
  let blanks = 0
  let examReading = 0
  let examSubject
  let listened = false
  async function answer(wrong = false) {
    const id = await by('question').getAttribute('data-id')
    const q = await page.evaluate(async id => (await import('/src/learning/finals/round.ts')).lookup(id).q, id)
    if (examSubject && q.passageId) {
      examReading++
      assert.equal(await page.locator('.fr-page mark, .fq-why').count(), 0)
      assert.equal(await page.getByText('唸短文', { exact: true }).count(), 0)
    }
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
    assert.ok(!(await by('question').innerText()).includes('□'), `${id} 的空格不能畫成「□」`)
    const gap = q.prompt.includes('□')
    assert.equal(await blank.count(), gap ? 1 : 0)
    if (gap) assert.deepEqual(await blank.locator('i').allTextContents(), q.sound ? [q.sound] : [])
    if (gap) {
      assert.equal(await blank.locator('b').count(), 0, '換題的空格沒有上一次的答案')
      if (q.sound) await checkEmptySound(blank, q.sound)
      if (q.sound) assert.equal(await page.getByRole('button', { name: '唸題', exact: true }).count(), 0)
    }
    const before = gap && await blank.boundingBox()
    if (q.kind === 'pick' || q.kind === 'scale') {
      if (wrong) await chooseWrongOption(page, q.answer)
      else await click(optionName(q.answer))
    } else if (q.kind === 'number') {
      for (const n of wrong ? '0' : q.answer) await click(n)
    } else if (q.kind === 'order') {
      for (const part of wrong ? [...q.parts].reverse() : q.parts) await click(part)
    } else if (!wrong) {
      assert.ok(await by('submit').isDisabled())
      await page.getByText('用手指轉動指針，或按按鈕。').waitFor()
      const [h, m] = q.answer.split(':').map(Number)
      for (let i = 0; i < h % 12; i++) await click('進 1 時')
      for (let i = 0; i < m / 5; i++) await click('進 5 分')
    }
    assert.ok(await by('submit').isEnabled(), id + ' 選答後可送出')
    if (gap) {
      // 選了就填進空格；還沒送出前看不出對錯，格子也不變寬（不會把按鈕推走）
      const text = await blank.locator('b').innerText()
      assert.ok(wrong ? text && text !== q.answer : text === q.answer, `${id} 空格裡是「${text}」`)
      assert.equal(await page.locator('.fq-blank.is-right').count(), 0)
      if (q.sound) assert.ok(await blank.locator('i').isVisible())
      const after = await blank.boundingBox()
      assert.ok(Math.abs(after.width - before.width) < 1 && Math.abs(after.y - before.y) < 1, `${id} 填了字，格子的位置或寬度變了`)
      if (!blanks++) await shot('blank')
    }
    await by('submit').click()
    await page.waitForFunction(id => document.querySelector('[data-testid=finals-question]')?.dataset.id !== id || document.querySelector('[data-testid=finals-next]'), id)
    if (gap && !examSubject) assert.equal(await page.locator('.fq-ask .fq-blank.is-right b').innerText(), q.answer, '回饋時空格裡是正解')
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
  await checkEmptySound(page.locator('.fq-practice h2 .fq-blank'), 'ㄧ')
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
  await clue('吃太多會變□', 'ㄆㄤˋ')
  await click('回選關')
  await by('bonus').click()
  await clue('吃太多會變□', 'ㄆㄤˋ')
  await click('只練「還要練」的字（1）')
  await clue('新□服', '注音 ㄧ')
  await click('對答案')
  await click('我寫對了')
  await clue('吃太多會變□', 'ㄆㄤˋ')
  await click('第 10 課')
  for (let i = 0; i < 3; i++) {
    await click('對答案')
    await click('我寫對了')
  }
  await clue('雪□', 'ㄌㄧˊ')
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
  await clue('小狗餓了，□想吃東西', 'ㄊㄚ')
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
  await clue('□鴉', 'ㄨ')
  await checkWidth()
  await click('回選關')
  await by('math').click()
  await by('bonus').click()
  await shot('match')
  const cards = page.locator('.fq-pairs > div:first-child button')
  for (const expr of await cards.allTextContents()) {
    const [a, b] = expr.split(' × ').map(Number)
    if (expr === (await cards.first().innerText())) {
      await click(String(a * b))
      assert.equal(await page.locator('.fq-pairs > div:last-child [aria-pressed=true]').innerText(), String(a * b))
      await click(expr)
    } else {
      await click(expr)
      await click(String(a * b))
    }
  }
  await page.getByText('五顆都採到了！').waitFor()
  await click('回選關')
  await enterAndRead(by('math8'))
  for (let i = 0; i < 5; i++) {
    await answer()
    await by('next').click()
  }
  assert.ok(seen.has('setClock'), '單課要實際撥鐘')
  seen.delete('setClock')
  await click('前往下一站')
  await by('zh').click()
  await page.setViewportSize({ width: 1024, height: 768 })
  await enterAndRead(by('zh7'))
  for (let i = 0; i < 5; i++) {
    await answer()
    await by('next').click()
  }
  await by('result').waitFor()
  assert.match(await by('result').innerText(), /蘋果已放進背包/)
  await click('前往下一站')
  assert.doesNotMatch(await by('trail').innerText(), /答對過/)
  assert.equal(await by('zh7').locator('.fq-dots .lit').count(), 5)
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
    for (let i = 1; i < 20; i++) {
      // 下一題的選項可能正好在上一題的確定鍵下方，讓孩子有讀題時間。
      if (i > 1) await page.waitForTimeout(550)
      await answer()
    }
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
  assert.equal(examReading, 2)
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
  for (const [i, total] of [24, 29, 34, 31, 29, 37].entries()) {
    const row = page.getByTestId('report-zh' + (7 + i))
    assert.ok((await row.locator('td').first().innerText()).endsWith('／' + total))
  }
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
  await page.context().close()
  await blankFeedback()
  await numberBlank()
  await retryAndRepeat()
  await longFeedback()
  await punctuationFeedback()
  await dragWithThumb()
  await dragOutsideClock()
  await dragClocks()
  await journey()
  await examClues()
  await oldSaves()
  await leftTurn()
  await calmAndQuiet()
  console.log('期末闖關通過，涵蓋', [...seen].join(', '))
} finally {
  await browser.close()
}
