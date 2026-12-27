import { messages } from './shared/i18n'
import { preservePanel } from './panel/scroll'
import { floor } from './panel/floor'
import { panelLocale, panelTiming, reminders } from './panel/presentation'
import type { Seat, Studio } from './shared/protocol'

document.head.insertAdjacentHTML(
  'beforeend',
  `<style>
*{box-sizing:border-box}
html,dialog{overflow-anchor:none}
html{overflow-y:scroll;scrollbar-width:thin;scrollbar-color:#485274 #1b1f30}
body{margin:0;background:#1b1f30;color:#eff3ff;font:12px Menlo,monospace;color-scheme:dark}
button,input{color:inherit;font:inherit;border:0;background:none}
button{cursor:pointer}
button:disabled{opacity:.45;cursor:default}
button:focus-visible,input:focus-visible{outline:2px solid #73dcff}
header{position:sticky;top:0;z-index:2;background:#161726;display:flex;align-items:center;gap:6px;padding:3px 8px;border-bottom:2px solid #10121f}
input{min-width:0;width:100%;background:#0f101d;border:2px solid #414761;border-radius:4px;height:30px;padding:0 7px}
input::placeholder{color:#b1b6cc}
#count{color:#7de8cd;font-weight:bold;white-space:nowrap;font-size:11px;padding:0 2px}
[hidden]{display:none!important}
main{background:#151a2b}
canvas{display:block;image-rendering:pixelated}
.tier,.roomTitle{width:100%;display:flex;gap:6px;align-items:center;justify-content:space-between;padding:4px 9px;background:#101422;color:#98aff0;white-space:nowrap;font:bold 10px Menlo;letter-spacing:.7px}
div.tier{padding-block:2px}
.tier strong,.tier span{flex:none}.tier small{min-width:0}.tier span{font:10px Menlo;color:#bcc9df;letter-spacing:0}
.grid{position:relative}
.desk{position:absolute;display:flex;align-items:center;flex-direction:column;padding:0;border-radius:5px}
.desk.staff{height:115px}
.desk:hover,.lit{background:#79f6ff0d;box-shadow:inset 0 0 0 1px #7de8cd}
.talk{position:absolute;top:0;font:10px/14px Menlo,monospace;color:white;border:1px solid;background:#141a2e;padding:0 3px;border-radius:4px}
.aisle{position:absolute;inset:0;contain:strict;overflow:hidden;pointer-events:none;z-index:1}
.aisle .talk{transform:translateX(-50%);white-space:nowrap;border-color:#fde68a;color:#fff3ba}
.desk.depart{pointer-events:none;opacity:1}
.desk.depart .talk{color:#fef3ac;background:#13233d;border-color:#7dd3fc}
.talk.alert{color:#31132a;background:#ff829e;font-weight:bold;animation:pulse 1.5s steps(3) infinite}
@keyframes pulse{50%{transform:translateY(-2px)}}
.botLabel,.staffLabel{max-width:100%;display:flex;align-items:center;gap:3px;font:10px/14px Menlo;color:#deebff}
.botLabel{position:absolute;top:82px;background:#101629;padding:0 3px;border-radius:4px}
.staffLabel{position:absolute;top:86px;flex-direction:column;font-size:11px;gap:1px}
.staff.compact .staffLabel{font-size:10px}
html:lang(en) .staffLabel{font-size:10px}
html:lang(en) .staff.compact .staffLabel{font-size:9px;letter-spacing:-.15px}
.staff.compact .talk{font-size:9px;padding-inline:1px;letter-spacing:-.2px}
.desk span,strong,small,.roomTitle button{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}
b{display:inline-block;flex:none;border-radius:4px;font:bold 10px/13px Menlo;padding:1px 4px;color:#111529}

.stations{position:relative;padding:4px 7px 8px 33px;background:#171e33}
.stations:before{content:'';position:absolute;top:0;bottom:0;left:15px;width:2px;background:#525e7d}
.stop{display:flex;gap:8px;align-items:center;position:relative;width:100%;text-align:left;background:#232941;border:1px solid #354064;padding:2px 7px;border-radius:5px}
.stop+.stop{margin-top:4px}
.stop:hover,.chosen{border-color:var(--accent);background:#28334d}
.chosen{box-shadow:inset 3px 0 var(--accent)}
.stop:before{content:'';position:absolute;top:50%;transform:translateY(-50%);left:-22px;width:8px;height:8px;background:#fff;box-shadow:0 0 0 2px #171e33}
.stop.attention:before{background:#ff83a4;box-shadow:0 0 0 2px #171e33,0 0 7px #ff689988}
.stop canvas{border:2px solid var(--accent);flex:none}
.stop>div{min-width:0}
.stop strong,.stop small{display:block;line-height:14px}
.stop strong:before{content:'■ ';color:var(--accent)}
.stop small{white-space:normal;overflow-wrap:anywhere;color:#b6c5e4;font-size:10px}
.stop b{font-size:9px;margin-right:4px;line-height:11px}
.roomTitle{flex-wrap:wrap;font-size:11px;letter-spacing:0;gap:4px;padding:2px 4px}
.roomTitle strong{padding:3px 4px;border:1px solid;border-radius:4px}
.roomTitle button{flex-shrink:1;min-width:55px;padding:1px;font-size:10px;max-width:40%}
.wall{overflow:hidden;background:#292c43}
@media(min-width:520px) and (max-width:570px){.botLabel,.botLabel b{font-size:9px}}
@media(max-width:310px){header{gap:4px;padding-inline:5px}input{padding-inline:4px;font-size:11px}.botLabel,.botLabel b,.tier span,.roomTitle,.roomTitle button,.stop small{font-size:9px}div.tier{padding-inline:5px;letter-spacing:0}.stop{padding-inline:4px;gap:5px}.botLabel b{padding-inline:2px}}
#warning{color:#ffce88;text-align:center;background:#251e2c;line-height:22px}
dialog{position:fixed;inset:auto 0 9px;width:calc(100% - 18px);margin:auto;max-width:440px;max-height:80vh;border:2px solid #566183;border-radius:8px;background:#171b2c;color:#dee6ff;padding:14px;overflow-wrap:anywhere;line-height:1.6}
dialog::backdrop{background:#07091888}
h3{font-size:14px;margin:0 0 9px;color:#89eaff}
#toast{max-width:calc(100% - 24px);position:fixed;inset:auto 12px 12px auto;z-index:4;pointer-events:none;margin:0;padding:5px 9px;background:#101322;color:#fef08a;border:2px solid #f6d35b;box-shadow:0 0 0 2px #0b0d17,0 5px #070912bb;font:11px Menlo,monospace}
@media(prefers-reduced-motion:no-preference){#toast{animation:fade 1.8s both}}
@keyframes fade{90%{opacity:1}to{opacity:0}}
#bell{position:relative;flex:none;padding:4px 8px 0 0}
#bell span{position:absolute;top:-3px;right:0;color:#241322;background:#ff809d;border-radius:5px;min-width:13px;font:bold 10px/13px Menlo}
#notice{position:fixed;inset:46px 6px auto auto;max-height:65vh;width:calc(100% - 12px);padding:10px}
#notice div{display:flex;align-items:center;padding:6px 0;gap:6px;border-top:1px solid #343e5a}
#notice span{flex:1}
#notice button{background:#35405f;padding:4px 7px;border-radius:3px}
#notice h3 button{float:right;font-size:11px}
output{display:block;color:#ffdf99;font-size:12px;text-align:center}
output:not(:empty){position:sticky;bottom:0;margin-top:8px;padding:5px;background:#252c44}
</style>`
)
document.body.innerHTML = `<header><input type="search"><button id="count">● 0</button><button id="bell"><svg width="18" height="18" viewBox="0 0 9 9" aria-hidden="true"><path fill="#ffcd82" d="M4 0h1v1h2v1h1v4h1v1H0V6h1V2h1V1h2zM3 8h3v1H3z"/><path fill="#fff3cb" d="M2 2h1v3H2z"/></svg><span></span></button></header><div id="warning"></div><main></main><dialog id="notice"><h3><button></button></h3><article></article><output role="status"></output></dialog>`
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const input = $<HTMLInputElement>('input')
let state: Studio = { seats: [] }
let locale = panelLocale()
let t = messages[locale]
const office = floor($('main'), openDesk)
function layout() {
  office.layout(state, input.value, locale)
}
const toast = document.createElement('div')
toast.id = 'toast'
toast.hidden = true
toast.setAttribute('role', 'status')
toast.setAttribute('popover', 'manual')
document.body.append(toast)
let toastTimer: number | undefined
function hideToast() {
  if (toast.hidden) return
  clearTimeout(toastTimer)
  toast.hidePopover?.()
  toast.hidden = true
}
type Failure = 'noChat' | 'noTerminal' | 'noWorkspace'
let toastKey: Failure | undefined
function flash(message: Failure) {
  if (document.hidden || notice.open) return
  toastKey = message
  toast.textContent = t[message]
  toast.hidden = false
  toast.showPopover?.()
  for (const animation of toast.getAnimations()) animation.currentTime = 0
  clearTimeout(toastTimer)
  toastTimer = setTimeout(hideToast, 1800)
}
function focusTarget(seat: Seat, itemId?: string) {
  const chat = seat.role === 'Bot'
  return orca.plugin
    .request('focusTarget', {
      id: seat.id,
      terminal: !chat && !!seat.terminalId,
      chat,
      ...(itemId ? { itemId } : {})
    })
    .catch(() => false)
}
function failure(seat: Seat): Failure {
  return seat.role === 'Bot' ? 'noChat' : seat.terminalId ? 'noTerminal' : 'noWorkspace'
}
async function openDesk(seat: Seat) {
  const ok = await focusTarget(seat)
  if (!ok) flash(failure(seat))
}
const notice = $<HTMLDialogElement>('#notice')
const heading = notice.querySelector('h3')!.appendChild(document.createElement('span'))
const output = notice.querySelector('output')!
let feedback: Failure | 'opening' | 'chatOpened' | 'tasksOpened' | 'workspaceOpened' | 'jumped' | undefined
function showFeedback(key?: typeof feedback) {
  feedback = key
  output.textContent = key ? t[key] : ''
}
function translate(language: typeof locale) {
  locale = language
  t = messages[locale]
  document.documentElement.lang = locale
  input.placeholder = '⌕ ' + t.search
  input.setAttribute('aria-label', t.search)
  $('#count').title = t.count
  $('#notice button').textContent = t.close
  $('#notice button').setAttribute('aria-label', t.close)
  if (toastKey) toast.textContent = t[toastKey]
  showFeedback(feedback)
}

$('#bell').onclick = () => {
  hideToast()
  preservePanel(() => notice.showModal())
}
$('#notice button').onclick = () => preservePanel(() => notice.close())
function updateNotice() {
  const items = reminders(state.seats)
  const bell = $('#bell')
  const summary = items.length ? t.bell : t.clear
  bell.title = summary
  bell.setAttribute('aria-label', items.length ? summary + ' · ' + items.length : summary)
  $('#bell span').hidden = !items.length
  heading.textContent = summary
  notice.setAttribute('aria-label', summary)
  $('#bell span').textContent = String(items.length)

  const article = $('article')
  items.forEach(({ seat, title, itemId }, index) => {
    const row = article.children[index] ?? article.appendChild(document.createElement('div'))
    const text = row.querySelector('span') ?? row.appendChild(document.createElement('span'))
    const label = (seat.role === 'Bot' ? seat.name : t.status[seat.state]) + ' · ' + title
    if (text.textContent !== label) text.textContent = label
    const jump = row.querySelector('button') ?? row.appendChild(document.createElement('button'))
    jump.textContent = t.jump
    jump.onclick = () => navigateNotice(seat, itemId)
  })
  while (article.childElementCount > items.length) article.lastElementChild!.remove()
}
let drawing: number | undefined
let poll: number | undefined
let interval = 0
function planRefresh() {
  const { delay, draw } = panelTiming(state, document.hidden)
  if (draw && drawing === undefined) drawing = setInterval(office.draw, 150)
  if (!draw) {
    clearInterval(drawing)
    drawing = undefined
  }
  if (interval === delay) return
  clearInterval(poll)
  interval = delay
  if (delay) poll = setInterval(refresh, delay)
}
let pendingLayout = false
function render(next: Studio) {
  requestFailed = false
  preservePanel(() => applySnapshot(next))
}
let requestFailed = false
let initialized = false
let latestRevision = -1
function applySnapshot(next: Studio) {
  // 刷新响应可能晚于更新的事件推送。
  if (next.revision !== undefined) {
    if (next.revision < latestRevision) return
    latestRevision = next.revision
  }
  const language = panelLocale(next.language)
  const changed =
    !initialized || language !== locale || JSON.stringify(state.seats) !== JSON.stringify(next.seats)
  if (language !== locale) translate(language)
  initialized = true
  state = next
  const count = state.seats.filter((s) => s.state === 'working').length
  $('#count').textContent = '● ' + count
  $('#count').setAttribute('aria-label', count + ' · ' + t.count)
  const warning = state.warning?.replace('Host', t.host).replace('Bot CLI', t.cli)
  $('#warning').textContent = warning ? warning + ' · ' + t.partial : ''
  if (changed && document.hidden) pendingLayout = true
  if ((changed || pendingLayout) && !document.hidden) {
    pendingLayout = false
    layout()
    updateNotice()
  } else office.refreshTip(state, locale)
  planRefresh()
}
function error() {
  requestFailed = true
  $('#warning').textContent = t.retry
  planRefresh()
}
async function navigateNotice(seat: Seat, itemId?: string) {
  if (output.textContent) return
  const operation = String(performance.now())
  output.dataset.operation = operation
  showFeedback('opening')
  const ok = await focusTarget(seat, itemId)
  if (!notice.open || output.dataset.operation !== operation) return
  showFeedback(
    !ok ? failure(seat)
      : ok === 'chat' ? 'chatOpened'
      : ok === 'tasks' ? 'tasksOpened'
      : seat.role === 'Bot' ? 'workspaceOpened' : 'jumped'
  )
  setTimeout(() => {
    if (output.dataset.operation !== operation) return
    showFeedback()
    if (!ok || !notice.open) return
    preservePanel(() => notice.close())
  }, 1500)
}
notice.onclose = () => {
  delete output.dataset.operation
  showFeedback()
}
input.oninput = layout
let frame = 0
window.onresize = () => {
  if (frame) return
  frame = requestAnimationFrame(() => {
    frame = 0
    if (document.hidden) pendingLayout = true
    else layout()
  })
}

function refreshLanguage() {
  if (initialized) preservePanel(() => applySnapshot(state))
  else {
    translate(panelLocale())
    $('main').textContent = t.connecting
    updateNotice()
  }
  if (requestFailed) $('#warning').textContent = t.retry
}
refreshLanguage()
window.addEventListener('languagechange', refreshLanguage)
orca.plugin.on('studio', render)
function refresh() {
  if (!document.hidden) orca.plugin.request('refresh').then(render, error)
}
let resume: number | undefined
function wake() {
  clearTimeout(resume)
  if (!document.hidden) resume = setTimeout(refresh, 300)
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hideToast()
    office.hide()
    pendingLayout = true
  }
  if (!document.hidden && pendingLayout) render(state)
  else planRefresh()
  wake()
})
window.addEventListener('focus', wake)
$('#count').onclick = refresh
orca.plugin.request('getState').then(render, error)
