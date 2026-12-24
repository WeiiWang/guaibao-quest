import { it, expect } from 'vitest'
import { clockPoint, closestHand, turnHand } from './clockHands'

it('重疊或接近時用內外圈，分開時找最近的針，包含 12 的兩側', () => {
  for (const time of [0, 195, 390]) {
    expect(closestHand(time, time / 2, 43)).toBe('hour')
    expect(closestHand(time, time / 2, 74)).toBe('minute')
  }
  expect(closestHand(180, 358, 35)).toBe('minute')
  expect(closestHand(180, 92, 85)).toBe('hour')
  expect(clockPoint(0, -90)).toEqual({ angle: 0, radius: 90 })
  expect(clockPoint(-90, 0).angle).toBe(270)
})

it('每五分鐘，短針拖到每個小時的正確位置都保留分鐘', () => {
  for (let m = 0; m < 60; m += 5) for (let h = 0; h < 12; h++) {
    expect(turnHand(240 + m, 'hour', h * 30 + m / 2)).toBe(h * 60 + m)
  }
  expect(turnHand(50, 'hour', 355)).toBe(710)
  expect(turnHand(710, 'hour', 25)).toBe(50)
})

it('長針跨 12 會帶動短針，反向也可以，全天都以五分鐘為一格', () => {
  for (let t = 0; t < 720; t += 5) for (const step of [-5, 5]) {
    const next = (t + step + 720) % 720
    expect(turnHand(t, 'minute', next % 60 * 6)).toBe(next)
  }
  expect(turnHand(0, 'minute', 43)).toBe(5)
  expect(turnHand(0, 'minute', 46)).toBe(10)
})
