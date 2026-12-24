// 期末題目的顯示分行。只決定「在哪裡換行」，不增減任何字：所有段落接回來要和原文一字不差。

const END = '。？！'
const CLOSE = '，。？！、；：」』）…'

/** 依句號、問號、驚嘆號分句。引號裡的句子不拆，例如：從「他來了。」開始。 */
export function sentences(text: string): string[] {
  const out: string[] = []
  let line = ''
  let depth = 0
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    const rest = text.slice(i + 1)
    line += c
    if ('「『'.includes(c)) depth++
    const closing = '」』'.includes(c)
    if (closing) depth = Math.max(0, depth - 1)
    // 引文說完整句話，後面另外問一個問題：「我早早出門。」目的是什麼？
    const quoted = closing && END.includes(text[i - 1]) && /^[^的是裡中，、。？！][^。？！]*？$/.test(rest)
    // 填空的句子自己一行，問句放下一行：「把手□出去」該填哪個字？
    const gap = closing && line.includes('□') && /^([該要]填哪個|哪個詞)/.test(rest)
    if (depth === 0 && rest && !CLOSE.includes(rest[0]) && (END.includes(c) || quoted || gap)) {
      out.push(line)
      line = ''
    }
  }
  if (line) out.push(line)
  return out
}

/** 依逗號分成子句，版面放不下時優先在這裡換行。 */
export const clauses = (line: string): string[] => line.match(/[^，；]*[，；][」』）]*|[^，；]+$/g) ?? [line]

/** 前面有題目條件時，從第幾句開始是在問問題，要另外強調（包含問句後面的作答指示）。沒有就是 -1。 */
export function askFrom(lines: string[]): number {
  const at = lines.findLastIndex(l => l.endsWith('？'))
  return at > 0 ? at : -1
}

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('zh-Hant', { granularity: 'word' }) : null
const BOPOMOFO = 'ㄅ-ㄩˊˇˋ˙'
/** 手機一行約 13 個字，不能換行的詞組要比這個短。 */
const LONGEST = 12
/** 填空格子比一個字寬，用三個字算。 */
const size = (s: string) => s.length + (s.includes('□') ? 2 : 0)

function glued(a: string, b: string): boolean {
  return CLOSE.includes(b[0]) || b === ' ' ||
    /[「『（]$/.test(a) ||
    // 算式、數字和單位
    /[＋－×＝:]\s*$/.test(a) || /^[＋－×＝:]/.test(b) || /\d\s*$/.test(a) ||
    // 「幾個 2」「9 時 40 分」
    /([幾\d] ?個|\d 時) $/.test(a) && /^\d/.test(b) ||
    // 小恩、紅繩、二隊、1 大格
    /(^|\d |每)[小大紅黃綠藍白黑甲乙空一二三]$/.test(a) && b.length === 1 ||
    // 填空格和前後的字、注音
    a.endsWith('□') || b.startsWith('□') && !a.endsWith('的') ||
    new RegExp(`[讀${BOPOMOFO}]$`).test(a) && new RegExp(`^[${BOPOMOFO}]`).test(b) ||
    /^[的了著嗎呢吧子們成]$/.test(b) || /^[每這那哪第幾兩]$/.test(a)
}

/** 斷成不該從中間換行的詞組。 */
export function words(text: string): string[] {
  const out: string[] = []
  // 短引號整組不拆，例如「每份數 × 份數」
  // 先照逗號切開，不然「75，90」會被斷詞當成同一個數字，害後面的算式從中間斷開
  for (const part of text.split(/(「[^「」]{1,10}」)/).flatMap(p => p.startsWith('「') ? [p] : clauses(p)).filter(Boolean)) {
    const quote = /^「[^「」]{1,10}」$/.test(part) && size(part) <= LONGEST
    const tokens = quote || !segmenter ? quote ? [part] : [...part] : Array.from(segmenter.segment(part), s => s.segment)
    for (const t of tokens) {
      const last = out.at(-1)
      if (last && size(last + t) <= LONGEST && glued(last, t)) out[out.length - 1] = last + t
      else out.push(t)
    }
  }
  return out
}
