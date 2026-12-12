import { MUSIC_NOTES, type MusicNote } from './music'

// v8.6 小小作曲家：音樂會裡編一首 8 格的歌，寵物照著跳（純函式）。
// 沒有對錯：敲哪個音就填哪個音，空格是休息；點已經填好的格子就清掉，下一個音填回那一格。

/** 一首歌有幾格 */
export const TUNE_LEN = 8
/** 播放時每一格多長（毫秒） */
export const BEAT_MS = 420

/** 空格 = null（休息） */
export type Tune = (MusicNote | null)[]

const NOTE_SET = new Set<string>(MUSIC_NOTES)

export const emptyTune = (): Tune => Array.from({ length: TUNE_LEN }, () => null)

/** 存檔讀回來的值整理成正好 8 格；壞掉或沒有的值都當成空的（舊存檔沒有這欄） */
export function normTune(raw: unknown): Tune {
  const out = emptyTune()
  if (!Array.isArray(raw)) return out
  for (let i = 0; i < TUNE_LEN; i++) {
    const v = raw[i]
    if (typeof v === 'string' && NOTE_SET.has(v)) out[i] = v as MusicNote
  }
  return out
}

/** 下一個音要填進哪一格：第一個空格；全部填滿回 -1 */
export const nextSlot = (tune: Tune): number => tune.indexOf(null)

/** 敲一個音：填進第一個空格。填滿了就不變（照樣發聲，只是不寫進歌裡）。回傳新的歌與填進哪一格（-1 = 沒填） */
export function placeNote(tune: Tune, note: MusicNote): { tune: Tune; at: number } {
  const at = nextSlot(tune)
  if (at < 0) return { tune, at: -1 }
  const next = tune.slice()
  next[at] = note
  return { tune: next, at }
}

/** 點一格：填好的清掉（下一個音就填回這裡）；本來就空的不變 */
export function clearSlot(tune: Tune, index: number): Tune {
  if (index < 0 || index >= tune.length || tune[index] === null) return tune
  const next = tune.slice()
  next[index] = null
  return next
}

export const filledCount = (tune: Tune): number => tune.filter((n) => n !== null).length

/** 有沒有東西可以播：至少一個音 */
export const canPlay = (tune: Tune): boolean => filledCount(tune) > 0

/** 播放的長度：播到最後一個音為止（後面的空格不用等） */
export function playLength(tune: Tune): number {
  for (let i = tune.length - 1; i >= 0; i--) if (tune[i] !== null) return i + 1
  return 0
}
