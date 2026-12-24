import { now } from '../domain/clock'
import { localDateStr } from '../domain/date'
import { currentPart } from '../learning/finals/picnic'
import { picnicPlan } from '../learning/finals/picnicPlan'
import { markWriting } from '../learning/finals/writing'
import { getDb, type GuaibaoDB } from './db'
import { emptyProgress, settle, type Round } from '../learning/finals/round'

// 第一次出發就保存兩段題號。午夜後開新的一份，不會蓋掉另一個分頁正在答的那天。
export function openPicnic(day: string, d: GuaibaoDB = getDb()) {
  return d.transaction('rw', d.settings, async () => {
    const settings = await d.settings.get('main')
    if (!settings) throw new Error('尚未建立孩子檔案')
    const p = settings.finals ?? emptyProgress()
    const existing = p.picnics?.[day]
    if (existing) return existing
    const rounds = picnicPlan(p, day)
    if (rounds.length) await d.settings.update('main', { finals: { ...p, picnics: { ...p.picnics, [day]: rounds } } })
    return rounds
  })
}

// 和孩子本身的存檔一起備份。五題達標與食物入背包在同一個交易，重送不會重複發放。
export function saveFinals(round: Round, d: GuaibaoDB = getDb(), today = localDateStr(now()), picnicDay?: string) {
  return d.transaction('rw', [d.settings, d.inventory], async () => {
    const settings = await d.settings.get('main')
    if (!settings) throw new Error('尚未建立孩子檔案')
    const p = settings.finals ?? emptyProgress()
    const parts = picnicDay && p.picnics?.[picnicDay]
    if (picnicDay) {
      const current = parts && parts[currentPart(parts)]
      // 只准在同一份的末尾接一個新答案。重送、過期分頁都直接回傳最新進度。
      if (!current || round.mode !== 'mix' || current.subject !== round.subject ||
          current.ids.length !== round.ids.length || current.ids.some((id, i) => round.ids[i] !== id) ||
          current.answers.length + 1 !== round.answers.length || current.answers.some((a, i) => round.answers[i] !== a)) {
        return { progress: p, rewards: [], conflict: true }
      }
    }
    const { progress, rewards } = settle(p, picnicDay && !round.runId ? { ...round, runId: 'picnic-' + picnicDay } : round, today)
    progress.hasAnswered = true
    if (picnicDay && parts) {
      const updated = parts.map(r => r.subject === round.subject ? round : r)
      progress.picnics = { ...p.picnics, [picnicDay]: updated }
      if (currentPart(updated) === -1) progress.lights = [...new Set([...(p.lights ?? []), picnicDay])]
    }
    await d.settings.update('main', { finals: progress })
    for (const id of rewards) {
      const inv = await d.inventory.get(id)
      await d.inventory.put({ id, itemId: id, qty: (inv?.qty ?? 0) + 1 })
    }
    return { progress, rewards, conflict: false }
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
