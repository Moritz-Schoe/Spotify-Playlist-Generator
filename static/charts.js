'use strict'

const $ = id => document.getElementById(id)
const FAMILIES = {
  'german-hip-hop': 'German Hip-Hop', 'hip-hop': 'Hip-Hop', pop: 'Pop & Indie', electronic: 'Electronic',
  rock: 'Rock & Metal', soul: 'R&B, Soul & Funk', global: 'Latin, Afro & Reggae', more: 'Jazz, Classical & More',
  unknown: 'No genre on Spotify',
}
const color = family => `var(--${family})`
const number = value => value.toLocaleString('en')
const plural = (n, word) => `${number(n)} ${word}${n === 1 ? '' : 's'}`

// Song and artist names come from Spotify, so text is only ever set as textContent.
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag)
  const { style, data, ...rest } = props
  Object.assign(node, rest)
  Object.assign(node.dataset, data)
  for (const [key, value] of Object.entries(style || {})) node.style.setProperty(key, value)
  node.append(...children.filter(child => child !== null))
  return node
}
function svg(tag, attributes = {}, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value)
  node.append(...children)
  return node
}
const picture = (url, className) => url
  ? el('img', { src: url, alt: '', loading: 'lazy', className })
  : el('span', { className })

// --- tooltip -----------------------------------------------------------------

function showTip(x, y, value, title, rows = []) {
  const tip = $('tooltip')
  tip.replaceChildren(
    el('div', { className: 'tip-value', textContent: value }), el('div', { className: 'tip-title', textContent: title }),
    ...rows.map(([family, count]) => el('div', { className: 'tip-row', style: { '--c': color(family) } },
      el('i'), el('b', { textContent: number(count) }), el('span', { textContent: FAMILIES[family] }))))
  tip.hidden = false
  const left = x + 18 + tip.offsetWidth > innerWidth ? x - tip.offsetWidth - 18 : x + 18
  tip.style.left = `${Math.max(8, left)}px`
  tip.style.top = `${clamp(y - tip.offsetHeight / 2, 8, innerHeight - tip.offsetHeight - 8)}px`
}
const hideTip = () => { $('tooltip').hidden = true }
addEventListener('scroll', hideTip, { passive: true })

function tipOn(node, value, title) {
  node.onpointermove = event => showTip(event.clientX, event.clientY, value, title)
  node.onfocus = () => {
    if (!node.matches(':focus-visible')) return
    const box = node.getBoundingClientRect()
    showTip(box.right, box.top + box.height / 2, value, title)
  }
  node.onpointerleave = node.onblur = hideTip
}

/** Replaces children but keeps keyboard focus on the same item. */
function refill(box, nodes) {
  const key = box.contains(document.activeElement) ? document.activeElement.dataset.key : null
  box.replaceChildren(...nodes)
  if (key) box.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true })
}

// --- families ----------------------------------------------------------------

function drawFamilies(view, selected, onToggle) {
  const box = $('families')
  const total = view.families.reduce((sum, [, count]) => sum + count, 0)
  const max = Math.max(1, ...view.families.map(([, count]) => count))
  box.classList.toggle('has-selection', selected.size > 0)
  if (!box.children.length) {
    // Sorted by size once. Filtering keeps the order, so rows do not jump around.
    const order = [...view.families].sort((a, b) => (a[0] === 'unknown') - (b[0] === 'unknown') || b[1] - a[1])
    box.append(...order.map(([family]) => el('button', {
      type: 'button', className: 'family', data: { family }, style: { '--c': color(family) }, onclick: () => onToggle(family),
    }, el('span', { textContent: FAMILIES[family] }), el('span', { className: 'bar' }, el('i')),
    el('span', { className: 'number' }), el('span', { className: 'share' }))))
    reveal(box)
  }
  const counts = Object.fromEntries(view.families)
  for (const [index, row] of [...box.children].entries()) {
    const { family } = row.dataset
    const count = counts[family]
    row.ariaPressed = String(selected.has(family))
    row.querySelector('i').style.width = `${count / max * 100}%`
    row.querySelector('i').style.transitionDelay = box.classList.contains('in') ? '0s' : `${index * 70}ms`
    row.querySelector('.number').textContent = number(count)
    row.querySelector('.share').textContent = percent(count, total)
  }
}
function percent(part, total) {
  const share = total ? part / total * 100 : 0
  return share > 0 && share < 1 ? '<1%' : `${Math.round(share)}%`
}

// --- river -------------------------------------------------------------------

const river = { mode: 'songs', shape: null, stop() {}, hover: null, drag: null }

function drawRiver(view, range, onRange) {
  Object.assign(river, { data: view.river, range, onRange })
  const { quarters, series } = view.river
  const totals = quarters.map((_, i) => Object.values(series).reduce((sum, s) => sum + s[i], 0))
  river.totals = totals
  const max = river.mode === 'share' ? 1 : niceMax(Math.max(1, ...totals))
  // Each layer is a list of [bottom, top] in 0..1, so songs and shares can morph into each other.
  const base = totals.map(() => 0)
  const target = Object.keys(FAMILIES).map(family => quarters.map((_, i) => {
    const size = river.mode === 'share' ? (totals[i] ? series[family][i] / totals[i] : 0) : series[family][i] / max
    return [base[i], base[i] += size]
  }))
  river.max = max
  river.stop()
  const from = river.shape && river.shape[0].length === quarters.length ? river.shape : target.map(l => l.map(() => [0, 0]))
  river.stop = tween(700, t => {
    river.shape = target.map((layer, l) => layer.map(([low, high], i) => [
      from[l][i][0] + (low - from[l][i][0]) * t, from[l][i][1] + (high - from[l][i][1]) * t]))
    paintRiver()
  })
  drawRiverTable()
}

function niceMax(value) {
  const step = 10 ** Math.floor(Math.log10(value))
  return [1, 2, 3, 4, 5, 6, 8, 10].map(f => f * step).find(v => v >= value)
}

const MARGIN = { left: 40, right: 6, top: 12, bottom: 28 }
const riverX = index => MARGIN.left + index / Math.max(1, river.data.quarters.length - 1) * (river.width - MARGIN.left - MARGIN.right)
const riverIndex = x => Math.round(clamp((x - MARGIN.left) / (river.width - MARGIN.left - MARGIN.right)) * (river.data.quarters.length - 1))

/** Monotone curve: smooth, but never bulges above or below the data. */
function curve(points) {
  const n = points.length
  if (n < 2) return points.map(p => p.join()).join()
  const slope = [], tangent = []
  for (let i = 0; i < n - 1; i++) slope[i] = (points[i + 1][1] - points[i][1]) / (points[i + 1][0] - points[i][0])
  tangent[0] = slope[0]; tangent[n - 1] = slope[n - 2]
  for (let i = 1; i < n - 1; i++) tangent[i] = slope[i - 1] * slope[i] <= 0 ? 0 : 2 * slope[i - 1] * slope[i] / (slope[i - 1] + slope[i])
  let path = points[0].map(v => v.toFixed(1)).join()
  for (let i = 0; i < n - 1; i++) {
    const third = (points[i + 1][0] - points[i][0]) / 3
    path += `C${[points[i][0] + third, points[i][1] + tangent[i] * third, points[i + 1][0] - third,
      points[i + 1][1] - tangent[i + 1] * third, ...points[i + 1]].map(v => v.toFixed(1)).join()}`
  }
  return path
}

function paintRiver() {
  const box = $('river')
  river.width = box.clientWidth
  const height = box.clientHeight
  if (!river.width || !river.shape) return
  const y = v => height - MARGIN.bottom - v * (height - MARGIN.top - MARGIN.bottom)
  const { quarters } = river.data

  if (!river.svg) {
    river.marks = svg('g')
    river.axis = svg('g')
    river.overlay = svg('g')
    river.svg = svg('svg', { 'aria-hidden': 'true' }, river.axis, river.marks, river.overlay)
    river.paths = Object.keys(FAMILIES).map(family => svg('path', { fill: color(family) }))
    river.marks.append(...river.paths)
    box.append(river.svg)
  }
  river.shape.forEach((layer, l) => {
    const top = layer.map(([, v], i) => [riverX(i), y(v)])
    const bottom = layer.map(([v], i) => [riverX(i), y(v)]).reverse()
    river.paths[l].setAttribute('d', layer.length > 1 ? `M${curve(top)}L${curve(bottom)}Z` : '')
  })

  const years = quarters.flatMap((q, i) => q.endsWith('Q1') ? [[q.slice(0, 4), i]] : [])
  const every = Math.ceil(years.length * 46 / river.width)
  river.axis.replaceChildren(
    ...[0, .5, 1].flatMap(v => [
      svg('line', { class: 'grid-line', x1: MARGIN.left, x2: river.width - MARGIN.right, y1: y(v), y2: y(v) }),
      label(MARGIN.left - 8, y(v) + 4, river.mode === 'share' ? `${v * 100}%` : number(v * river.max), 'end')]),
    ...years.filter((_, i) => i % every === 0).map(([year, i]) => label(riverX(i), height - 8, year, 'middle')))
  paintRiverOverlay()
}
function label(x, y, text, anchor) {
  const node = svg('text', { class: 'axis', x, y, 'text-anchor': anchor })
  node.textContent = text
  return node
}

function paintRiverOverlay() {
  const height = $('river').clientHeight
  const { quarters } = river.data
  const nodes = []
  let span = river.drag
  if (!span && (river.range.from || river.range.to)) {
    span = [Math.max(0, quarters.indexOf(river.range.from)), river.range.to ? quarters.indexOf(river.range.to) : -1]
    if (span[1] < 0) span[1] = quarters.length - 1
  }
  if (span) {
    const [a, b] = [Math.min(...span), Math.max(...span)]
    nodes.push(svg('rect', { id: 'river-range', x: riverX(a) - 3, width: riverX(b) - riverX(a) + 6, y: MARGIN.top, height: height - MARGIN.top - MARGIN.bottom }))
  }
  if (river.hover !== null) {
    nodes.push(svg('line', { id: 'river-cursor', x1: riverX(river.hover), x2: riverX(river.hover), y1: MARGIN.top, y2: height - MARGIN.bottom }))
  }
  river.overlay.replaceChildren(...nodes)
}

function hoverRiver(index, y) {
  river.hover = index
  paintRiverOverlay()
  const [year, quarter] = river.data.quarters[index].split('-')
  // Same order as the stack, top to bottom.
  const rows = Object.keys(FAMILIES).reverse().map(f => [f, river.data.series[f][index]]).filter(([, n]) => n)
  const box = $('river').getBoundingClientRect()
  showTip(box.left + riverX(index), y ?? box.top + box.height / 2, plural(river.totals[index], 'song'), `${quarter} ${year}`, rows)
}

function setUpRiver() {
  const box = $('river')
  const at = event => riverIndex(event.clientX - box.getBoundingClientRect().left)
  const leave = () => { river.hover = null; hideTip(); if (river.data) paintRiverOverlay() }
  const pickYear = index => {
    const year = river.data.quarters[index].slice(0, 4)
    river.onRange(`${year}-Q1`, `${year}-Q4`)
  }
  box.onpointerdown = event => {
    if (event.button) return
    river.drag = [at(event), at(event)]
    if (event.pointerType === 'mouse') box.setPointerCapture(event.pointerId)
  }
  box.onpointermove = event => {
    if (river.drag) river.drag[1] = at(event)
    hoverRiver(at(event), event.clientY)
  }
  box.onpointerup = () => {
    if (!river.drag) return
    const [a, b] = river.drag.sort((x, y) => x - y)
    river.drag = null
    if (a === b) pickYear(a)
    else river.onRange(river.data.quarters[a], river.data.quarters[b])
  }
  box.onpointercancel = () => { river.drag = null; leave() }
  box.onpointerleave = () => { if (!river.drag) leave() }
  box.onblur = leave
  box.onkeydown = event => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (step) {
      event.preventDefault()
      hoverRiver(clamp((river.hover ?? (step > 0 ? -1 : river.data.quarters.length)) + step, 0, river.data.quarters.length - 1))
    } else if (event.key === 'Enter' && river.hover !== null) pickYear(river.hover)
  }
  new ResizeObserver(() => { if (river.data) paintRiver() }).observe(box)

  // Scrolling draws the river from left to right.
  scene($('river-scene'), progress => {
    if (!river.svg) return
    const drawn = clamp(progress / .7 + .04)
    river.marks.style.clipPath = drawn < 1 ? `inset(-20px ${(100 - drawn * 100).toFixed(2)}% -20px 0)` : 'none'
  })
}

function drawRiverTable() {
  const { quarters, series } = river.data
  const years = [...new Set(quarters.map(q => q.slice(0, 4)))]
  const sum = (family, year) => quarters.reduce((total, q, i) => total + (q.startsWith(year) ? series[family][i] : 0), 0)
  $('river-table').replaceChildren(el('table', {},
    el('thead', {}, el('tr', {}, el('th', { textContent: 'Family' }), ...years.map(y => el('th', { textContent: y })))),
    el('tbody', {}, ...Object.keys(FAMILIES).map(f => el('tr', {},
      el('th', { textContent: FAMILIES[f] }), ...years.map(y => el('td', { textContent: sum(f, y) })))))))
}

// --- eras --------------------------------------------------------------------

function drawEras(view, range, onYear) {
  const isSelected = year => range.from === `${year}-Q1` && range.to === `${year}-Q4`
  refill($('eras'), view.eras.map(era => {
    const image = era.image ? el('img', { src: era.image, alt: '' }) : null
    const card = el('button', {
      type: 'button', className: 'era', ariaPressed: String(isSelected(era.year)), data: { key: era.year },
      style: { '--c': color(era.family) }, onclick: () => onYear(era.year),
    }, image, el('span', { className: 'year', textContent: era.year }), el('span', { className: 'facts glass' },
      el('strong', { textContent: era.artist || '–' }),
      el('span', { textContent: `${era.artist_songs} of ${plural(era.songs, 'saved song')}` }),
      era.genre && era.genre_factor > 1
        ? el('span', { className: 'stood-out', textContent: `${era.genre_factor}× more ${era.genre} than usual` }) : null))
    return card
  }))
  sizeEras()
}
const erasOverflow = () => Math.max(0, $('eras').scrollWidth - $('eras').parentElement.clientWidth)
function sizeEras() {
  if (!calm) $('eras-scene').style.height = `${innerHeight + erasOverflow()}px`
  requestFrame()
}
function setUpEras() {
  scene($('eras-scene'), progress => {
    $('eras').style.translate = `${(-progress * erasOverflow()).toFixed(1)}px 0`
    for (const card of $('eras').children) {
      const image = card.querySelector('img')
      if (!image) continue
      const box = card.getBoundingClientRect()
      image.style.translate = `${(clamp((box.left + box.width / 2) / innerWidth, -.5, 1.5) - .5) * -12}% 0`
    }
  })
  // Tabbing to a card that is off screen scrolls the page to where it is shown.
  $('eras').addEventListener('focusin', event => {
    const box = event.target.getBoundingClientRect()
    if (calm || !event.target.matches(':focus-visible') || (box.left >= 0 && box.right <= innerWidth)) return
    scrollTo({ top: $('eras-scene').offsetTop + clamp(event.target.offsetLeft - 80, 0, erasOverflow()) })
  })
  addEventListener('resize', sizeEras)
}

// --- genre bubbles -----------------------------------------------------------

const bubbles = new Map()

function drawBubbles(view, selected, onToggle) {
  const box = $('bubbles')
  const width = box.clientWidth, height = box.clientHeight
  const shown = view.genres.slice(0, width < 700 ? 26 : 52)
  for (const genre of view.genres.slice(shown.length)) if (selected.has(genre[0])) shown.push(genre)
  const songs = shown.reduce((sum, [, count]) => sum + count, 0)
  const scale = Math.min(Math.sqrt(width * height * .54 / Math.PI / Math.max(1, songs)),
    Math.min(width, height) * .29 / Math.sqrt(Math.max(1, shown[0]?.[1] || 1)))
  box.classList.toggle('has-selection', selected.size > 0)

  // Each family gets a strip of the width that matches its share of the area.
  const home = {}
  let edge = 0
  for (const family of Object.keys(FAMILIES)) {
    const share = shown.reduce((sum, g) => sum + (g[2] === family ? g[1] : 0), 0) / Math.max(1, songs)
    home[family] = width * (edge + share / 2)
    edge += share
  }
  const nodes = shown.map(([genre, count, family], i) => {
    const r = Math.max(5, Math.sqrt(count) * scale)
    // A golden-angle spiral spreads the start positions evenly and gives the same layout every time.
    const angle = i * 2.4
    return { genre, count, family, r, home: home[family], x: home[family] + Math.cos(angle) * r, y: height / 2 + Math.sin(angle) * height * .3 }
  })
  settle(nodes, width, height)

  const wanted = new Set(shown.map(([genre]) => genre))
  for (const [genre, node] of bubbles) if (!wanted.has(genre)) { node.remove(); bubbles.delete(genre) }
  nodes.forEach(({ genre, count, family, r, x, y }, i) => {
    let node = bubbles.get(genre)
    if (!node) {
      node = el('button', { type: 'button', className: 'bubble', data: { key: genre } })
      bubbles.set(genre, node)
      box.append(node)
    }
    const longest = Math.max(...genre.split(/[\s-]/).map(word => word.length))
    const size = Math.min(r * .38, r * 1.5 / (longest * .58), 46)
    node.replaceChildren(...(size < 10 ? [] : [el('span', { textContent: genre })]),
      ...(size < 16 ? [] : [el('small', { textContent: number(count) })]))
    node.ariaLabel = `${genre}: ${plural(count, 'song')}`
    node.ariaPressed = String(selected.has(genre))
    const style = { '--c': color(family), '--x': `${(x - r).toFixed(1)}px`, '--y': `${(y - r).toFixed(1)}px`, '--i': i,
      width: `${(r * 2).toFixed(1)}px`, height: `${(r * 2).toFixed(1)}px`, 'font-size': `${Math.max(10, size).toFixed(1)}px` }
    for (const [key, value] of Object.entries(style)) node.style.setProperty(key, value)
    node.onclick = () => { hideTip(); onToggle(genre) }
    tipOn(node, plural(count, 'song'), `${genre}, ${FAMILIES[family]}`)
  })
  drawGenreList(view, selected, onToggle)
}

/** Pulls bubbles towards their family and pushes overlapping ones apart. */
function settle(nodes, width, height) {
  for (let step = 0; step < 260; step++) {
    const heat = (1 - step / 260) ** 1.5
    for (const node of nodes) {
      node.x += (node.home - node.x) * .05 * heat
      node.y += (height / 2 - node.y) * .035 * heat
    }
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i], b = nodes[j]
          const dx = b.x - a.x || .01, dy = b.y - a.y || .01
          const distance = Math.hypot(dx, dy), overlap = a.r + b.r + 4 - distance
          if (overlap <= 0) continue
          const share = b.r ** 2 / (a.r ** 2 + b.r ** 2) // small bubbles give way to big ones
          const ux = dx / distance * overlap * .7, uy = dy / distance * overlap * .7
          a.x -= ux * share; a.y -= uy * share
          b.x += ux * (1 - share); b.y += uy * (1 - share)
        }
      }
      for (const node of nodes) {
        node.x = clamp(node.x, node.r, Math.max(node.r, width - node.r))
        node.y = clamp(node.y, node.r, Math.max(node.r, height - node.r))
      }
    }
  }
}

function drawGenreList(view, selected, onToggle) {
  refill($('genre-list'), view.genres.map(([genre, count, family]) => el('button', {
    type: 'button', ariaPressed: String(selected.has(genre)), data: { key: genre }, style: { '--c': color(family) }, onclick: () => onToggle(genre),
  }, el('span', { className: 'dot' }), el('span', { textContent: genre }), el('b', { textContent: number(count) }))))
}

// --- artists -----------------------------------------------------------------

function drawArtists(view, selected, onToggle) {
  const [first, ...rest] = view.artists
  $('lead').hidden = !first
  if (first) {
    const [name, count, family, image] = first
    // Keep the photo element while the artist stays the same, so filtering does not make it flash.
    if ($('lead').dataset.artist !== name) {
      $('lead').dataset.artist = name
      $('lead').replaceChildren(
        el('div', { className: 'photo', data: { speed: '-0.16' } }, image ? el('img', { src: image, alt: '' }) : ''),
        el('button', { type: 'button', onclick: () => onToggle(name) },
          el('span', { className: 'caption glass' },
            el('span', { className: 'name', textContent: name }), el('span', { className: 'fact' }))))
    }
    $('lead').querySelector('.fact').textContent = `${view.uris.length === view.total ? 'Your most saved artist' : 'Most saved in this selection'}: ${plural(count, 'song')}, mostly ${FAMILIES[family]}`
    $('lead').querySelector('button').ariaPressed = String(selected.has(name))
  }
  refill($('artists'), rest.slice(0, 20).map(([name, count, , image], index) => {
    const row = el('button', { type: 'button', ariaPressed: String(selected.has(name)), data: { key: name }, onclick: () => onToggle(name) },
      el('span', { className: 'rank', textContent: index + 2 }), picture(image, 'thumb'),
      el('span', { className: 'ellipsis', textContent: name }), el('span', { className: 'number', textContent: number(count) }))
    if (selected.size && !selected.has(name)) row.style.opacity = .4
    return el('li', {}, row)
  }))
}

// --- release years -----------------------------------------------------------

function drawRelease(view, selected, onToggle) {
  const box = $('release')
  const families = Object.keys(FAMILIES)
  const parts = new Map(view.release)
  const counts = new Map(view.release.map(([year, split]) => [year, split.reduce((sum, n) => sum + n, 0)]))
  const years = [...counts.keys()]
  const max = Math.max(1, ...counts.values())
  box.classList.toggle('has-selection', selected.size > 0)
  const decades = []
  if (years.length) for (let d = Math.floor(years[0] / 10) * 10; d <= years.at(-1); d += 10) decades.push(d)
  refill(box, decades.map(decade => {
    const inside = Array.from({ length: 10 }, (_, i) => decade + i).filter(year => year <= new Date().getFullYear())
    const total = inside.reduce((sum, year) => sum + (counts.get(year) || 0), 0)
    const button = el('button', {
      type: 'button', className: 'decade', ariaPressed: String(selected.has(`${decade}s`)), ariaLabel: `${decade}s: ${plural(total, 'song')}`,
      data: { key: decade }, style: { flex: `${inside.length} 1 0` }, onclick: () => { hideTip(); onToggle(`${decade}s`) },
    })
    tipOn(button, plural(total, 'song'), `${decade}s`)
    button.onpointermove = null
    button.append(el('span', { className: 'years' }, ...inside.map(year => {
      const count = counts.get(year) || 0
      const slot = el('span', { className: 'slot' }, el('span', {
        className: 'stack', style: { height: `${count / max * 100}%`, 'min-height': count ? '3px' : '0' },
      }, ...families.flatMap((family, i) => parts.get(year)?.[i]
        ? [el('i', { style: { '--c': color(family), 'flex-grow': parts.get(year)[i] } })] : [])))
      slot.onpointermove = event => showTip(event.clientX, event.clientY, plural(count, 'song'), `Released ${year}`,
        families.map((family, i) => [family, parts.get(year)?.[i] || 0]).filter(([, n]) => n).reverse())
      return slot
    })), el('span', { className: 'label', textContent: decades.length > 6 ? `’${String(decade).slice(2)}s` : `${decade}s` }))
    return button
  }))
}

// --- hours -------------------------------------------------------------------

function drawDial(view) {
  const max = Math.max(...view.hours)
  const peak = max ? view.hours.indexOf(max) : -1
  const point = (angle, radius) => [200 + Math.sin(angle) * radius, 200 - Math.cos(angle) * radius]
  const wedge = (hour, inner, outer, gap) => {
    const a = (hour + gap) / 24 * 2 * Math.PI, b = (hour + 1 - gap) / 24 * 2 * Math.PI
    const [p, q, r, s] = [point(a, inner), point(a, outer), point(b, outer), point(b, inner)]
    return `M${p}L${q}A${outer} ${outer} 0 0 1 ${r}L${s}A${inner} ${inner} 0 0 0 ${p}Z`
  }
  const time = hour => `${String(hour).padStart(2, '0')}:00`
  const big = svg('text', { class: 'big', x: 200, y: 204 }), small = svg('text', { class: 'small', x: 200, y: 224 })
  const show = hour => {
    big.textContent = hour < 0 ? '–' : time(hour)
    small.textContent = hour < 0 ? 'no songs' : hour === peak ? `peak, ${plural(max, 'song')}` : plural(view.hours[hour], 'song')
  }
  show(peak)
  const bars = view.hours.map((count, hour) => {
    const group = svg('g', { class: hour === peak ? 'peak' : '', tabindex: 0, role: 'img', 'aria-label': `${time(hour)}: ${plural(count, 'song')}` },
      svg('path', { class: 'track', d: wedge(hour, 82, 166, .08) }),
      svg('path', { class: 'hour', d: wedge(hour, 82, 83 + (max ? count / max : 0) * 83, .08) }))
    group.onpointerenter = group.onfocus = () => show(hour)
    group.onpointerleave = group.onblur = () => show(peak)
    return group
  })
  const labels = [0, 6, 12, 18].map(hour => {
    const [x, y] = point(hour / 24 * 2 * Math.PI, 185)
    return label(x, y + 5, String(hour).padStart(2, '0'), 'middle')
  })
  $('dial').replaceChildren(svg('svg', { viewBox: '0 0 400 400' }, ...bars, ...labels, big, small))
}

function setUpCharts() {
  setUpRiver()
  setUpEras()
  reveal($('bubbles'))
}
