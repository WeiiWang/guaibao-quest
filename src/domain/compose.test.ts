import { describe, expect, it } from 'vitest'
import { TUNE_LEN, canPlay, clearSlot, emptyTune, filledCount, nextSlot, normTune, placeNote, playLength } from './compose'

describe('小小作曲家', () => {
  it('新的歌是 8 個空格，不能播', () => {
    const t = emptyTune()
    expect(t).toHaveLength(TUNE_LEN)
    expect(TUNE_LEN).toBe(8)
    expect(t.every((n) => n === null)).toBe(true)
    expect(canPlay(t)).toBe(false)
    expect(playLength(t)).toBe(0)
  })

  it('敲的音依序填進空格，填滿之後不再寫入', () => {
    let t = emptyTune()
    const notes = ['C5', 'E5', 'G5', 'C6', 'G5', 'E5', 'C5', 'D5'] as const
    notes.forEach((n, i) => {
      const r = placeNote(t, n)
      expect(r.at).toBe(i)
      t = r.tune
    })
    expect(filledCount(t)).toBe(8)
    expect(nextSlot(t)).toBe(-1)
    const r = placeNote(t, 'A5')
    expect(r.at).toBe(-1)
    expect(r.tune).toBe(t)
  })

  it('不改到原本的陣列', () => {
    const t = emptyTune()
    placeNote(t, 'C5')
    expect(t[0]).toBeNull()
  })

  it('點填好的格子會清掉，下一個音填回那一格', () => {
    let t = emptyTune()
    for (const n of ['C5', 'D5', 'E5'] as const) t = placeNote(t, n).tune
    t = clearSlot(t, 1)
    expect(t.slice(0, 3)).toEqual(['C5', null, 'E5'])
    const r = placeNote(t, 'A5')
    expect(r.at).toBe(1)
    expect(r.tune.slice(0, 4)).toEqual(['C5', 'A5', 'E5', null])
  })

  it('點空格或超出範圍不變', () => {
    const t = placeNote(emptyTune(), 'C5').tune
    expect(clearSlot(t, 3)).toBe(t)
    expect(clearSlot(t, -1)).toBe(t)
    expect(clearSlot(t, 99)).toBe(t)
  })

  it('播到最後一個音為止，中間的空格是休息', () => {
    let t = emptyTune()
    t = placeNote(t, 'C5').tune
    t = placeNote(t, 'D5').tune
    t = placeNote(t, 'E5').tune
    t = clearSlot(t, 1)
    expect(canPlay(t)).toBe(true)
    expect(playLength(t)).toBe(3)
  })

  it('存檔讀回：舊存檔、壞值都變成 8 格，只留認得的音', () => {
    expect(normTune(undefined)).toEqual(emptyTune())
    expect(normTune('C5')).toEqual(emptyTune())
    const t = normTune(['C5', 'X9', null, 3, 'G5', 'C6', 'A5', 'B5', 'C5', 'D5', 'E5'])
    expect(t).toHaveLength(8)
    expect(t).toEqual(['C5', null, null, null, 'G5', 'C6', 'A5', 'B5'])
    expect(normTune(['E5'])).toEqual(['E5', null, null, null, null, null, null, null])
  })
})
