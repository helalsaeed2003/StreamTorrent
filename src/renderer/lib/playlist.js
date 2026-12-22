module.exports = {
  getStartIndex,
  hasNext,
  getNextIndex,
  hasPrevious,
  getPreviousIndex,
  getIndexAhead,
  getSurroundingIndexes,
  getPosition,
  getCurrentLocalURL,
  getLocalURL
}

const TorrentSummary = require('./torrent-summary')
const TorrentPlayer = require('./torrent-player')
const FileSearch = require('./file-search')
const FileTree = require('./file-tree')

// Walking the file list means touching thousands of entries, and these are
// called on every render, so the list of what Next and Previous step through
// is worked out once and kept until the torrent, the folder, the search or the
// way the list is sorted changes. Where we are inside it is cheap to look up
// again.
const cache = {
  key: null,
  // What the search, if there is one, leaves to step through
  found: [],
  // What is being stepped through: the above, or the whole list when the file
  // that is open is not among it
  list: [],
  fileIndex: null,
  at: -1
}

/**
 * The file the play button on a torrent starts with when none of it has been
 * opened yet, or null when there is nothing to play: the first video or song
 * down the list, or the first picture when there are only pictures.
 *
 * Folders are listed above the files next to them, and beside a set of
 * episodes they hold the extras, so the files outside any folder are looked at
 * first, and then those one folder down, and so on.
 */
function getStartIndex (state, torrentSummary) {
  const tree = FileTree.getTree(torrentSummary, isSortedByName(state))

  for (const canStart of [TorrentPlayer.isMedia, TorrentPlayer.isPlayable]) {
    let level = [tree]
    while (level.length > 0) {
      for (const node of level) {
        const entry = node.files.find(entry => canStart(entry.file))
        if (entry) return entry.index
      }
      level = [].concat(...level.map(node => node.folders))
    }
  }
  return null
}

function hasNext (state) {
  return getNextIndex(state) !== null
}

function getNextIndex (state) {
  return getIndexAhead(state, 1)
}

function hasPrevious (state) {
  return getPreviousIndex(state) !== null
}

function getPreviousIndex (state) {
  return getIndexAhead(state, -1)
}

/**
 * The file `offset` steps from the one playing, or null when that is past
 * either end. Stepping by ten runs off the end all the time, so a jump that
 * is too far lands on the last one that exists rather than nowhere.
 */
function getIndexAhead (state, offset, clamp) {
  updateCache(state)
  if (cache.at < 0) return null

  let to = cache.at + offset
  if (clamp) to = Math.max(0, Math.min(cache.list.length - 1, to))
  if (to < 0 || to >= cache.list.length || to === cache.at) return null

  return cache.list[to]
}

/**
 * The files either side of the one open, for fetching before the user steps
 * to them. Nearest first, so that the one about to be reached is asked for
 * before the ones further out.
 *
 * Stepping back through pictures is as common as stepping forward, so the
 * ones already passed are worth holding on to as well.
 */
function getSurroundingIndexes (state, ahead, behind) {
  updateCache(state)
  if (cache.at < 0) return []

  const forward = Math.max(0, ahead | 0)
  const back = Math.max(0, behind | 0)

  const wanted = []
  for (let step = 1; step <= Math.max(forward, back); step++) {
    if (step <= forward && cache.at + step < cache.list.length) {
      wanted.push(cache.list[cache.at + step])
    }
    if (step <= back && cache.at - step >= 0) {
      wanted.push(cache.list[cache.at - step])
    }
  }
  return wanted
}

// Where we are in the folder, as "3 of 129". Null when there is no list.
function getPosition (state) {
  updateCache(state)
  if (cache.at < 0) return null
  return { at: cache.at + 1, total: cache.list.length }
}

/**
 * The search that Next and Previous should follow, or null to walk the whole
 * list. Only while the search box is open, only if the preference is on, and
 * only in the torrent that was searched: another one can be played from its
 * play button with the box still open.
 */
function searchInForce (state) {
  const prefs = (state.saved && state.saved.prefs) || {}
  if (prefs.playlistFollowsSearch === false) return null

  const find = state.find
  if (!find || !find.active) return null
  if (find.infoHash !== state.playing.infoHash) return null

  const query = String(find.query || '').trim()
  return query || null
}

// Whether the list on screen is sorted by name, or left in the torrent's order
function isSortedByName (state) {
  return !!(state.saved && state.saved.prefs && state.saved.prefs.sortByName)
}

function getCurrentLocalURL (state) {
  return getLocalURL(state, state.playing.fileIndex, state.playing.fileName)
}

// The address the built-in server serves one file of the playing torrent at
function getLocalURL (state, index, name) {
  if (!state.server || index == null) return ''

  let fileName = name
  if (fileName == null) {
    const torrentSummary = TorrentSummary.getByKey(state, state.playing.infoHash)
    const file = torrentSummary && torrentSummary.files && torrentSummary.files[index]
    fileName = file && file.name
  }
  if (fileName == null) return ''

  return state.server.localURL + '/' + index + '/' + encodeURIComponent(fileName)
}

function updateCache (state) {
  const infoHash = state.playing.infoHash
  const fileIndex = state.playing.fileIndex
  const torrentSummary = TorrentSummary.getByKey(state, infoHash)
  const files = (torrentSummary && torrentSummary.files) || []
  const query = searchInForce(state)
  const sortByName = isSortedByName(state)
  const current = fileIndex == null ? null : files[fileIndex]

  // Images are browsed inside their own folder, like a photo viewer. Audio
  // and video keep running through the whole torrent, as before.
  const byImage = !!current && TorrentPlayer.isImage(current)
  const folder = byImage ? TorrentPlayer.getFolder(current) : null

  const key = [infoHash, files.length, query, sortByName, byImage ? 'image' : 'media', folder]
    .join('\u0000')
  const build = (query) => current
    ? buildList(torrentSummary, files, sortByName, query, byImage, folder)
    : []

  if (cache.key !== key) {
    cache.key = key
    cache.found = build(query)
    cache.fileIndex = null
  }

  if (cache.fileIndex !== fileIndex) {
    cache.fileIndex = fileIndex
    cache.list = cache.found
    cache.at = cache.list.indexOf(fileIndex)

    // Opening something the search did not find leaves it outside the list it
    // built, so fall back to walking the folder, as it did before the search
    if (cache.at < 0 && query && current) {
      cache.list = build(null)
      cache.at = cache.list.indexOf(fileIndex)
    }
  }
}

/**
 * Every file Next and Previous may land on, in the order they are stepped
 * through, which is the order of the rows on screen. A torrent may hold its
 * files in any order at all: one with episode 2 ahead of episode 1 went from
 * episode 1 straight to episode 3 when that order was followed instead.
 */
function buildList (torrentSummary, files, sortByName, query, byImage, folder) {
  const order = FileTree.getFileOrder(FileTree.getTree(torrentSummary, sortByName))

  // With a search open, Next and Previous step through what was found rather
  // than through the whole torrent
  if (query) {
    const matches = new Set(FileSearch.matchingIndexes(torrentSummary, query))
    const found = order.filter(index =>
      matches.has(index) && TorrentPlayer.isPlayable(files[index]))
    if (found.length > 0) return found
  }

  if (byImage) {
    return order.filter(index => TorrentPlayer.isImage(files[index]) &&
      TorrentPlayer.getFolder(files[index]) === folder)
  }
  return order.filter(index => TorrentPlayer.isMedia(files[index]))
}
