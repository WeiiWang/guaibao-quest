import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { GuaibaoDB } from './db'
import { Repo } from './repo'
import { emptyTune, placeNote } from '../domain/compose'

const T0 = new Date(2026, 11, 12, 9, 0, 0).getTime()
let n = 0
let repo: Repo

const make = async () => {
  const r = new Repo(new GuaibaoDB(`compose-${n++}`), () => T0)
  await r.onboard({ pin: '1234', childName: '小明', petName: '' }, T0)
  return r
}

beforeEach(async () => {
  repo = await make()
})

describe('小小作曲家 repo', () => {
  it('舊存檔沒有這欄：讀到 8 個空格，什麼都不寫', async () => {
    expect((await repo.db.settings.get('main'))!.musicComposition).toBeUndefined()
    expect(await repo.getMusicComposition()).toEqual(emptyTune())
    expect((await repo.db.settings.get('main'))!.musicComposition).toBeUndefined()
  })

  it('存了再讀回來一樣；只動這一欄', async () => {
    const before = (await repo.db.settings.get('main'))!
    let t = emptyTune()
    t = placeNote(t, 'C5').tune
    t = placeNote(t, 'G5').tune
    await repo.saveMusicComposition(t)
    expect(await repo.getMusicComposition()).toEqual(t)
    const after = (await repo.db.settings.get('main'))!
    const { musicComposition, ...rest } = after
    expect(musicComposition).toEqual(t)
    expect(rest).toEqual(before)
  })

  it('不會影響玩完的次數、每日禮物、背包', async () => {
    const inv = await repo.db.inventory.toArray()
    await repo.saveMusicComposition(placeNote(emptyTune(), 'E5').tune)
    const s = (await repo.db.settings.get('main'))!
    expect(s.playCount).toBeUndefined()
    expect(s.playDaily).toBeUndefined()
    expect(await repo.db.inventory.toArray()).toEqual(inv)
  })

  it('每個孩子各自一首', async () => {
    const other = await make()
    await repo.saveMusicComposition(placeNote(emptyTune(), 'C5').tune)
    expect(await other.getMusicComposition()).toEqual(emptyTune())
    await other.saveMusicComposition(placeNote(emptyTune(), 'A5').tune)
    expect((await repo.getMusicComposition())[0]).toBe('C5')
    expect((await other.getMusicComposition())[0]).toBe('A5')
  })

  it('還沒開始（沒有 settings）就不寫', async () => {
    const fresh = new Repo(new GuaibaoDB(`compose-${n++}`), () => T0)
    await fresh.saveMusicComposition(placeNote(emptyTune(), 'C5').tune)
    expect(await fresh.db.settings.get('main')).toBeUndefined()
  })
})
