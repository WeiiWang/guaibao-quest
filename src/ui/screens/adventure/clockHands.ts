export type Hand = 'hour' | 'minute'

/** 角度以 12 為零，沿順時針增加；半徑使用鐘面的 SVG 座標。 */
export function clockPoint(x: number, y: number) {
  return { angle: (Math.atan2(x, -y) * 180 / Math.PI + 360) % 360, radius: Math.hypot(x, y) }
}

const distance = (a: number, b: number) => Math.abs((a - b + 540) % 360 - 180)

export function closestHand(time: number, angle: number, radius: number): Hand {
  const hour = time / 2
  const minute = time % 60 * 6
  // 兩針靠近時，短針末端在 49，長針在 87。
  if (distance(hour, minute) <= 20) return radius < 57 ? 'hour' : 'minute'
  return distance(angle, hour) < distance(angle, minute) ? 'hour' : 'minute'
}

export function turnHand(time: number, hand: Hand, angle: number) {
  const minutes = time % 60
  if (hand === 'hour') {
    const hour = Math.round((angle - minutes / 2) / 30)
    return (hour * 60 + minutes + 720) % 720
  }
  // 按上次位置的最短方向走，從 55 到 0 是前進 5 分，反過來是後退。
  const target = Math.round(angle / 30) * 5
  const delta = (target - minutes + 90) % 60 - 30
  return (time + delta + 720) % 720
}
