'use strict'
// Everything driven by scrolling. The charts register scenes, this file runs them.

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
document.documentElement.classList.toggle('calm', calm)

const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value))
const scenes = []

/** Calls update(progress) while a pinned section scrolls from its start (0) to its end (1). */
function scene(section, update) { scenes.push({ section, update }) }

let frame = 0
function requestFrame() { frame ||= requestAnimationFrame(onFrame) }

function onFrame() {
  frame = 0
  const height = innerHeight
  document.getElementById('dock').classList.toggle('hidden',
    scrollY < height * .5 || document.getElementById('content').hidden)
  if (calm) return
  for (const node of document.querySelectorAll('[data-speed]')) {
    // Measured on the parent, which does not move, so the offset cannot feed back into itself.
    const box = node.parentElement.getBoundingClientRect()
    if (box.bottom < -height || box.top > height * 2) continue
    node.style.translate = `0 ${((box.top + box.height / 2 - height / 2) * node.dataset.speed).toFixed(1)}px`
  }
  for (const { section, update } of scenes) {
    const box = section.getBoundingClientRect()
    if (box.bottom < -height || box.top > height * 2) continue
    update(clamp(-box.top / Math.max(1, box.height - height)))
  }
}

addEventListener('scroll', requestFrame, { passive: true })
addEventListener('resize', requestFrame)

/** Adds .in the first time an element becomes visible, then calls back. */
const observer = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue
    observer.unobserve(entry.target)
    entry.target.classList.add('in')
    entry.target.onreveal?.()
  }
}, { threshold: .15 })
function reveal(node, callback) {
  node.onreveal = callback
  observer.observe(node)
}

/** Runs step(0..1), eased, and returns a function that cancels it. */
function tween(duration, step) {
  if (calm) { step(1); return () => {} }
  const start = performance.now()
  let id = requestAnimationFrame(function tick(now) {
    const t = clamp((now - start) / duration)
    step(1 - (1 - t) ** 4)
    if (t < 1) id = requestAnimationFrame(tick)
  })
  return () => cancelAnimationFrame(id)
}

const counters = new WeakMap()
function countTo(node, value, format = v => v.toLocaleString('en')) {
  const previous = counters.get(node) || { value: 0, stop() {} }
  previous.stop()
  const state = { value: previous.value }
  counters.set(node, state)
  state.stop = tween(900, t => {
    state.value = previous.value + (value - previous.value) * t
    node.textContent = format(Math.round(state.value))
  })
}
