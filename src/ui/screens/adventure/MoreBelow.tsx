import { useLayoutEffect, useRef, useState } from 'react'

/** 用與底部按鈕的實際距離判斷，包含字型載入、直橫向切換和手動捲動。 */
export function MoreBelow() {
  const ref = useRef<HTMLButtonElement>(null)
  const [position, setPosition] = useState<'above' | 'side' | null>(null)
  useLayoutEffect(() => {
    const foot = ref.current!.parentElement!
    const content = foot.parentElement!.querySelector<HTMLElement>('.fq-explain')!
    const update = () => {
      const { top, right } = foot.getBoundingClientRect()
      const box = content.getBoundingClientRect()
      if (window.innerWidth > 620 || box.bottom <= top + 1) return setPosition(null)
      // 右上角有文字或唸解法按鈕時，退到下一題旁的留白，不擋閱讀和觸控。
      const overlaps = (r: DOMRect) => r.top < top && r.bottom > top - 44 && r.right > right - 44
      if (box.top > top - 44 || [...content.querySelectorAll('button')].some(b => overlaps(b.getBoundingClientRect()))) {
        return setPosition('side')
      }
      const range = document.createRange()
      const text = document.createTreeWalker(content, NodeFilter.SHOW_TEXT)
      while (text.nextNode()) {
        range.selectNodeContents(text.currentNode)
        if (Array.from(range.getClientRects()).some(overlaps)) return setPosition('side')
      }
      setPosition('above')
    }
    const observer = new ResizeObserver(update)
    observer.observe(foot.closest('.fq-quiz')!)
    observer.observe(content)
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update)
    update()
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update)
    }
  }, [])
  return <button ref={ref} className="fq-more" hidden={!position} data-place={position} aria-label="往下看解法"
    onClick={() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })}>
    <svg viewBox="0 0 28 28" width="28" height="28" aria-hidden>
      <path d="M14 5v17m-8-8 8 8 8-8" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  </button>
}
