/** 裝置設定了「減少動態效果」：不飛、不走，直接到定位 */
export const calm = (): boolean => {
  try {
    return matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}
