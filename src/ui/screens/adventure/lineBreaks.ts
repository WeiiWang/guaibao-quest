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
    const quoted = closing && END.includes(text[i - 1]) && /^[^的是這裡中，、。？！][^。？！]*？$/.test(rest)
    if (depth === 0 && rest && !CLOSE.includes(rest[0]) && (END.includes(c) || quoted)) {
      out.push(line)
      line = ''
    }
  }
  if (line) out.push(line)
  return out
}

/** 依逗號分成子句，版面放不下時優先在這裡換行。 */
export const clauses = (line: string): string[] => line.match(/[^，；]*[，；][」』）]*|[^，；]+$/g) ?? [line]

/** 前面有題目條件、最後才問問題時，回傳 true，最後一句要另外強調。 */
export const hasAsk = (lines: string[]): boolean => lines.length > 1 && lines.at(-1)!.endsWith('？')

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('zh-Hant', { granularity: 'word' }) : null
const BOPOMOFO = 'ㄅ-ㄩˊˇˋ˙'
/** 手機一行約 13 個字，不能換行的詞組要比這個短。 */
const LONGEST = 12

function glued(a: string, b: string): boolean {
  return CLOSE.includes(b[0]) || b === ' ' ||
    /[「『（]$/.test(a) ||
    // 算式、數字和單位
    /[＋－×＝:]\s*$/.test(a) || /^[＋－×＝:]/.test(b) || /\d\s*$/.test(a) ||
    // 填空格和前後的字、注音
    a.endsWith('□') || b.startsWith('□') && !a.endsWith('的') ||
    new RegExp(`[讀${BOPOMOFO}]$`).test(a) && new RegExp(`^[${BOPOMOFO}]`).test(b) ||
    /^[的了著嗎呢吧子們成]$/.test(b) || /^[每這那哪第幾兩]$/.test(a)
}

/** 斷成不該從中間換行的詞組。 */
export function words(text: string): string[] {
  const out: string[] = []
  // 短引號整組不拆，例如「每份數 × 份數」
  for (const part of text.split(/(「[^「」]{1,10}」)/).filter(Boolean)) {
    const quote = part.length > 1 && part.startsWith('「') && part.endsWith('」')
    const tokens = quote || !segmenter ? quote ? [part] : [...part] : Array.from(segmenter.segment(part), s => s.segment)
    for (const t of tokens) {
      const last = out.at(-1)
      if (last && last.length + t.length <= LONGEST && glued(last, t)) out[out.length - 1] = last + t
      else out.push(t)
    }
  }
  return out
}
