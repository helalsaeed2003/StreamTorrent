/**
 * Draws the player's bars in their own window, over the video.
 *
 * The page they belong to cannot draw on top of the video, which mpv paints
 * into a native window of its own, so the bars are drawn here instead and
 * whatever the user does with them is sent back to the page.
 */

const { ipcRenderer } = require('electron')

// Which bar this window is drawing: the header at the top, or the controls at
// the bottom
const part = new URLSearchParams(window.location.search).get('part') || 'controls'
document.body.classList.add('part-' + part)

const headerBar = document.getElementById('header')
const controlsBar = document.getElementById('controls')
const tip = document.getElementById('tip')
const resume = document.getElementById('resume')

// Each window keeps only its own piece of the page
if (part === 'preview') {
  document.getElementById('app').remove()
  resume.remove()
} else if (part === 'resume') {
  document.getElementById('app').remove()
  tip.remove()
} else {
  tip.remove()
  resume.remove()
  if (part === 'header') controlsBar.remove()
  else headerBar.remove()
}

const app = document.getElementById('app')
const controls = controlsBar
const titleText = document.getElementById('title')

// What the page last told us
let shown = {}

// While the seek bar is being dragged, the time under the pointer
let scrubbing = null

// Whether the handle is being held, and when the video was last told to move:
// dragging asks for a lot of these, and mpv has better things to do
let dragging = false
let dragPointer = null
let lastSeek = 0
const SEEK_EVERY = 90

// Where the handle is drawn while it is held, and for a moment after it is
// let go. The time the page sends comes from mpv, which only reports the new
// one once it has finished seeking, so following it during a drag makes the
// handle stutter and snap back. The pointer says where the handle is instead.
let held = null
let heldUntil = 0
const HOLD_AFTER_DROP = 2000

// How near the reported time has to be to where the handle was dropped,
// in seconds, before the video is followed again
const CAUGHT_UP = 1.5

// Where the handle sits along the bar. Only the position is set here: the
// handle is pulled back by half its own width in the stylesheet, which is
// what centres it on that point. Taking another 3px off here as well left it
// sitting 3px to the left of the time it was pointing at.
function drawCursor (fraction) {
  const at = Math.max(0, Math.min(1, fraction || 0))
  parts.cursor.style.left = (at * 100) + '%'
}

function seekTo (fraction, now) {
  const duration = shown.duration || 0
  if (!duration) return
  const at = Date.now()
  if (!now && at - lastSeek < SEEK_EVERY) return
  lastSeek = at
  act('skipTo', fraction * duration)
}

ipcRenderer.on('player-chrome-data', (e, data) => draw(data))
ipcRenderer.on('player-chrome-preview', (e, text) => { tip.textContent = text })
ipcRenderer.on('player-chrome-resume', (e, text) => {
  document.getElementById('resume-text').textContent = 'You stopped at ' + text
})

function act (action, ...args) {
  ipcRenderer.send('player-chrome-action', action, args)
}

function el (tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text != null) node.textContent = text
  return node
}

function icon (name, className, title, onClick) {
  const node = el('i', 'icon ' + className, name)
  if (title) node.title = title
  if (onClick) node.addEventListener('click', onClick)
  return node
}

// "12:34" or "1:02:03"
function formatTime (seconds, total) {
  if (!Number.isFinite(seconds)) return '0:00'
  const whole = Math.floor(seconds)
  const hours = Math.floor(whole / 3600)
  const minutes = Math.floor((whole % 3600) / 60)
  const secs = whole % 60
  const pad = n => (n < 10 ? '0' + n : String(n))
  const longest = Number.isFinite(total) ? total : seconds
  if (hours > 0 || longest >= 3600) return hours + ':' + pad(minutes) + ':' + pad(secs)
  return minutes + ':' + pad(secs)
}

// The bars, built once; drawing only updates what is in them
const parts = {}

/**
 * Draws the stretches of the file that are here, over the track. The elements
 * are kept between draws and only moved, so this runs several times a second
 * without making work for the browser.
 */
function drawLoaded (ranges) {
  while (parts.loaded.length < ranges.length) {
    const piece = el('div', 'loading-bar-part')
    parts.loading.appendChild(piece)
    parts.loaded.push(piece)
  }

  for (let i = 0; i < parts.loaded.length; i++) {
    const piece = parts.loaded[i]
    const range = ranges[i]

    if (!range) {
      piece.style.display = 'none'
      continue
    }

    const from = Math.max(0, Math.min(1, range[0]))
    const to = Math.max(from, Math.min(1, range[1]))

    piece.style.display = ''
    piece.style.left = (from * 100) + '%'
    piece.style.width = ((to - from) * 100) + '%'
  }
}

function build () {
  if (part === 'preview') return
  if (part === 'resume') return buildResume()
  if (part === 'header') return buildHeader()

  const bar = el('div', 'playback-bar')
  parts.loading = el('div', 'loading-bar')
  // The red parts of the track: the stretches of the file that are here to
  // play. There can be more than one, since a seek starts a new one.
  parts.loaded = []
  parts.cursor = el('div', 'playback-cursor')
  parts.scrub = el('div', 'scrub-bar')
  bar.appendChild(parts.loading)
  bar.appendChild(parts.cursor)
  bar.appendChild(parts.scrub)
  controls.appendChild(bar)

  // The handle can be taken hold of and dragged along the bar, not only
  // pressed: while it is held the pointer is followed even past the ends of
  // the seek bar, and the video keeps up with it
  parts.scrub.addEventListener('pointerdown', e => {
    dragging = true
    dragPointer = e.pointerId
    scrubbing = fractionAt(e.clientX)
    held = scrubbing
    drawCursor(held)
    try {
      parts.scrub.setPointerCapture(e.pointerId)
    } catch (err) {}
    // Hold the video still for as long as the handle is held, or it plays on
    // under the pointer and the picture jumps between the two
    act('setScrubbing', true)
    drawPreview()
    seekTo(scrubbing, true)
  })

  parts.scrub.addEventListener('pointermove', e => {
    scrubbing = fractionAt(e.clientX)
    drawPreview()
    if (dragging) {
      held = scrubbing
      drawCursor(held)
      seekTo(scrubbing, false)
    }
  })

  const letGo = e => {
    if (!dragging) return
    dragging = false
    dragPointer = null
    try {
      parts.scrub.releasePointerCapture(e.pointerId)
    } catch (err) {}
    // Land exactly where the pointer was let go, whatever the last one skipped
    held = fractionAt(e.clientX)
    heldUntil = Date.now() + HOLD_AFTER_DROP
    drawCursor(held)
    seekTo(held, true)
    act('setScrubbing', false)
  }

  parts.scrub.addEventListener('pointerup', letGo)
  parts.scrub.addEventListener('pointercancel', letGo)

  parts.scrub.addEventListener('mouseout', () => {
    if (dragging) return
    scrubbing = null
    hover(false)
  })

  parts.previous = icon('skip_previous', 'skip-previous float-left', 'Previous',
    () => act('previousTrack'))
  parts.playPause = icon('play_arrow', 'play-pause float-left', 'Play or pause',
    () => act('playPause'))
  parts.next = icon('skip_next', 'skip-next float-left', 'Next',
    () => act('nextTrack'))
  parts.volume = icon('volume_up', 'volume float-left', 'Mute',
    () => act('setVolume', shown.volume === 0 ? 1 : 0))

  parts.volumeSlider = document.createElement('input')
  parts.volumeSlider.className = 'volume-slider float-left'
  parts.volumeSlider.type = 'range'
  parts.volumeSlider.min = 0
  parts.volumeSlider.max = 1
  parts.volumeSlider.step = 0.05
  parts.volumeSlider.addEventListener('input',
    () => act('setVolume', Number(parts.volumeSlider.value)))

  parts.time = el('span', 'time float-left')

  parts.fullscreen = icon('fullscreen', 'fullscreen float-right', 'Full screen',
    () => act('toggleFullScreen'))
  // Not an "icon": it says "1x", so it is drawn in the ordinary typeface and
  // is not cut to the width of an icon
  parts.speed = el('i', 'playback-rate float-right', '1x')
  parts.speed.title = 'Playback speed'
  parts.speed.addEventListener('click', () => act('togglePlaybackRateMenu'))
  parts.captions = icon('closed_caption', 'closed-caption float-right', 'Subtitles',
    () => act('toggleSubtitlesMenu'))
  parts.audio = icon('library_music', 'audio-tracks float-right', 'Audio track',
    () => act('toggleAudioTracksMenu'))

  controls.appendChild(parts.previous)
  controls.appendChild(parts.playPause)
  controls.appendChild(parts.next)
  controls.appendChild(parts.volume)
  controls.appendChild(parts.volumeSlider)
  controls.appendChild(parts.time)
  controls.appendChild(parts.fullscreen)
  controls.appendChild(parts.speed)
  controls.appendChild(parts.captions)
  controls.appendChild(parts.audio)

  listen()
}

// The offer to jump to where the video was left off
function buildResume () {
  document.getElementById('resume-go')
    .addEventListener('click', () => act('resumeFromOffer'))
  document.getElementById('resume-close')
    .addEventListener('click', () => act('dismissResumeNote'))
}

// The header is just the way back and the name of what is playing
function buildHeader () {
  document.getElementById('back').addEventListener('click', () => act('backToList'))
  listen()
}

function listen () {
  // These windows never take focus, so the app can still be in the background
  // when one of their buttons is pressed. Bring it forward first: a menu that
  // opens while the app is not the active one is put away again the moment
  // the focus settles, which looks like a button that does nothing.
  window.addEventListener('mousedown', () => ipcRenderer.send('player-chrome-focus'), true)

  // Pressing something counts as the pointer moving, so the bars do not go
  // while their buttons are being used without the mouse going anywhere
  window.addEventListener('mousedown', () => act('mediaMouseMoved', true))

  // The pointer being on a bar keeps the bars up for longer
  // Where the pointer is goes with it: a window coming or going under the
  // pointer makes Chromium send a mousemove although nothing moved, and the
  // player ignores a move to where the pointer already was
  window.addEventListener('mousemove',
    e => act('mediaMouseMoved', true, e.screenX, e.screenY))

  // ...and once it leaves, they are free to go again. Without this the bars
  // would stay up for good, since the picture below them is mpv's own window
  // and sends the page no events of its own
  document.addEventListener('mouseleave', () => {
    // The bars going away under a pointer lying still is not the pointer
    // leaving them. Counting it as a move would bring them straight back.
    if (shown.visible) act('mediaMouseMoved', false)
    else act('controlsPointerGone')
    if (part === 'controls') {
      scrubbing = null
      hover(false)
    }
  })
  // Losing the focus is not the pointer moving: the bars give it up, and the
  // wait before they go is left where it was
  window.addEventListener('blur', () => {
    dropDrag()
    act('controlsPointerGone')
  })
  window.addEventListener('wheel', e => {
    act('mediaMouseMoved', true)
    act('changeVolume', (-e.deltaY | e.deltaX) / 500)
  })
}

/**
 * Lets go of a drag that cannot still be going: the pointer was released
 * where this window never saw it, or the bars went away while the handle was
 * held. The seek bar takes hold of the pointer while it is dragged, so a drag
 * left open would swallow every later press on the bar and none of the
 * buttons would work.
 */
function dropDrag () {
  if (!dragging) return
  dragging = false
  scrubbing = null
  if (dragPointer != null) {
    try {
      parts.scrub.releasePointerCapture(dragPointer)
    } catch (err) {}
    dragPointer = null
  }
  act('setScrubbing', false)
}

// Whether the time under the pointer is showing
let hovering = false

function hover (on) {
  if (hovering === !!on) return
  hovering = !!on
  ipcRenderer.send('player-chrome-hover', { on: hovering })
}

function fractionAt (x) {
  const width = document.body.clientWidth || 1
  return Math.max(0, Math.min(1, x / width))
}

/**
 * Tells the main process where the pointer is on the seek bar and what the
 * time there is. It shows that in a small window just above the bar, so the
 * bar itself never has to make room and never changes size.
 */
function drawPreview () {
  const duration = shown.duration || 0

  if (scrubbing == null || !duration) {
    hover(false)
    return
  }

  const width = document.body.clientWidth || 1
  ipcRenderer.send('player-chrome-hover', {
    on: true,
    x: Math.round(scrubbing * width),
    text: formatTime(scrubbing * duration, duration)
  })
  hovering = true
}

function draw (data) {
  shown = data || {}

  app.className = 'app view-player is-win32' +
    (shown.visible ? '' : ' hide-video-controls')

  if (part === 'header') {
    titleText.textContent = shown.title || ''
    return
  }

  const fraction = shown.duration > 0 ? shown.currentTime / shown.duration : 0

  // The pointer has the handle while it is held. Once it is let go the video
  // takes a moment to arrive where it was dropped, and the handle waits there
  // for it rather than springing back to where the video still is.
  const waiting = held != null && Date.now() < heldUntil && shown.duration > 0 &&
    Math.abs(shown.currentTime - held * shown.duration) > CAUGHT_UP
  if (dragging || waiting) {
    drawCursor(held == null ? fraction : held)
  } else {
    held = null
    drawCursor(fraction)
  }

  drawLoaded(shown.bufferedRanges || [])

  // Nothing is under the pointer once the bars are gone, and nothing can
  // still be dragging the handle either
  if (!shown.visible) {
    dropDrag()
    // The pointer may still be lying where the seek bar was
    scrubbing = null
    if (hovering) hover(false)
  }

  // The video is held still while the handle is, which is not the user
  // pausing it, so the button is left alone until the handle is let go
  if (!dragging) {
    parts.playPause.textContent = shown.isPaused ? 'play_arrow' : 'pause'
  }
  parts.previous.className = 'icon skip-previous float-left' +
    (shown.hasPrevious ? '' : ' disabled')
  parts.next.className = 'icon skip-next float-left' +
    (shown.hasNext ? '' : ' disabled')

  const volume = shown.volume == null ? 1 : shown.volume
  parts.volume.textContent = volume === 0
    ? 'volume_off'
    : volume < 0.3 ? 'volume_mute' : volume < 0.6 ? 'volume_down' : 'volume_up'
  if (document.activeElement !== parts.volumeSlider) parts.volumeSlider.value = volume

  parts.time.textContent = formatTime(shown.currentTime, shown.duration) +
    ' / ' + formatTime(shown.duration, shown.duration)

  const rate = shown.playbackRate || 1
  parts.speed.textContent = rate + 'x'
  parts.speed.className = 'playback-rate float-right' + (rate !== 1 ? ' active' : '')
  parts.captions.className = 'icon closed-caption float-right' +
    (shown.subtitlesOn ? ' active' : shown.hasSubtitles ? '' : ' dim')
  parts.audio.className = 'icon audio-tracks float-right' +
    (shown.hasAudioTracks ? ' active' : ' disabled')
  parts.fullscreen.textContent = shown.isFullScreen ? 'fullscreen_exit' : 'fullscreen'

  drawPreview()
}

// Built once; drawing only updates what is in the bars
build()
