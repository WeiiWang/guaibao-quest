import { now } from '../domain/clock'
import { localDateStr } from '../domain/date'
import { markWriting } from '../learning/finals/writing'
import { getDb, type GuaibaoDB } from './db'
import { emptyProgress, settle, type Round } from '../learning/finals/round'

// 和孩子本身的存檔一起備份。五題達標與食物入背包在同一個交易，重送不會重複發放。
export function saveFinals(round: Round, d: GuaibaoDB = getDb(), today = localDateStr(now())) {
  return d.transaction('rw', [d.settings, d.inventory], async () => {
    const settings = await d.settings.get('main')
    if (!settings) throw new Error('尚未建立孩子檔案')
    const { progress, rewards } = settle(settings.finals ?? emptyProgress(), round, today)
    await d.settings.update('main', { finals: progress })
    for (const id of rewards) {
      const inv = await d.inventory.get(id)
      await d.inventory.put({ id, itemId: id, qty: (inv?.qty ?? 0) + 1 })
    }
    return { progress, rewards }
  })
}

// 一開始就綁定目前孩子的資料庫。練字只改自己的欄位，沒有分數或背包交易。
export function saveWriting(char: string, correct: boolean, retry: boolean, d: GuaibaoDB = getDb()) {
  return d.transaction('rw', d.settings, async () => {
    const settings = await d.settings.get('main')
    if (!settings) throw new Error('尚未建立孩子檔案')
    const progress = markWriting(settings.finals ?? emptyProgress(), char, correct, retry)
    await d.settings.update('main', { finals: progress })
    return progress
  })
}
