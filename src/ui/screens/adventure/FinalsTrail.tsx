import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { currentStop, nextStop, PICNIC, stopDone, stopOf, stopsDone } from '../../../learning/finals/journey'
import type { Lesson, Subject } from '../../../learning/finals/question'
import { curriculum, earned, goal, lessons, solvedCount, type FinalsProgress } from '../../../learning/finals/round'
import { Art } from '../../components/Art'
import { useToast } from '../../hooks'
import { Companion } from './Companion'
import { calm } from './finalsMotion'
import './finals-trail.css'

const WALK_MS = 1300
const END = 'picnic'

interface Pt { x: number; y: number }

/** 路線：同一列走直線；換列時從那一側繞下來。回傳每一站為止的路（最後一個就是整條） */
function routes(points: Pt[], width: number): string[] {
  const out: string[] = []
  let d = ''
  points.forEach((p, i) => {
    const prev = points[i - 1]
    if (!prev) d = `M${p.x} ${p.y}`
    else if (Math.abs(prev.y - p.y) < 4) d += `L${p.x} ${p.y}`
    else {
      const right = prev.x > width / 2
      const inset = width > 600 ? 16 : 9
      const edge = right ? width - inset : inset
      const r = right ? -14 : 14
      d += `L${edge + r} ${prev.y}Q${edge} ${prev.y} ${edge} ${prev.y + 14}L${edge} ${p.y - 14}Q${edge} ${p.y} ${edge + r} ${p.y}L${p.x} ${p.y}`
    }
    out.push(d)
  })
  return out
}

const lengthOf = (d: string): SVGPathElement => {
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', d)
  return path
}

/**
 * 野餐旅程的路：每課一站、終點是星空野餐會。站都是普通的按鈕，隨時能點，不上鎖。
 * 排版交給 CSS（手機兩欄、iPad 三欄，來回繞），路和寵物的位置照實際排好的站量出來。
 * walkFrom：剛完成的站，寵物從那裡沿著路走到現在這一站，走完（或不用走）呼叫 onArrive。寵物不收點擊，走的時候照樣能點站。
 */
export function FinalsTrail({ subject, progress, missed, walkFrom, onArrive, onStop, onFinale }: {
  subject: Subject
  progress: FinalsProgress
  missed: string[]
  walkFrom: string | null
  onArrive: () => void
  onStop: (unit: Lesson) => void
  onFinale: () => void
}) {
  const toast = useToast()
  const units = curriculum[subject]
  const here = currentStop(subject, progress)?.id ?? END
  const next = here === END ? null : nextStop(subject, progress)?.id ?? END
  const done = stopsDone(progress)
  const box = useRef<HTMLElement>(null)
  const pet = useRef<HTMLDivElement>(null)
  const [road, setRoad] = useState<{ width: number; height: number; points: Pt[]; routes: string[] } | null>(null)
  const ids = [...units.map(u => u.id), END]
  const at = road?.points[ids.indexOf(here)]

  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => {
      const points = [...el.querySelectorAll<HTMLElement>('[data-stop]')].map(b => {
        const sign = b.querySelector<HTMLElement>('.fq-sign')!
        return { x: sign.offsetLeft, y: sign.offsetTop + sign.offsetHeight }
      })
      setRoad({ width: el.clientWidth, height: el.clientHeight, points, routes: routes(points, el.clientWidth) })
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  const roadRef = useRef(road)
  roadRef.current = road
  const arrive = useRef(onArrive)
  arrive.current = onArrive
  const ready = !!road
  const fromIndex = units.findIndex(u => u.id === walkFrom)
  const toIndex = here === END ? units.length : units.findIndex(u => u.id === here)
  const walking = fromIndex >= 0 && fromIndex !== toIndex && !calm()
  useLayoutEffect(() => {
    if (!ready || !walkFrom) return
    const el = pet.current
    const map = roadRef.current
    if (!walking || !el || !map) {
      arrive.current()
      return
    }
    const path = lengthOf(map.routes[map.routes.length - 1])
    const a = lengthOf(map.routes[fromIndex]).getTotalLength()
    const b = lengthOf(map.routes[toIndex]).getTotalLength()
    const end = map.points[toIndex]
    const frames = Array.from({ length: 31 }, (_, i) => {
      const p = path.getPointAtLength(a + ((b - a) * i) / 30)
      // 寵物站在路的左邊：走最左側那段路時不能走出畫面
      return { transform: `translate(${Math.max(p.x, el.offsetWidth + 6) - end.x}px, ${p.y - end.y}px)` }
    })
    const walk = el.animate?.(frames, { duration: WALK_MS, easing: 'ease-in-out', fill: 'backwards' })
    // 用計時器收尾：切到背景或動畫被打斷也一定會走完
    const timer = window.setTimeout(() => arrive.current(), WALK_MS + 60)
    return () => {
      window.clearTimeout(timer)
      walk?.cancel()
    }
  }, [ready, walkFrom, walking, fromIndex, toIndex])

  // 進畫面時整頁先回到頂端；小手機上如果現在這一站在畫面外，再捲到看得見
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const spot = box.current?.querySelector(`[data-stop="${here}"]`)
      if (spot && spot.getBoundingClientRect().bottom > window.innerHeight) spot.scrollIntoView({ block: 'end' })
    })
    return () => cancelAnimationFrame(frame)
  }, [here])

  const tag = (id: string) => (id === here ? '現在' : id === next ? '下一站' : '')
  const stateOf = (id: string) => (id === here ? 'here' : id === next ? 'next' : undefined)
  return (
    <section className="fq-trail" ref={box} aria-label={`${subject === 'zh' ? '國語' : '數學'}選關`} data-testid="finals-trail">
      {road && (
        <svg className="fq-road" width={road.width} height={road.height} aria-hidden>
          <path d={road.routes[road.routes.length - 1]} />
          <path className="fq-road-line" d={road.routes[road.routes.length - 1]} />
        </svg>
      )}
      {units.map(u => {
        const n = earned(u, progress)
        const count = u.questions.filter(q => missed.includes(q.id)).length
        const won = stopDone(u, progress)
        return (
          <button key={u.id} className={`fq-stop ${won ? 'is-won' : ''}`} onClick={() => onStop(u)} data-testid={`finals-${u.id}`} data-stop={u.id} data-state={stateOf(u.id)}>
            <span className="fq-sign">{tag(u.id) && <em>{tag(u.id)}</em>}{stopOf(u).place}</span>
            <span className="fq-card">
              <Art name={'food-' + u.food} alt="" className="fq-food" />
              <small>第 {u.number} {subject === 'zh' ? '課' : '單元'}</small>
              <b>{u.title}</b>
              <small className="fq-coverage">答對過 {solvedCount(u, progress)}／{u.questions.length} 題</small>
              <span className="fq-dots" aria-label={`食物進度 ${n}／${goal}`}>
                {[1, 2, 3, 4, 5].map(i => <i key={i} className={i <= n ? 'lit' : ''} />)}
                {won ? '食物已拿到' : `食物 ${n}/5`}
              </span>
              {count > 0 && <small className="fq-redo">再練 {count} 題</small>}
            </span>
          </button>
        )
      })}
      <button className={`fq-stop fq-end ${done === lessons.length ? 'is-won' : ''}`} data-testid="finals-picnic" data-stop={END} data-state={stateOf(END)}
        onClick={() => (done === lessons.length ? onFinale() : toast(`再拿 ${lessons.length - done} 份食物，就能開野餐會！`, 'info'))}>
        <span className="fq-sign">{tag(END) && <em>{tag(END)}</em>}終點</span>
        <span className="fq-card">
          <Art name="ui-play-basket" alt="" className="fq-food" />
          <b>{PICNIC}</b>
          <small>已完成 {done} / {lessons.length} 站</small>
          {done === lessons.length ? <small className="fq-coverage">點一下，再看一次</small> :
            here === END && <small className="fq-coverage">{subject === 'zh' ? '國語走完了，換走數學！' : '數學走完了，換走國語！'}</small>}
        </span>
      </button>
      <div className={`fq-walker ${walking ? 'is-walking' : ''}`} ref={pet} style={at ? { left: at.x, top: at.y } : { visibility: 'hidden' }} data-testid="finals-walker" data-at={here} data-walking={walking ? 'true' : undefined}>
        <Companion pose="happy" size="100%" />
      </div>
    </section>
  )
}
