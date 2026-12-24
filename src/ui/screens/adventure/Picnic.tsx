import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../../db/db'
import { answered, schedule } from '../../../learning/finals/picnic'
import type { FinalsProgress } from '../../../learning/finals/round'
import './picnic.css'

export function Lamp() {
  return <svg className="pd-lamp" viewBox="0 0 60 72" aria-hidden>
    <g stroke="#773b22" strokeWidth="3.2" strokeLinejoin="round">
      <circle cx="30" cy="12" r="8" fill="none"/>
      <path fill="#ffb42e" d="M14 20h32l4 31-9 8H19l-9-8Z"/>
      <path fill="#fff2a8" d="M21 21h18l3 30H18Z"/>
      <path fill="#ef7341" d="M20 13h20l10 10H10Zm-3 40h26l6 9H11Z"/>
    </g>
    <path fill="#e87814" d="m30 27 3 7 7 3-7 3-3 8-3-8-7-3 7-3Z"/>
  </svg>
}

export function NightLights() {
  const count = useLiveQuery(async () => (await db.settings.get('main'))?.finals?.lights?.length ?? 0)
  return count ? <div className="pd-night" data-testid="picnic-night"><Lamp />亮了 {count} 個小燈</div> : null
}

export function PicnicCard({ today, progress, start, busy }: {
  today: string; progress: FinalsProgress; start: () => void; busy: boolean
}) {
  const { zh, math, note } = schedule(today)
  const parts = progress.picnics?.[today] ?? []
  const n = answered(parts)
  const lights = progress.lights?.length ?? 0
  const done = progress.lights?.includes(today)
  return <section className="pd-today" data-testid="picnic-card">
    <div className="pd-heading">
      <h2>今天的野餐</h2>
      <span><Lamp />{lights} 個小燈</span>
    </div>
    <b className="pd-note">{note}</b>
    {!!(zh + math) && <>
      <div className="pd-dots" aria-label={`今天做了 ${n} 題，共 10 題`}>
        {([zh, math]).map((count, i) => count ? <div key={i}>
          <b>{i ? '數學' : '國語'} {count} 題</b>
          <span aria-hidden>{Array.from({ length: count }, (_, k) =>
            <i key={k} className={k + (i ? zh : 0) < n ? 'lit' : ''} />)}</span>
        </div> : null)}
      </div>
      <button className="adv-btn primary" disabled={busy} onClick={start} data-testid="picnic-go">
        {done ? '今天完成了' : n ? `接著做 ${n}/10` : '出發'}
      </button>
    </>}
  </section>
}
