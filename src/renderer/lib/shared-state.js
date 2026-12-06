/**
 * The state file, shared between copies of StreamTorrent.
 *
 * Several copies of the app may run at once, and they all read and write one
 * state file. Each one holds the whole list in memory, so a plain write puts
 * this copy's idea of the list over whatever the others have done since it
 * started: a torrent added in one window disappeared as soon as the other
 * window saved, and closing both left whichever closed last in charge.
 *
 * This keeps a baseline - which torrents the file held, and what the
 * preferences were, when this copy last read or wrote it - so that a save can
 * work out what this copy itself added, removed or changed and lay only that
 * over the file as it stands now. It also watches the file, so that a torrent
 * added in another window turns up here rather than at the next start.
 *
 * What it does not do is merge two copies' changes to the same torrent. A
 * torrent both copies have is written as the copy doing the saving has it,
 * so the last window to save decides where a video was left off.
 */

module.exports = {
  baselineOf,
  emptyBaseline,
  merge,
  differences,
  readFile,
  watch
}

const fs = require('fs')
const path = require('path')

// How long to wait after the file changes before reading it. A save is a
// write and a rename, and a copy of the app that is busy may save several
// times in a row; the file runs to megabytes, so there is nothing to be
// gained from reading each one.
const SETTLE_MS = 700

/** What a copy of the app believes is in the file. */
function emptyBaseline () {
  return { torrents: new Set(), prefs: {} }
}

/** The baseline for a state object: which torrents it has, and its settings. */
function baselineOf (saved) {
  const torrents = new Set()
  for (const torrent of (saved && saved.torrents) || []) {
    if (torrent && torrent.infoHash) torrents.add(torrent.infoHash)
  }
  return {
    torrents,
    prefs: JSON.parse(JSON.stringify((saved && saved.prefs) || {}))
  }
}

/**
 * This copy's state laid over the file as it stands now.
 *
 * A torrent both copies have is taken from this one, since it is the copy
 * that is being saved. A torrent only the file has was added by another copy
 * and is kept, unless this copy had it and removed it. A torrent only this
 * copy has is put in, unless another copy removed it in the meantime.
 *
 * Preferences work the same way, key by key: a setting this copy changed is
 * written, and every other setting is left as the file has it.
 */
function merge (ours, disk, baseline) {
  if (!disk || !Array.isArray(disk.torrents)) return ours

  const merged = Object.assign({}, disk, ours)
  merged.torrents = mergeTorrents(ours.torrents || [], disk.torrents, baseline)
  merged.prefs = mergePrefs(ours.prefs || {}, disk.prefs || {}, baseline)
  return merged
}

function mergeTorrents (ours, disk, baseline) {
  const oursByHash = new Map()
  for (const torrent of ours) {
    if (torrent && torrent.infoHash) oursByHash.set(torrent.infoHash, torrent)
  }

  const merged = []
  const onDisk = new Set()

  for (const torrent of disk) {
    if (!torrent || !torrent.infoHash) continue
    onDisk.add(torrent.infoHash)

    const mine = oursByHash.get(torrent.infoHash)
    if (mine) {
      merged.push(mine)
    } else if (!baseline.torrents.has(torrent.infoHash)) {
      // Another copy added it while this one was running
      merged.push(torrent)
    }
    // ...otherwise this copy removed it, and it stays removed
  }

  for (const torrent of ours) {
    if (!torrent || !torrent.infoHash) continue
    if (onDisk.has(torrent.infoHash)) continue
    // A torrent this copy knew of that the file no longer has was removed by
    // another copy; only one this copy added itself is put in
    if (!baseline.torrents.has(torrent.infoHash)) merged.push(torrent)
  }

  return merged
}

function mergePrefs (ours, disk, baseline) {
  const merged = Object.assign({}, disk)

  for (const key of Object.keys(ours)) {
    if (!same(ours[key], baseline.prefs[key])) merged[key] = ours[key]
  }

  // A setting this copy did away with altogether
  for (const key of Object.keys(baseline.prefs)) {
    if (!(key in ours)) delete merged[key]
  }

  return merged
}

/**
 * What another copy has done to the file since this copy last read or wrote
 * it: the torrents it added, the ones it removed, and the settings it
 * changed. Settings this copy changed itself are left out, since this copy's
 * own are the newer ones and are written at its next save.
 */
function differences (disk, ours, baseline) {
  const added = []
  const removed = []
  const prefs = {}

  if (!disk || !Array.isArray(disk.torrents)) return { added, removed, prefs }

  const here = new Set()
  for (const torrent of (ours && ours.torrents) || []) {
    if (torrent && torrent.infoHash) here.add(torrent.infoHash)
  }

  const onDisk = new Set()
  for (const torrent of disk.torrents) {
    if (!torrent || !torrent.infoHash) continue
    onDisk.add(torrent.infoHash)
    if (!here.has(torrent.infoHash) && !baseline.torrents.has(torrent.infoHash)) {
      added.push(torrent)
    }
  }

  for (const infoHash of baseline.torrents) {
    if (!onDisk.has(infoHash) && here.has(infoHash)) removed.push(infoHash)
  }

  const ourPrefs = (ours && ours.prefs) || {}
  const diskPrefs = disk.prefs || {}
  for (const key of Object.keys(diskPrefs)) {
    const untouchedHere = same(ourPrefs[key], baseline.prefs[key])
    if (untouchedHere && !same(diskPrefs[key], baseline.prefs[key])) {
      prefs[key] = diskPrefs[key]
    }
  }

  return { added, removed, prefs }
}

/** Reads and parses the state file. Returns null if it cannot be read. */
async function readFile (file) {
  try {
    const text = await fs.promises.readFile(file, 'utf8')
    const parsed = JSON.parse(text)
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch (err) {
    return null
  }
}

/**
 * Calls back whenever the state file is changed by something other than this
 * copy of the app. Returns a function that stops the watch.
 *
 * The file is replaced rather than written in place, so the folder is watched
 * rather than the file itself: a watch on the file would be left pointing at
 * the file that was moved aside. `ours` gives the size and time of this
 * copy's last write, which is how its own writes are told apart from another
 * copy's without reading the file, which runs to megabytes.
 */
function watch (file, ours, onChanged) {
  const folder = path.dirname(file)
  const name = path.basename(file)
  let timer = null
  let reading = false
  let watcher = null

  try {
    watcher = fs.watch(folder, (event, changed) => {
      if (changed && changed !== name) return
      clearTimeout(timer)
      timer = setTimeout(look, SETTLE_MS)
    })
  } catch (err) {
    console.log('could not watch the state file for other copies of the app', err)
    return () => {}
  }

  watcher.on('error', (err) => {
    console.log('the watch on the state file stopped', err)
  })

  async function look () {
    if (reading) return
    reading = true
    try {
      if (await writtenHere(file, ours())) return
      const disk = await readFile(file)
      if (disk) onChanged(disk)
    } catch (err) {
      console.log('could not read what another copy of the app saved', err)
    } finally {
      reading = false
    }
  }

  return () => {
    clearTimeout(timer)
    try {
      watcher.close()
    } catch (err) {}
  }
}

/** Whether the file is exactly as this copy of the app last left it. */
async function writtenHere (file, mine) {
  if (!mine) return false
  const stat = await fs.promises.stat(file).catch(() => null)
  if (!stat) return false
  return stat.size === mine.size && stat.mtimeMs === mine.mtimeMs
}

function same (a, b) {
  return JSON.stringify(a) === JSON.stringify(b)
}
