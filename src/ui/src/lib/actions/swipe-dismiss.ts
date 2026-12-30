/**
 * Drag a bottom panel down to close it, like a native sheet. Touch only, so a
 * mouse on a wide screen is untouched. The panel follows the finger; letting
 * go past a third of its height (or with a quick flick) slides it away and
 * calls onclose, otherwise it springs back. A drag only starts when the
 * content under the finger is scrolled to the top, mostly vertical, and not on
 * an input, slider or anything marked data-no-swipe, so scrolling a list and
 * dragging a range still work.
 */
export interface SwipeDismissOptions {
  onclose: () => void
  /** Off on a wide screen, where the panel is a popover or dialog. */
  enabled?: boolean
}

const SKIP = 'input,textarea,select,[role="slider"],[data-no-swipe]'

function scrolledAway(from: Element | null, root: HTMLElement): boolean {
  for (let el = from; el && el !== root.parentElement; el = el.parentElement) {
    if (el instanceof HTMLElement && el.scrollTop > 0) return true
    if (el === root) break
  }
  return false
}

export function swipeDismiss(node: HTMLElement, options: SwipeDismissOptions) {
  let opts = options
  let startX = 0
  let startY = 0
  let startT = 0
  let dy = 0
  let state: 'idle' | 'pending' | 'dragging' = 'idle'

  function down(e: TouchEvent) {
    if (opts.enabled === false || e.touches.length !== 1) return
    const target = e.target as Element | null
    if (target?.closest(SKIP) || scrolledAway(target, node)) return
    startX = e.touches[0].clientX
    startY = e.touches[0].clientY
    startT = e.timeStamp
    dy = 0
    state = 'pending'
  }

  function move(e: TouchEvent) {
    if (state === 'idle') return
    const t = e.touches[0]
    const mx = t.clientX - startX
    dy = t.clientY - startY
    if (state === 'pending') {
      if (Math.abs(mx) > 8 && Math.abs(mx) > Math.abs(dy)) return void (state = 'idle')
      if (dy < -8) return void (state = 'idle') // scrolling up
      if (dy < 8) return
      state = 'dragging'
      node.style.transition = 'none'
    }
    e.preventDefault() // keep the page from scrolling under the drag
    node.style.transform = `translateY(${Math.max(0, dy)}px)`
  }

  function up(e: TouchEvent) {
    if (state !== 'dragging') return void (state = 'idle')
    state = 'idle'
    const h = node.getBoundingClientRect().height
    const speed = dy / Math.max(1, e.timeStamp - startT)
    node.style.transition = 'transform 200ms ease-out'
    if (dy > h / 3 || speed > 0.6) {
      node.style.transform = `translateY(${h + 24}px)`
      setTimeout(() => opts.onclose(), 180)
    } else {
      node.style.transform = ''
      setTimeout(() => (node.style.transition = ''), 200)
    }
  }

  function cancel() {
    if (state === 'dragging') {
      node.style.transition = 'transform 200ms ease-out'
      node.style.transform = ''
    }
    state = 'idle'
  }

  node.addEventListener('touchstart', down, { passive: true })
  node.addEventListener('touchmove', move, { passive: false })
  node.addEventListener('touchend', up)
  node.addEventListener('touchcancel', cancel)
  return {
    update(next: SwipeDismissOptions) {
      opts = next
    },
    destroy() {
      node.removeEventListener('touchstart', down)
      node.removeEventListener('touchmove', move)
      node.removeEventListener('touchend', up)
      node.removeEventListener('touchcancel', cancel)
    },
  }
}
