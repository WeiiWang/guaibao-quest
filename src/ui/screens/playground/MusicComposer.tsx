import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { repo } from '../../../db/repo'
import { clearSlot, emptyTune, nextSlot, placeNote, type Tune } from '../../../domain/compose'
import { NOTE_COLOR, type MusicNote } from '../../../domain/music'

// v8.6 小小作曲家：音樂會裡的「自己編一首歌」。
// 這裡只管歌本身（讀、填、清、存）與 8 個格子的畫面；發聲、閃鍵、寵物跳舞、播放都留在 Music.tsx，跟彈琴用同一套。
// 作曲不算自由彈的下數、不送禮物：玩完的計算完全不經過這裡。

/** 這個孩子的歌：進場讀一次，之後每改一格就存（只動 settings.musicComposition 這一欄） */
export function useComposition() {
  const [tune, setTune] = useState<Tune>(emptyTune)
  const [loaded, setLoaded] = useState(false)
  // 多指同一個 tick 裡連填兩格，不能等重畫：判斷都看 ref
  const tuneRef = useRef<Tune>(tune)
  // 讀檔失敗時不存：不然下一次敲鍵會用空的歌蓋掉原本存好的那首
  const canSave = useRef(false)

  useEffect(() => {
    let alive = true
    repo
      .getMusicComposition()
      .then((t) => {
        if (!alive) return
        tuneRef.current = t
        setTune(t)
        canSave.current = true
      })
      .catch(() => {
        /* 讀不到就從空的開始，這次編的不存（保住原本那首） */
      })
      .finally(() => {
        if (alive) setLoaded(true)
      })
    return () => {
      alive = false
    }
  }, [])

  const commit = useCallback((t: Tune) => {
    if (t === tuneRef.current) return
    tuneRef.current = t
    setTune(t)
    if (!canSave.current) return
    repo.saveMusicComposition(t).catch(() => {
      /* 存不進去也照樣能玩；下次改的時候會再存一次 */
    })
  }, [])

  /** 敲一個音：填進第一個空格；填滿了回 -1（照樣發聲，只是不寫進歌裡） */
  const place = useCallback(
    (note: MusicNote): number => {
      const r = placeNote(tuneRef.current, note)
      commit(r.tune)
      return r.at
    },
    [commit],
  )

  /** 點一格：填好的清掉 */
  const clear = useCallback((index: number) => commit(clearSlot(tuneRef.current, index)), [commit])

  return { tune, loaded, tuneRef, place, clear }
}

/** 8 個格子：填好的是那個音的顏色，下一個要填的那格有框，播放中的那格跳起來 */
export function ComposeSlots({ tune, playAt, onClear }: { tune: Tune; playAt: number; onClear: (i: number) => void }) {
  const next = nextSlot(tune)
  return (
    <div className="pg-mus-slots" role="group" aria-label="我的歌" data-testid="pg-mus-slots">
      {tune.map((note, i) => (
        <button
          key={i}
          type="button"
          className={`pg-mus-slot ${note ? 'is-filled' : ''} ${i === next && playAt < 0 ? 'is-next' : ''} ${i === playAt ? 'is-play' : ''}`}
          style={note ? ({ '--c': NOTE_COLOR[note] } as CSSProperties) : undefined}
          onClick={() => onClear(i)}
          aria-label={note ? `第 ${i + 1} 格，點一下拿掉` : `第 ${i + 1} 格，空的`}
          data-testid={`pg-mus-slot-${i}`}
          data-note={note ?? ''}
          data-play={i === playAt ? '1' : undefined}
        >
          {note && <NoteGlyph />}
        </button>
      ))}
    </div>
  )
}

const NoteGlyph = () => (
  <svg viewBox="0 0 40 48" width="62%" height="62%" aria-hidden>
    <ellipse cx="13" cy="39" rx="11" ry="8" fill="#fff" transform="rotate(-18 13 39)" />
    <path d="M22 37V6c6 5 14 6 14 16" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
  </svg>
)

/** 「自己編一首歌」按鈕：一本五線譜小本子和一枝鉛筆（不靠字） */
export const ComposeArt = () => (
  <svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden>
    <rect x="7" y="9" width="40" height="48" rx="6" fill="#fff" stroke="#c9b8e8" strokeWidth="3" />
    <path d="M13 22h28M13 29h28M13 36h28M13 43h28" stroke="#c9b8e8" strokeWidth="2" strokeLinecap="round" />
    <ellipse cx="20" cy="40" rx="5" ry="3.8" fill="#ef5350" transform="rotate(-18 20 40)" />
    <path d="M24.5 39V24" stroke="#ef5350" strokeWidth="3" strokeLinecap="round" />
    <ellipse cx="33" cy="33" rx="5" ry="3.8" fill="#3f9fe6" transform="rotate(-18 33 33)" />
    <path d="M37.5 32V17" stroke="#3f9fe6" strokeWidth="3" strokeLinecap="round" />
    <g transform="rotate(35 50 36)">
      <rect x="45" y="12" width="10" height="38" rx="2" fill="#f7c631" />
      <path d="M45 50l5 10 5-10z" fill="#f3d9b1" />
      <path d="M48.6 57.2l1.4 2.8 1.4-2.8z" fill="#5a4a3f" />
      <rect x="45" y="9" width="10" height="6" rx="2" fill="#f08aa6" />
    </g>
  </svg>
)

export const PlayArt = () => (
  <svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden>
    <path d="M22 14l30 18-30 18z" fill="#fff" stroke="#fff" strokeWidth="6" strokeLinejoin="round" />
  </svg>
)

export const StopArt = () => (
  <svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden>
    <rect x="18" y="18" width="28" height="28" rx="6" fill="#fff" />
  </svg>
)
