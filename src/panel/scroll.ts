type ScrollPort = Pick<Element, 'scrollTop' | 'scrollHeight' | 'clientHeight'>

// 在同一同步更新内恢复，避免异步回调把用户刚滚动的位置改回去。
export function keepScroll(ports: ScrollPort[], update: () => void) {
  const before = ports.map((port) => port.scrollTop)
  try {
    update()
  } finally {
    ports.forEach((port, i) => {
      if (!before[i] && !port.scrollTop) return
      const top = Math.max(0, Math.min(before[i], port.scrollHeight - port.clientHeight))
      if (port.scrollTop !== top) port.scrollTop = top
    })
  }
}

export function preservePanel(update: () => void) {
  const page = document.scrollingElement ?? document.documentElement
  keepScroll([page, ...Array.from(document.querySelectorAll('dialog[open]'))], update)
}
