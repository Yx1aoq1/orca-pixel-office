import { assert } from 'orca/testing'

type TestEvent = { type: string; target?: FakeElement; key?: string }

class FakeElement {
  tagName: string
  children: FakeElement[] = []
  parent?: FakeElement
  attributes = new Map<string, string>()
  listeners = new Map<string, (event: TestEvent) => void>()
  properties = new Map<string, string>()
  style = { left: '', top: '', setProperty: (name: string, value: string) => this.properties.set(name, value) }
  dataset: Record<string, string> = {}
  textContent = ''
  value = ''
  hidden = false
  disabled = false
  open = false
  width = 0
  height = 0
  scrollTop = 0
  clientWidth = 328
  clientHeight = 600
  clientLeft = 2
  offsetWidth = 296
  rect = { top: 0, bottom: 600, left: 0, width: 320, height: 600 }
  scrollHeight = 600
  id = ''
  className = ''
  onclick: (() => void) | null = null
  oninput: (() => void) | null = null
  onclose: (() => void) | null = null
  oncancel: (() => void) | null = null
  classList = {
    add: (name: string) => this.classList.toggle(name, true),
    toggle: (name: string, force: boolean) => {
      const classes = new Set(this.className.split(' ').filter(Boolean))
      if (force) classes.add(name)
      else classes.delete(name)
      this.className = [...classes].join(' ')
    }
  }
  constructor(tag: string) {
    this.tagName = tag.toUpperCase()
  }
  private markup = ''
  get innerHTML() {
    return this.markup
  }
  // 解析 Tooltip 使用的静态嵌套元素。面板骨架由下方的测试夹具提供。
  set innerHTML(html: string) {
    this.markup = html
    if (this.tagName !== 'DIV') return
    const parents: FakeElement[] = [this]
    for (const [, closing, tag, className] of html.matchAll(/<(\/?)(\w+)(?: class="([^"]*)")?>/g)) {
      if (closing) {
        parents.pop()
        continue
      }
      const node = parents.at(-1)!.appendChild(new FakeElement(tag))
      node.className = className ?? ''
      parents.push(node)
    }
  }
  get isConnected(): boolean {
    return this.tagName === 'BODY' || !!this.parent?.isConnected
  }
  set title(value: string) {
    this.setAttribute('title', value)
  }
  get childElementCount() {
    return this.children.length
  }
  get lastElementChild(): FakeElement | null {
    return this.children.at(-1) ?? null
  }
  get nextElementSibling(): FakeElement | null {
    return this.parent?.children[this.parent.children.indexOf(this) + 1] ?? null
  }
  append(...nodes: FakeElement[]) {
    for (const node of nodes) this.insertBefore(node, null)
  }
  appendChild(node: FakeElement) {
    this.append(node)
    return node
  }
  insertBefore(node: FakeElement, anchor: FakeElement | null) {
    node.remove()
    node.parent = this
    const index = anchor ? this.children.indexOf(anchor) : this.children.length
    this.children.splice(index, 0, node)
  }
  replaceChildren(...nodes: FakeElement[]) {
    for (const node of [...this.children]) node.remove()
    this.append(...nodes.flatMap((node) => node.tagName === 'FRAGMENT' ? node.children : [node]))
  }
  insertAdjacentHTML() {}
  setAttribute(k: string, v: string) {
    this.attributes.set(k, v)
    if (k === 'id') this.id = v
  }
  getAttribute(k: string) {
    return this.attributes.get(k) ?? null
  }
  removeAttribute(k: string) {
    this.attributes.delete(k)
  }
  hasAttribute(k: string) {
    return this.attributes.has(k)
  }
  toggleAttribute(k: string, force: boolean) {
    if (force) this.setAttribute(k, '')
    else this.removeAttribute(k)
  }
  getBoundingClientRect() {
    return this.rect
  }
  getAnimations() {
    return []
  }
  showModal() {
    this.open = true
  }
  close() {
    this.open = false
  }
  remove() {
    if (!this.parent) return
    this.parent.children.splice(this.parent.children.indexOf(this), 1)
    this.parent = undefined
  }
  addEventListener(name: string, listener: (event: TestEvent) => void) {
    this.listeners.set(name, listener)
  }
  fire(type: string) {
    const ancestry: FakeElement[] = [this]
    for (let node = this.parent; node; node = node.parent) ancestry.unshift(node)
    for (const node of ancestry) node.listeners.get(type)?.({ type, target: this })
    if (type === 'click' && !this.disabled) this.onclick?.()
  }
  getContext() {
    return {
      canvas: this,
      imageSmoothingEnabled: false,
      save() {},
      restore() {},
      translate() {},
      scale() {},
      fillRect() {},
      clearRect() {},
      fillStyle: '',
      globalAlpha: 1
    }
  }
  matches(selector: string): boolean {
    if (selector === '.desk:enabled') return !this.disabled && this.matches('.desk')
    if (selector === 'dialog[open]') return this.tagName === 'DIALOG' && this.open
    if (selector.startsWith('.')) return this.className.split(' ').includes(selector.slice(1))
    if (selector.startsWith('#')) return this.id === selector.slice(1)
    return this.tagName === selector.toUpperCase()
  }
  querySelector(sel: string): FakeElement | null {
    return this.querySelectorAll(sel)[0] ?? null
  }
  querySelectorAll(sel: string): FakeElement[] {
    if (!sel.startsWith(':scope > ') && sel.includes(' ') && !sel.includes(',')) {
      const [parent, child] = sel.split(' ')
      return this.querySelectorAll(parent).flatMap((node) => node.querySelectorAll(child))
    }
    const selectors = sel.split(', ')
    return this.children.flatMap((child) => [
      ...(selectors.some((selector) => child.matches(selector.replace(/^:scope > /, ''))) ? [child] : []),
      ...(sel.startsWith(':scope > ') ? [] : child.querySelectorAll(sel))
    ])
  }
}

class FakeCanvas extends FakeElement {}

export function panelHarness(plugin?: object) {
  const g = globalThis as Record<string, unknown>
  const scheduled = new Map<number, () => void>()
  let nextTimer = 0
  const schedule = (run: () => void) => {
    scheduled.set(++nextTimer, run)
    return nextTimer
  }
  const cancel = (id: number) => scheduled.delete(id)
  const head = new FakeElement('head')
  const body = new FakeElement('body')
  const ids = new Map<string, FakeElement>()
  for (const id of ['count', 'bell', 'warning', 'notice']) {
    const el = new FakeElement(id === 'notice' ? 'dialog' : 'button')
    el.id = id
    ids.set(id, el)
    body.append(el)
  }
  const tags = new Map<string, FakeElement>()
  for (const tag of ['input', 'main', 'article', 'output']) {
    const el = new FakeElement(tag)
    tags.set(tag, el)
    body.appendChild(el)
  }
  const noticeHeading = new FakeElement('h3')
  noticeHeading.appendChild(new FakeElement('button')).textContent = '关闭'
  ids.get('notice')!.append(noticeHeading, tags.get('article')!, tags.get('output')!)
  const bellSpan = new FakeElement('span')
  ids.get('bell')!.appendChild(bellSpan)
  const documentEvents = new Map<string, (event: TestEvent) => void>()
  const windowEvents = new Map<string, (event: TestEvent) => void>()
  const events = (target: typeof documentEvents) => (name: string, fn: (event: TestEvent) => void) => target.set(name, fn)
  const doc = {
    head,
    body,
    hidden: false,
    documentElement: body,
    scrollingElement: body,
    createElement: (tag: string) => tag === 'canvas' ? new FakeCanvas(tag) : new FakeElement(tag),
    createDocumentFragment: () => new FakeElement('fragment'),
    addEventListener: events(documentEvents),
    querySelector(sel: string) {
      if (sel === '#bell span') return bellSpan
      if (sel.startsWith('#')) return ids.get(sel.slice(1)) ?? body.querySelector(sel)
      return tags.get(sel) ?? body.querySelector(sel)
    },
    querySelectorAll: (selector: string) => body.querySelectorAll(selector)
  }

  const window = { scrollY: 0, scrollTo() {}, addEventListener: events(windowEvents), onresize: null }
  const globals = {
    document: doc,
    innerWidth: 340,
    innerHeight: 800,
    window,
    HTMLButtonElement: FakeElement,
    HTMLCanvasElement: FakeCanvas,
    setTimeout: schedule,
    clearTimeout: cancel,
    setInterval: schedule,
    clearInterval: cancel,
    requestAnimationFrame: schedule,
    cancelAnimationFrame: cancel,
    orca: { locale: (plugin as { locale?: string } | undefined)?.locale, plugin }
  }
  const previous = Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(g, key)] as const)
  function install() {
    Object.assign(g, globals)
  }
  async function mount() {
    install()
    await import('../panel')
    await Promise.resolve()
  }
  function cleanup() {
    try {
      doc.hidden = true
      documentEvents.get('visibilitychange')?.({ type: 'visibilitychange' })
      assert.equal(scheduled.size, 0)
    } finally {
      scheduled.clear()
      documentEvents.clear()
      windowEvents.clear()
      for (const [key, descriptor] of previous) {
        if (descriptor) Object.defineProperty(g, key, descriptor)
        else delete g[key]
      }
    }
  }
  return { doc, window, windowEvents, documentEvents, tags, ids, scheduled, install, mount, cleanup }
}
