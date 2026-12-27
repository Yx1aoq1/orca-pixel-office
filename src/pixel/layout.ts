// 每个画布像素固定对应 2 × 2 CSS 像素，面板变矮时由页面滚动。
export const pixelScale = 2
export const wallHeight = 28

// Bot 每行 100 CSS px，最后一行下方另留 16 CSS px 网格。
export const hallStride = 50
export const hallFrame = { top: 1, height: hallStride * pixelScale - 1 }
export function hallHeight(rows: number) {
  return rows * hallStride + 8
}

// 断点按侧栏宽度判断，工位实际可用宽度另扣滚动条。
export function projectColumns(viewport: number) {
  return viewport < 320 ? 2 : viewport < 520 ? 3 : 4
}

export function deskCell(width: number, columns: number, index: number, hall: boolean) {
  const cell = width / columns
  const x = Math.floor(cell * (index + 0.5))
  const compact = !hall && cell < 64
  const span = Math.floor(cell * pixelScale - (hall ? 6 : compact ? 8 : 14))
  const left = hall ? Math.round(x * pixelScale - cell + 3) : Math.round(x * pixelScale - span / 2)
  return { x, span, left, compact }
}

// 绘制与黑猫寻路共用相对工位中心的尺寸。键盘中排也是猫爪的着地点。
export const deskHalf = 20
export const keyboard = { left: -6, top: 4, width: 13, height: 3 }
export function loungeLeft(width: number) {
  return Math.floor(width / 2) - 46
}

// 地毯最下沿为 y + 32，碗垫占 y + 42 至 46。两侧各留出可折返的通道。
export const minLoungeWidth = 92 + 2 * 13
export const loungeHeight = 49
export function bowls(width: number, y: number) {
  const center = loungeLeft(width) + 73
  return {
    mat: { x: center - 10, y: y + 42 },
    water: { x: center - 5, y: y + 39 },
    food: { x: center + 5, y: y + 39 }
  }
}

export const deskStride = 68
export function floorSize(rows: number, available: number, width = minLoungeWidth) {
  const desks = rows * deskStride + 1
  const viewport = Math.ceil(available / pixelScale)
  if (rows < 1 || width < minLoungeWidth) return { height: Math.max(desks, viewport), lounge: undefined }
  // 最后一排名牌下方常驻一条猫能直立通过的横道，空间不足时由页面滚动。
  const top = desks + 17
  const height = Math.max(top + loungeHeight, viewport)
  return { height, lounge: top + Math.floor((height - top - loungeHeight) * 0.6) }
}
