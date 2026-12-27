'use strict'

const PAGE = 60
const DIMENSIONS = ['family', 'genre', 'artist', 'decade']
const filters = Object.fromEntries(DIMENSIONS.map(d => [d, new Set()]))
const range = { from: '', to: '' }
const unchecked = new Set()
let status = {}
let view = null
let limit = PAGE
let latestRequest = 0

function showError(message) {
  $('error').textContent = message || ''
  $('error').hidden = !message
}

async function api(path, body) {
  const options = body && {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }
  let response
  try {
    response = await fetch(path, options)
  } catch {
    throw new Error('The app is not running any more. Start it again in the terminal.')
  }
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`)
  return data
}

// --- status and sync ---------------------------------------------------------

function renderStatus() {
  const { sync } = status
  $('demo').hidden = !status.demo
  $('login').hidden = status.logged_in
  $('sync').hidden = status.demo || !status.logged_in
  $('sync').disabled = sync.running
  let notice = ''
  if (sync.running) notice = sync.total ? `${sync.step}: ${number(sync.done)} of ${number(sync.total)}` : `${sync.step}…`
  else if (status.genres_available === false) notice = 'Spotify sent no genres for your artists'
  else if (status.synced_at) notice = `Synced ${new Date(status.synced_at).toLocaleDateString('en', { day: 'numeric', month: 'long' })}`
  else if (!status.demo) notice = status.logged_in ? 'Sync your library to get started' : ''
  $('notice').textContent = notice
}

async function refreshStatus() {
  const wasRunning = status.sync?.running
  status = await api('/api/status')
  renderStatus()
  if (status.sync.running) setTimeout(() => refreshStatus().catch(e => showError(e.message)), 700)
  else if (wasRunning) {
    showError(status.sync.error)
    $('wall').replaceChildren()
    await loadSongs()
  }
}

$('sync').onclick = async () => {
  showError()
  try {
    status.sync = await api('/api/sync', {})
    await refreshStatus()
  } catch (error) { showError(error.message) }
}

// --- loading and rendering ---------------------------------------------------

async function loadSongs() {
  const request = ++latestRequest
  const params = new URLSearchParams({ q: $('search').value, from: range.from, to: range.to, limit })
  for (const d of DIMENSIONS) for (const value of filters[d]) params.append(d, value)
  $('content').classList.add('updating')
  try {
    const data = await api(`/api/songs?${params}`)
    if (request !== latestRequest) return // a newer filter is already on its way
    view = data
    render()
  } catch (error) {
    showError(error.message)
  } finally {
    if (request === latestRequest) $('content').classList.remove('updating')
  }
}
function applyFilters() {
  limit = PAGE
  $('result').hidden = true
  loadSongs()
}
const toggle = dimension => value => {
  if (!filters[dimension].delete(value)) filters[dimension].add(value)
  applyFilters()
}
function setRange(from, to) {
  const same = range.from === from && range.to === to
  Object.assign(range, same ? { from: '', to: '' } : { from, to })
  applyFilters()
}

function render() {
  renderHero()
  $('content').hidden = !view.total
  if (!view.total) return
  renderTitles()
  drawFamilies(view, filters.family, toggle('family'))
  drawRiver(view, range, setRange)
  drawEras(view, range, year => setRange(`${year}-Q1`, `${year}-Q4`))
  drawBubbles(view, filters.genre, toggle('genre'))
  drawArtists(view, filters.artist, toggle('artist'))
  drawRelease(view, filters.decade, toggle('decade'))
  drawDial(view)
  renderSongs()
  renderChips()
  requestFrame()
}

function duration(ms) {
  const hours = ms / 3.6e6
  return hours < 1 ? plural(Math.round(hours * 60), 'minute') : plural(Math.round(hours), 'hour')
}

function renderHero() {
  countTo($('total'), view.stats.songs)
  $('hero-line').textContent = view.total
    ? `${duration(view.stats.duration_ms)} of music by ${plural(view.stats.artists, 'artist')}` : ''
  if ($('wall').children.length || !view.total) return
  const covers = [...new Map(view.tracks.map(t => [t.cover || t.uri, t])).values()]
  const speeds = [-.1, .16, -.22, .08, -.14, .2, -.06]
  $('wall').append(...speeds.map((speed, column) => el('div', {}, el('div', { className: 'wall-column', data: { speed } },
    ...Array.from({ length: 7 }, (_, row) => covers[(column * 7 + row) % covers.length]).map(track => track.cover
      ? el('img', { src: track.cover, alt: '' })
      : el('span', { style: { background: `linear-gradient(150deg, ${color(track.family[0])}, #20262c 85%)` } }))))))
}

function renderTitles() {
  const known = view.families.filter(([family]) => family !== 'unknown')
  const [family, count] = known.reduce((best, entry) => entry[1] > best[1] ? entry : best)
  const total = view.families.reduce((sum, [, n]) => sum + n, 0)
  $('families-title').textContent = count ? `${FAMILIES[family]} leads with ${percent(count, total)}` : 'No genres for this selection'
  $('genres-title').textContent = `${plural(view.stats.genres, 'genre')}, up close`
}

function renderChips() {
  const chips = DIMENSIONS.flatMap(d => [...filters[d]].map(value => {
    const name = d === 'family' ? FAMILIES[value] : value
    return el('button', { type: 'button', ariaLabel: `Remove filter ${name}`, onclick: () => toggle(d)(value) },
      ...(d === 'family' ? [el('span', { className: 'dot', style: { '--c': color(value) } })] : []), `${name} ×`)
  }))
  if (range.from) {
    const wholeYear = range.from.slice(0, 4) === range.to.slice(0, 4) && range.from.endsWith('Q1') && range.to.endsWith('Q4')
    const text = wholeYear ? range.from.slice(0, 4) : `${range.from.replace('-', ' ')} to ${range.to.replace('-', ' ')}`
    chips.unshift(el('button', { type: 'button', ariaLabel: 'Remove time range', onclick: () => setRange(range.from, range.to) }, `Saved ${text} ×`))
  }
  if ($('search').value) chips.push(el('button', { type: 'button', onclick: () => { $('search').value = ''; applyFilters() } }, `“${$('search').value}” ×`))
  if (chips.length > 1) {
    chips.push(el('button', { type: 'button', textContent: 'Clear all', onclick: () => {
      $('search').value = ''
      Object.assign(range, { from: '', to: '' })
      DIMENSIONS.forEach(d => filters[d].clear())
      applyFilters()
    } }))
  }
  $('chips').replaceChildren(...chips)
}

// --- songs and playlist ------------------------------------------------------

const selectedUris = () => view.uris.filter(uri => !unchecked.has(uri))

function renderSongs() {
  $('songs').replaceChildren(...view.tracks.map(track => {
    const box = el('input', { type: 'checkbox', checked: !unchecked.has(track.uri) })
    box.onchange = () => {
      box.checked ? unchecked.delete(track.uri) : unchecked.add(track.uri)
      renderSelection()
    }
    const family = track.family[0]
    return el('li', {}, el('label', {}, box, picture(track.cover, 'thumb square'),
      el('span', { className: 'ellipsis' }, el('div', { className: 'title ellipsis', textContent: track.name }),
        el('div', { className: 'sub ellipsis', textContent: track.artist.join(', ') })),
      el('span', { className: 'tag', style: { '--c': color(family) } }, el('span', { className: 'dot' }),
        el('span', { className: 'ellipsis', textContent: track.genre.slice(0, 3).join(', ') || FAMILIES[family] })),
      el('span', { className: 'when', textContent: track.year || '' })))
  }))
  const left = view.uris.length - view.tracks.length
  $('more-songs').hidden = left <= 0
  $('more-songs').textContent = `Show more (${number(left)} left)`
  renderSelection()
}

function renderSelection() {
  const count = selectedUris().length
  countTo($('count'), count, value => plural(value, 'song'))
  $('toggle-all').textContent = count ? 'Deselect all' : 'Select all'
  $('create').disabled = !count || status.demo
  $('create').title = status.demo ? 'Not available with demo data' : 'Creates a private playlist in your Spotify account'
}

$('toggle-all').onclick = () => {
  const deselect = selectedUris().length > 0
  for (const uri of view.uris) deselect ? unchecked.add(uri) : unchecked.delete(uri)
  renderSongs()
}
$('more-songs').onclick = () => { limit += PAGE; loadSongs() }

let typing
$('search').oninput = () => { clearTimeout(typing); typing = setTimeout(applyFilters, 200) }

$('dock').onsubmit = async event => {
  event.preventDefault()
  showError()
  $('create').disabled = true
  $('result').hidden = false
  $('result').textContent = 'Creating playlist…'
  try {
    const { url, count } = await api('/api/playlists', { name: $('name').value, uris: selectedUris() })
    $('result').replaceChildren(`Private playlist with ${plural(count, 'song')} created. `, el('a', { href: url, target: '_blank', rel: 'noopener', textContent: 'Open in Spotify' }))
  } catch (error) {
    $('result').hidden = true
    showError(error.message)
  }
  renderSelection()
}

for (const button of document.querySelectorAll('[data-mode]')) {
  button.onclick = () => {
    river.mode = button.dataset.mode
    for (const other of document.querySelectorAll('[data-mode]')) other.ariaPressed = String(other === button)
    drawRiver(view, range, setRange)
  }
}
let resizing
addEventListener('resize', () => {
  clearTimeout(resizing)
  resizing = setTimeout(() => { if (view?.total) drawBubbles(view, filters.genre, toggle('genre')) }, 200)
})

setUpCharts()
document.querySelectorAll('[data-reveal]').forEach(node => reveal(node))
refreshStatus().then(loadSongs).catch(error => showError(error.message))
