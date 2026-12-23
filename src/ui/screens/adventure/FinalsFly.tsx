import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { Food } from '../../../learning/finals/question'
import { Art } from '../../components/Art'
import { calm } from './finalsMotion'

export interface Flight {
  /** 這一回合的第幾題：換題就是新的一次 */
  id: number
  food: Food
  /** 真的拿到一份食物時是食物的名字；一般答對沒有 */
  won?: string
}

const SMALL_MS = 800
/** 拿到食物：先停在畫面中間給孩子看，再飛 */
const BIG_MS = 1700
/** 彩帶落完才整個收掉 */
const PARTY_MS = 2800

/**
 * 答對時食物飛進右上角的籃子。純粹是裝飾：不收點擊、不擋「下一題」，狀態和存檔都不等它。
 * 一般答對是小小一個；拿到食物是大張、有名字和彩帶。
 */
export function FoodFly({ flight, basket }: { flight: Flight; basket: RefObject<HTMLElement | null> }) {
  const { food, won } = flight
  const ref = useRef<HTMLDivElement>(null)
  const [show, setShow] = useState(() => !calm())
  useLayoutEffect(() => {
    const el = ref.current
    const goal = basket.current
    if (!el || !goal) return
    const w = window.innerWidth
    const h = window.innerHeight
    // 換成回饋時整頁會捲回頂端，所以籃子用捲回頂端之後的位置
    const g = goal.getBoundingClientRect()
    const to = { x: g.left + Math.min(24, g.width / 2), y: g.top + window.scrollY + g.height / 2 }
    const card = document.querySelector('.fq-feedback .fq-answer')?.getBoundingClientRect()
    const from = won || !card
      ? { x: w / 2, y: h * 0.42 }
      : { x: card.left + card.width / 2, y: Math.min(card.top + window.scrollY + card.height / 2, h * 0.7) }
    el.style.left = `${from.x}px`
    el.style.top = `${from.y}px`
    const dx = to.x - from.x
    const dy = to.y - from.y
    const at = (x: number, y: number, scale: number) => `translate(-50%, -50%) translate(${x}px, ${y}px) scale(${scale})`
    const ms = won ? BIG_MS : SMALL_MS
    const arc = at(dx * 0.45, dy * 0.75, won ? 0.7 : 1.15)
    const frames: Keyframe[] = won
      ? [
          { transform: at(0, 0, 0.3), opacity: 0 },
          { transform: at(0, 0, 1.1), opacity: 1, offset: 0.14 },
          { transform: at(0, 0, 1), opacity: 1, offset: 0.62 },
          { transform: arc, opacity: 1, offset: 0.82 },
          { transform: at(dx, dy, 0.2), opacity: 0.6 },
        ]
      : [{ transform: at(0, 0, 0.5), opacity: 0.4 }, { transform: at(0, -14, 1.2), opacity: 1, offset: 0.25 }, { transform: arc, opacity: 1, offset: 0.6 }, { transform: at(dx, dy, 0.45), opacity: 0.6 }]
    const fly = el.animate?.(frames, { duration: ms, easing: 'ease-in-out', fill: 'both' })
    let bump: Animation | undefined
    const land = window.setTimeout(() => {
      el.style.visibility = 'hidden'
      bump = goal.animate?.([{ transform: 'none' }, { transform: `scale(${won ? 1.25 : 1.1})` }, { transform: 'none' }], { duration: won ? 420 : 240, easing: 'ease-out' })
    }, ms)
    const end = window.setTimeout(() => setShow(false), won ? PARTY_MS : ms + 300)
    return () => {
      window.clearTimeout(land)
      window.clearTimeout(end)
      fly?.cancel()
      bump?.cancel()
      el.style.visibility = ''
    }
  }, [won, basket])
  if (!show) return null
  return (
    <div className="fq-fly" data-testid="finals-fly" data-won={won ? 'true' : undefined} aria-hidden>
      {won && <div className="adv-confetti">{Array.from({ length: 24 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 8) * 0.06}s` }} />)}</div>}
      <div className="fq-fly-food" ref={ref}>
        <Art name={'food-' + food} alt="" />
        {won && <b>拿到{won}了！</b>}
      </div>
    </div>
  )
}
