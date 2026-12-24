import { numeric, pick, type Task } from './question'

export const twoSteps: Task[] = [
  { group: 'chain-compare', ...numeric(
    '小平摺了 27 個紙船。小青比小平多摺 8 個，小華又比小青多摺 6 個。小華摺了幾個？', 41,
    '先算小青摺了幾個，27＋8＝35。小華比小青多 6 個，35＋6＝41。小華摺了 41 個紙船。',
  ) },
  { group: 'chain-compare', ...numeric(
    '紅繩長 54 公分。黃繩比紅繩短 9 公分，綠繩又比黃繩短 7 公分。綠繩長幾公分？', 38,
    '先算黃繩有多長，54－9＝45。綠繩再短 7 公分，45－7＝38。綠繩長 38 公分。',
  ) },
  { group: 'chain-compare', ...numeric(
    '小田有 36 枝色鉛筆。小方比小田少 8 枝，小貝比小方多 5 枝。小貝有幾枝色鉛筆？', 33,
    '先算小方有幾枝，36－8＝28。小貝比小方多 5 枝，28＋5＝33。小貝有 33 枝色鉛筆。',
  ) },
  { group: 'chain-compare', ...pick(
    '紅隊得了 48 分。黃隊比紅隊多 7 分，藍隊比黃隊少 9 分。要算藍隊得幾分，怎麼分兩步算？',
    '48＋7＝55，55－9＝46', '48－7＝41，41－9＝32', '48＋7＝55，55＋9＝64',
    '先算黃隊得幾分，48＋7＝55。藍隊比黃隊少 9 分，55－9＝46。藍隊得了 46 分。',
  ) },
  { group: 'original-total', ...numeric(
    '花店早上賣出 18 朵玫瑰，下午賣出 16 朵，還剩 9 朵。原來有幾朵玫瑰？', 43,
    '先算兩次共賣出幾朵，18＋16＝34。再加上剩下的，34＋9＝43。原來有 43 朵玫瑰。',
  ) },
  { group: 'original-total', ...numeric(
    '一包色紙，昨天用掉 24 張，今天用掉 17 張，還剩 19 張。這包色紙原來有幾張？', 60,
    '先算兩天共用掉幾張，24＋17＝41。再加上剩下的，41＋19＝60。原來有 60 張色紙。',
  ) },
  { group: 'original-total', ...numeric(
    '一盒雞蛋，做蛋糕用掉 6 顆，做布丁用掉 5 顆，還剩 9 顆。原來有幾顆雞蛋？', 20,
    '先算兩次共用掉幾顆，6＋5＝11。再加上剩下的，11＋9＝20。原來有 20 顆雞蛋。',
  ) },
  { group: 'original-total', ...pick(
    '水果攤上午賣出 32 顆橘子，下午賣出 15 顆，還剩 8 顆。要算原來有幾顆橘子，怎麼分兩步算？',
    '32＋15＝47，47＋8＝55', '32＋15＝47，47－8＝39', '32－15＝17，17＋8＝25',
    '先算兩次共賣出幾顆，32＋15＝47。再加上剩下的，47＋8＝55。原來有 55 顆橘子。',
  ) },
]

function multiples(a: number, left: number, right: number, count: boolean): Task {
  const direction = left > right ? '多' : '少'
  const large = Math.max(left, right)
  const small = Math.min(left, right)
  const gap = large - small
  if (count) return {
    group: 'multiple-count',
    ...numeric(`${a} × ${left} 和 ${a} × ${right} 比一比。${a} × ${left} ${direction}了幾個 ${a}？`, gap,
      `先比有幾個 ${a}。第一個算式有 ${left} 個，第二個有 ${right} 個。${large}－${small}＝${gap}。${a} × ${left} ${direction}了 ${gap} 個 ${a}。`),
  }
  return {
    group: 'multiple-value',
    ...numeric(`算出 ${a} 的 ${left} 倍和 ${a} 的 ${right} 倍。兩個答案相差多少？`, a * gap,
      `${a} 的 ${left} 倍是 ${a * left}，${a} 的 ${right} 倍是 ${a * right}。${a * large}－${a * small}＝${a * gap}。兩個答案相差 ${a * gap}。也可以先算相差幾個 ${a}。${large}－${small}＝${gap}，相差 ${gap} 個 ${a}。${a} × ${gap} ＝ ${a * gap}。`),
  }
}

function compareProduct(a: number, b: number, other: number): Task {
  const product = a * b
  const choices = ['比較小', '一樣大', '比較大']
  const answer = choices[1 + Math.sign(product - other)]
  const [wrong1, wrong2] = choices.filter(s => s !== answer)
  return { group: 'compare-product', ...pick(
    `${a} × ${b} 和 ${other} 比，${a} × ${b} 是比較大、比較小，還是一樣大？`, answer, wrong1, wrong2,
    `先算乘積，${a} × ${b} ＝ ${product}。` + (product === other
      ? `兩邊都是 ${product}，所以一樣大。`
      : `${product} ${product > other ? '大' : '小'}於 ${other}，所以乘積${answer}。`),
  ) }
}

export const compare7 = [
  multiples(2, 8, 3, true), multiples(5, 3, 7, true), multiples(8, 9, 6, true),
  multiples(4, 2, 8, false), multiples(8, 7, 5, false), multiples(5, 4, 9, false),
  compareProduct(4, 6, 23), compareProduct(2, 9, 18),
]
export const compare9 = [
  multiples(3, 4, 9, true), multiples(6, 8, 2, true), multiples(7, 3, 5, true),
  multiples(9, 7, 4, false), multiples(7, 2, 6, false), multiples(3, 8, 5, false),
  compareProduct(6, 7, 45), compareProduct(9, 6, 54),
]

export const clockPractice: Task[] = [
  { group: 'clock-unit', ...numeric('時鐘的長針（分針）走 1 小格，經過幾分鐘？', 1,
    '分針就是長針。長針走 1 小格，經過 1 分鐘。') },
  { group: 'clock-unit', ...numeric('時鐘的長針（分針）走 1 大格，經過幾分鐘？', 5,
    '分針走 1 小格是 1 分鐘。1 大格有 5 小格，所以經過 5 分鐘。') },
  { group: 'clock-unit', ...numeric('時鐘的短針（時針）走 1 大格，經過幾小時？', 1,
    '時針就是短針。短針從一個數字走到下一個數字是 1 大格，經過 1 小時。') },
  { group: 'minute-steps', ...numeric('長針（分針）走了 6 大格，經過幾分鐘？', 30,
    '每大格是 5 分鐘。算出 6 大格的時間，5 × 6 ＝ 30。經過 30 分鐘。') },
  { group: 'minute-steps', ...pick('從上午 9 時整開始，長針（分針）走了 8 大格。現在是上午幾時幾分？',
    '9 時 40 分', '9 時 8 分', '10 時 40 分',
    '每大格是 5 分鐘，5 × 8 ＝ 40。還沒走滿一圈，時針還沒到 10。現在是上午 9 時 40 分。') },
  { group: 'hour-shift', ...pick('現在是上午 7 時 20 分，3 小時後是上午幾時幾分？',
    '10 時 20 分', '4 時 20 分', '10 時 23 分',
    '往後數 3 小時，7＋3＝10。分針走了整整 3 圈，仍指在 20 分的位置。是上午 10 時 20 分。') },
  { group: 'hour-shift', ...pick('現在是下午 6 時 45 分，2 小時前是下午幾時幾分？',
    '4 時 45 分', '8 時 45 分', '4 時 43 分',
    '往回數 2 小時，6－2＝4。分鐘數不變，所以是下午 4 時 45 分。') },
  { group: 'hour-shift', ...numeric('畫畫課下午 2 時整開始，2 小時後下課。下午幾時下課？', 4,
    '從下午 2 時往後數 2 小時，2＋2＝4。下午 4 時下課。') },
]

export const weightUnits: Task[] = [
  { group: 'weight-unit', ...numeric('1 塊大積木和 4 塊小積木一樣重。2 塊大積木和幾塊小積木一樣重？', 8,
    '每塊大積木都能換成 4 塊小積木。算 2 份，4 × 2 ＝ 8。和 8 塊小積木一樣重。') },
  { group: 'weight-unit', ...numeric('1 顆大玻璃珠和 5 顆小玻璃珠一樣重。3 顆大玻璃珠和幾顆小玻璃珠一樣重？', 15,
    '每顆大玻璃珠和 5 顆小玻璃珠一樣重。算 3 份，5 × 3 ＝ 15。和 15 顆小玻璃珠一樣重。') },
  { group: 'weight-unit', ...numeric('1 個鉛筆盒和 6 塊橡皮擦一樣重。3 個鉛筆盒和幾塊橡皮擦一樣重？', 18,
    '每個鉛筆盒和 6 塊橡皮擦一樣重。算 3 份，6 × 3 ＝ 18。和 18 塊橡皮擦一樣重。') },
]
