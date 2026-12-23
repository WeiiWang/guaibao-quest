/**
 * 期末闖關「野餐旅程」：每一課是一站，拿到那一課的食物就算完成這一站，11 站完成就去星空野餐會。
 * 全部是純函式。進度只從 earned() === goal 推算，不另外存：一次拿到好幾份、順序跳著完成、舊存檔都算得對。
 * 看過的故事記在 settings.storySeen（id 是 finals-*，不在書架上）；台詞在 lines.ts 的 finals.*。
 */
import { pickLine, type Line } from '../lines'
import type { StoryPage } from '../story'
import type { Lesson, Subject } from './question'
import { curriculum, earned, goal, lessons, type FinalsProgress, type Mode } from './round'

type Scene = Pick<StoryPage, 'art' | 'glow' | 'tint' | 'focus' | 'fx'>

export interface Stop extends Scene {
  /** 課的 id（zh7、math6…） */
  id: string
  place: string
  pose: NonNullable<StoryPage['pose']>
}

const stop = (id: string, place: string, art: string, pose: Stop['pose'], fx: Stop['fx'], glow: string, tint: Stop['tint'], focus: number): Stop =>
  ({ id, place, art, pose, fx, glow, tint, focus })

/** 站的順序跟課的順序一樣。focus：手機直向裁切時要留下的水平位置，依每張圖的主體定的 */
export const STOPS: readonly Stop[] = [
  stop('zh7', '果園', 'scene-play-orchard', 'think', 'motes', '#ffe27a', ['#a9d1d9', '#b7d792'], 100),
  stop('zh8', '點心屋', 'scene-play-bakery', 'happy', 'motes', '#ffd08a', ['#e1b98e', '#f4c394'], 96),
  stop('zh9', '花果山', 'scene-stage-huaguoshan', 'think', 'petals', '#ff86bd', ['#bae7fb', '#c0dbc7'], 75),
  stop('zh10', '生活小鎮', 'scene-stage-life', 'happy', 'motes', '#ff9d42', ['#ced1ca', '#f0d8c5'], 4),
  stop('zh11', '自然森林', 'scene-stage-nature', 'shy', 'fireflies', '#73e07c', ['#b7ceb0', '#b6ce8f'], 0),
  stop('zh12', '音樂會', 'scene-play-music', 'happy', 'sparkle', '#ffd94f', ['#cf7f98', '#e0aebb'], 0),
  stop('math6', '小菜園', 'scene-play-garden', 'think', 'motes', '#ffb35c', ['#a5b8a4', '#c27f4b'], 96),
  stop('math7', '水簾洞', 'scene-stage-shuiliandong', 'happy', 'drops', '#62bdff', ['#abd8ee', '#bbc8e7'], 50),
  stop('math8', '鐘樓', 'scene-stage-english', 'think', 'motes', '#ffd94f', ['#c7d6de', '#edd0b4'], 58),
  stop('math9', '果汁攤', 'scene-town-juice', 'happy', 'motes', '#ffb35c', ['#c6c294', '#dcc89a'], 0),
  stop('math10', '超市', 'scene-town-market', 'think', 'sparkle', '#ffb3c7', ['#e0c2ac', '#f5ded1'], 50),
]
/** 終點 */
export const PICNIC = '星空野餐會'

const byId = new Map(STOPS.map(s => [s.id, s]))
export const stopOf = (unit: Lesson): Stop => byId.get(unit.id)!

// ---------- 故事頁 ----------
export const INTRO_ID = 'finals-intro'
export const FINALE_ID = 'finals-finale'
export const enterId = (unit: Lesson): string => `finals-${unit.id}`

const NIGHT: StoryPage['tint'] = ['#232a5c', '#3d4a7a']

export const INTRO: readonly StoryPage[] = [
  { story: INTRO_ID, group: 'finals.intro', index: 0, art: 'story-prologue-2', prop: 'ui-play-basket', pose: 'think', look: 'lit', fx: 'motes', glow: '#ffe27a', tint: ['#d1bd98', '#b1c56c'], focus: 70 },
  { story: INTRO_ID, group: 'finals.intro', index: 1, art: 'scene-stage-huaguoshan', prop: 'ui-play-basket', pose: 'cheer', look: 'lit', fx: 'petals', glow: '#ff86bd', tint: ['#bae7fb', '#c0dbc7'], focus: 75 },
]
export const FINALE: readonly StoryPage[] = [
  { story: FINALE_ID, group: 'finals.finale', index: 0, art: 'scene-finals-picnic', pose: 'cheer', look: 'lit', fx: 'confetti', glow: '#ffe27a', tint: NIGHT, focus: 48 },
  { story: FINALE_ID, group: 'finals.finale', index: 1, art: 'scene-finals-picnic', pose: 'happy', look: 'lit', fx: 'stars', glow: '#ffe27a', tint: NIGHT, focus: 48 },
]
const ENTER = new Map(lessons.map((unit): [string, readonly StoryPage[]] => {
  const { art, pose, fx, glow, tint, focus } = stopOf(unit)
  return [unit.id, [{ story: enterId(unit), group: `finals.${unit.id}.enter`, index: 0, art, prop: `food-${unit.food}`, pose, look: 'lit', fx, glow, tint, focus }]]
}))
/** 這一站的進站故事（一頁） */
export const enterPages = (unit: Lesson): readonly StoryPage[] => ENTER.get(unit.id)!
/** 拿到這一站的食物時的收尾句 */
export const doneLine = (unit: Lesson): Line => pickLine(`finals.${unit.id}.done`)

// ---------- 走到哪裡 ----------
export const stopDone = (unit: Lesson, p: FinalsProgress): boolean => earned(unit, p) === goal
/** 11 站完成了幾站 */
export const stopsDone = (p: FinalsProgress): number => lessons.filter(u => stopDone(u, p)).length
/** 寵物站的地方：這一科第一個還沒完成的站；null = 都完成了，站在野餐會 */
export const currentStop = (subject: Subject, p: FinalsProgress): Lesson | null =>
  curriculum[subject].find(u => !stopDone(u, p)) ?? null
/** 走完現在這一站之後要去的站；null = 下一站就是野餐會（或已經到了） */
export const nextStop = (subject: Subject, p: FinalsProgress): Lesson | null =>
  curriculum[subject].filter(u => !stopDone(u, p))[1] ?? null
/** 這段時間新完成的站，依路的順序（兩站都送蛋糕，看食物分不出是哪一站） */
export const newlyDone = (before: FinalsProgress, after: FinalsProgress): Lesson[] =>
  lessons.filter(u => !stopDone(u, before) && stopDone(u, after))

// ---------- 要不要演（沒有要演的回空陣列） ----------
type Seen = readonly string[]
const allDone = (p: FinalsProgress): boolean => stopsDone(p) === lessons.length
/** 進期末闖關時：沒看過開頭就演。11 站都完成的舊存檔跳過（籃子已經滿了，不能再說是空的），見 introSkipped */
export const introPages = (seen: Seen, p: FinalsProgress): readonly StoryPage[] =>
  (seen.includes(INTRO_ID) || allDone(p) ? [] : INTRO)
/** 開頭不用演了，但要記成看過 */
export const introSkipped = (seen: Seen, p: FinalsProgress): boolean => allDone(p) && !seen.includes(INTRO_ID)
/** 開始作答前：只有課程模式、沒看過、這一課還沒拿到食物才演 */
export const pagesBeforeRound = (mode: Mode, unit: Lesson | undefined, seen: Seen, p: FinalsProgress): readonly StoryPage[] =>
  mode === 'lesson' && unit && !seen.includes(enterId(unit)) && !stopDone(unit, p) ? enterPages(unit) : []
/** 在選關畫面時：11 站都完成、沒看過大結局就演 */
export const finalePages = (seen: Seen, p: FinalsProgress): readonly StoryPage[] =>
  allDone(p) && !seen.includes(FINALE_ID) ? FINALE : []
