const React = require('react')
const prettyBytes = require('prettier-bytes')

const LinearProgress = require('material-ui/LinearProgress').default

const TorrentSummary = require('../lib/torrent-summary')
const TorrentPlayer = require('../lib/torrent-player')
const FileTree = require('../lib/file-tree')
const FileSearch = require('../lib/file-search')
const PlaybackPosition = require('../lib/playback-position')
const { dispatch, dispatcher } = require('../lib/dispatcher')
const { calculateEta, formatPosition } = require('../lib/time')

// Every row of an open torrent is this tall, set in main.css. Knowing it
// means the rows that are not on screen do not have to exist to take up
// their share of the scrollbar.
const ROW_HEIGHT = 28

// Rows kept drawn above and below the part on screen, so a flick of the
// wheel has something to show before the next frame catches up
const OVERSCAN = 12

// How many rows to draw before the list has been measured
const ROWS_BEFORE_MEASURING = 60

// How long a file reached through "Take to location" stays marked, in ms
const REVEAL_SHOWN_FOR = 2500

module.exports = class TorrentList extends React.Component {
  // The list scrolls inside .content, which is owned by the app shell. Watch it
  // so we always know where the user was, and put them back there when they
  // come back from the player instead of jumping to the top.
  componentDidMount () {
    // Pressing anywhere but the search box lets go of it, so what is typed
    // next is a key for the app rather than more of the search. The search
    // itself stays open: the close button and Escape are what shut it.
    this.handleMouseDown = (e) => {
      const input = document.querySelector('.find-bar .find-input')
      if (!input || document.activeElement !== input) return
      if (e.target.closest && e.target.closest('.find-bar')) return
      input.blur()
    }
    document.addEventListener('mousedown', this.handleMouseDown, true)

    this.scrollElem = document.querySelector('.content')
    if (!this.scrollElem) return

    this.handleScroll = () => {
      this.props.state.listScrollTop = this.scrollElem.scrollTop
      // Scrolling brings rows into view that are not drawn yet
      if (this.rowCount > 0) this.redrawSoon()
    }
    this.scrollElem.addEventListener('scroll', this.handleScroll)

    const top = this.props.state.listScrollTop
    if (!top) return
    this.scrollElem.scrollTop = top
    // ...and again once the browser has laid the rows out
    window.requestAnimationFrame(() => {
      if (this.scrollElem) this.scrollElem.scrollTop = top
    })
  }

  componentWillUnmount () {
    if (this.scrollElem && this.handleScroll) {
      this.scrollElem.removeEventListener('scroll', this.handleScroll)
    }
    if (this.handleMouseDown) {
      document.removeEventListener('mousedown', this.handleMouseDown, true)
      this.handleMouseDown = null
    }
    clearTimeout(this.revealTimer)
    this.revealTimer = null
    this.scrollElem = null
    this.listBody = null
  }

  /**
   * Puts a file reached through "Take to location" on screen. The rows that
   * are not drawn still take up their height, so where the row is can be
   * worked out from its place in the list without it existing yet.
   *
   * The mark is left on it for a moment afterwards, which is what the timer
   * is for: it is also what says this has already been done, so the scroll
   * is not forced again on every redraw while the user reads the list.
   */
  scrollToRevealedFile () {
    const state = this.props.state
    if (!state.reveal || this.revealRow == null) return
    if (this.revealTimer || !this.scrollElem) return

    // A third of the way down rather than hard against the top, so the
    // folders it sits in can be seen above it
    const elem = this.scrollElem
    const want = (this.listTop || 0) + this.revealRow * ROW_HEIGHT -
      Math.floor(elem.clientHeight / 3)
    elem.scrollTop = Math.max(0, want)

    this.revealTimer = setTimeout(() => {
      this.revealTimer = null
      this.props.state.reveal = null
      dispatch('update')
    }, REVEAL_SHOWN_FOR)
  }

  // Where the file list starts can only be known once it has been laid out,
  // and it moves as the torrents above it are opened and closed
  componentDidUpdate () {
    if (!this.listBody || !this.rowCount) return
    this.measureList()
    this.scrollToRevealedFile()
    const want = this.visibleRange(this.rowCount)
    const drawn = this.drawnRange
    if (!drawn || want.first !== drawn.first || want.last !== drawn.last) {
      this.redrawSoon()
    }
  }

  // One redraw per frame at most, however many scroll events arrive
  redrawSoon () {
    if (this.redrawQueued) return
    this.redrawQueued = true
    window.requestAnimationFrame(() => {
      this.redrawQueued = false
      dispatch('update')
    })
  }

  // How far down the scrolling area the first row sits
  measureList () {
    const elem = this.scrollElem
    const body = this.listBody
    if (!elem || !body) return
    this.listTop = body.getBoundingClientRect().top -
      elem.getBoundingClientRect().top + elem.scrollTop
  }

  // Which rows are on screen. A torrent of tens of thousands of files would
  // otherwise be a hundred thousand elements for the page to walk every time
  // anything at all changes, which took a third of a second a go.
  visibleRange (count) {
    const elem = this.scrollElem
    if (!elem || count <= 0) {
      return { first: 0, last: Math.min(count, ROWS_BEFORE_MEASURING) }
    }

    const above = elem.scrollTop - (this.listTop || 0)
    const fits = Math.ceil(elem.clientHeight / ROW_HEIGHT) + OVERSCAN * 2

    // Never past the point where the last rows still fill the window. The
    // list gets shorter when folders are shut, and the page is scrolled back
    // up a moment later: without this it would be blank until then.
    const first = Math.min(
      Math.max(0, Math.floor(above / ROW_HEIGHT) - OVERSCAN),
      Math.max(0, count - fits)
    )
    return { first, last: Math.min(count, first + fits) }
  }

  render () {
    const state = this.props.state

    const contents = []
    const continueWatching = this.renderContinueWatching()
    if (continueWatching) contents.push(continueWatching)

    const torrentElems = state.saved.torrents.map(
      (torrentSummary) => this.renderTorrent(torrentSummary)
    )
    contents.push(...torrentElems)
    contents.push(
      <div key='torrent-placeholder' className='torrent-placeholder'>
        <span className='ellipsis'>Drop a torrent file here or paste a magnet link</span>
      </div>
    )

    return (
      <div
        key='torrent-list'
        className='torrent-list'
        onContextMenu={dispatcher('openTorrentListContextMenu')}
      >
        {contents}
      </div>
    )
  }

  renderTorrent (torrentSummary) {
    const state = this.props.state
    const infoHash = torrentSummary.infoHash
    const isSelected = infoHash && state.selectedInfoHash === infoHash

    // Background image: show some nice visuals, like a frame from the movie, if possible
    const style = {}
    if (torrentSummary.posterFileName) {
      const gradient = 'linear-gradient(to bottom, rgba(0, 0, 0, 0.4) 0%, rgba(0, 0, 0, 0.4) 100%)'
      const posterPath = TorrentSummary.getPosterPath(torrentSummary)
      style.backgroundImage = `${gradient}, url('${posterPath}')`
    }

    // Foreground: name of the torrent, basic info like size, play button,
    // cast buttons if available, and delete
    const classes = ['torrent']
    if (state.draggingTorrent === infoHash) classes.push('dragging')
    if (state.dropBefore === infoHash) classes.push('drop-above')
    if (state.dropAfter === infoHash) classes.push('drop-below')
    if (isSelected) classes.push('selected')
    if (!infoHash) classes.push('disabled')
    if (!torrentSummary.torrentKey) throw new Error('Missing torrentKey')
    return (
      <div
        id={torrentSummary.testID && ('torrent-' + torrentSummary.testID)}
        key={torrentSummary.torrentKey}
        style={style}
        className={classes.join(' ')}
        draggable={!!infoHash}
        // Only the title line starts a drag. An open torrent can be thousands
        // of rows tall, and holding the mouse down on one of them used to pick
        // the whole torrent up by mistake.
        onMouseDown={(e) => {
          this.dragFromTitle = !!(e.target.closest &&
            e.target.closest('.drag-handle'))
        }}
        onDragStart={(e) => {
          if (!this.dragFromTitle) {
            e.preventDefault()
            return
          }
          e.dataTransfer.effectAllowed = 'move'
          e.dataTransfer.setData('text/plain', '')

          // Drag the title, not the whole open torrent: the picture that
          // follows the pointer is otherwise as tall as the file list
          const handle = e.target.closest('.drag-handle')
          if (handle && e.dataTransfer.setDragImage) {
            e.dataTransfer.setDragImage(handle, 20, 10)
          }

          dispatch('startDraggingTorrent', infoHash)
        }}
        onDragOver={(e) => {
          if (!state.draggingTorrent || state.draggingTorrent === infoHash) return
          e.preventDefault()
          e.dataTransfer.dropEffect = 'move'
          const box = e.currentTarget.getBoundingClientRect()
          const below = e.clientY > box.top + box.height / 2
          dispatch('dragTorrentOver', infoHash, below)
        }}
        onDrop={(e) => {
          e.preventDefault()
          dispatch('dropTorrent')
        }}
        onDragEnd={dispatcher('dropTorrent')}
        onContextMenu={infoHash && dispatcher('openTorrentContextMenu', infoHash)}
        onClick={infoHash && dispatcher('toggleSelectTorrent', infoHash)}
      >
        {this.renderTorrentMetadata(torrentSummary)}
        {infoHash ? this.renderTorrentButtons(torrentSummary) : null}
        {isSelected ? this.renderTorrentDetails(torrentSummary) : null}
        <hr />
      </div>
    )
  }

  // Show name, download status, % complete
  renderTorrentMetadata (torrentSummary) {
    const name = torrentSummary.name || 'Loading torrent...'
    const elements = [(
      <div key='name' className='name ellipsis drag-handle'>{name}</div>
    )]

    // If it's downloading/seeding then show progress info
    const prog = torrentSummary.progress

    // A torrent is woken up when it is added, to read its file list, and again
    // briefly to take a thumbnail from it. Neither is the user downloading
    // anything, so say what is really going on instead of showing a download
    // that is not happening, and show the peers it has found either way.
    const makingPoster = this.props.state.postersInFlight
      .has(torrentSummary.infoHash)
    const hasFileList = !!(torrentSummary.files && torrentSummary.files.length)

    let progElems
    if (torrentSummary.error) {
      progElems = [getErrorMessage(torrentSummary)]
    } else if (torrentSummary.status === 'paused' || !prog) {
      progElems = [renderTorrentStatus()]
    } else if (makingPoster || !hasFileList) {
      progElems = [
        <span key='torrent-status'>{renderWaitingFor()}</span>,
        renderPeers()
      ]
    } else {
      progElems = [
        renderTorrentStatus(),
        renderProgressBar(),
        renderPercentProgress(),
        renderTotalProgress(),
        renderPeers(),
        renderSpeeds(),
        renderEta()
      ]
    }
    elements.push(
      <div key='progress-info' className='ellipsis'>
        {progElems}
      </div>
    )

    return (<div key='metadata' className='metadata'>{elements}</div>)

    // What a torrent that is awake but not downloading for the user is up to
    function renderWaitingFor () {
      if (makingPoster) return 'Making a thumbnail'
      if (!prog.numPeers) return 'Connecting to peers'
      return 'Getting the file list'
    }

    function renderProgressBar () {
      const progress = Math.floor(100 * prog.progress)
      const styles = {
        wrapper: {
          display: 'inline-block',
          marginRight: 8
        },
        progress: {
          height: 8,
          width: 30
        }
      }
      return (
        <div key='progress-bar' style={styles.wrapper}>
          <LinearProgress style={styles.progress} mode='determinate' value={progress} />
        </div>
      )
    }

    function renderPercentProgress () {
      const progress = Math.floor(100 * prog.progress)
      return (<span key='percent-progress'>{progress}%</span>)
    }

    function renderTotalProgress () {
      const downloaded = prettyBytes(prog.downloaded)
      const total = prettyBytes(prog.length || 0)
      if (downloaded === total) {
        return (<span key='total-progress'>{downloaded}</span>)
      } else {
        return (<span key='total-progress'>{downloaded} / {total}</span>)
      }
    }

    function renderPeers () {
      if (prog.numPeers === 0) return
      const count = prog.numPeers === 1 ? 'peer' : 'peers'
      return (<span key='peers'>{prog.numPeers} {count}</span>)
    }

    function renderSpeeds () {
      let str = ''
      if (prog.downloadSpeed > 0) str += ' ↓ ' + prettyBytes(prog.downloadSpeed) + '/s'
      if (prog.uploadSpeed > 0) str += ' ↑ ' + prettyBytes(prog.uploadSpeed) + '/s'
      if (str === '') return
      return (<span key='download'>{str}</span>)
    }

    function renderEta () {
      const downloaded = prog.downloaded
      const total = prog.length || 0
      const missing = total - downloaded
      const downloadSpeed = prog.downloadSpeed
      if (downloadSpeed === 0 || missing === 0) return

      const etaStr = calculateEta(missing, downloadSpeed)

      return (<span key='eta'>{etaStr}</span>)
    }

    function renderTorrentStatus () {
      let status
      if (torrentSummary.status === 'paused') {
        // A torrent nothing is being played from is simply idle. There is no
        // longer a button to start or stop one, so there is nothing for a
        // "Paused" label to mean.
        status = ''
      } else if (torrentSummary.status === 'downloading') {
        if (!torrentSummary.progress) status = ''
        else if (!torrentSummary.progress.ready) status = 'Verifying'
        else status = 'Downloading'
      } else if (torrentSummary.status === 'seeding') {
        status = 'Seeding'
      } else { // torrentSummary.status is 'new' or something unexpected
        status = ''
      }
      return (<span key='torrent-status'>{status}</span>)
    }
  }

  // Download button toggles between torrenting (DL/seed) and paused
  // Play button starts streaming the torrent immediately, unpausing if needed
  renderTorrentButtons (torrentSummary) {
    const infoHash = torrentSummary.infoHash

    // Only show the play/dowload buttons for torrents that contain playable media
    let playButton
    if (!torrentSummary.error && TorrentPlayer.isPlayableTorrentSummary(torrentSummary)) {
      playButton = (
        <i
          key='play-button'
          title='Start streaming'
          className='icon play'
          onClick={dispatcher('playFile', infoHash)}
        >
          play_circle_outline
        </i>
      )
    }

    return (
      <div className='torrent-controls'>
        {playButton}
        <i
          key='delete-button'
          className='icon delete'
          title='Remove torrent'
          onClick={dispatcher('confirmDeleteTorrent', infoHash, false)}
        >
          close
        </i>
      </div>
    )
  }

  /**
   * What was searched for before, kept newest first. Nothing is offered when
   * the setting is off.
   */
  searchHistory () {
    const state = this.props.state
    if (state.saved.prefs.searchHistory === false) return []
    return state.saved.searchHistory || []
  }

  /**
   * The whole of an earlier search that starts with what has been typed so
   * far, so the rest of it can be filled in. Nothing while the user is
   * rubbing characters out, which would fight with the backspace key.
   */
  completionFor (typed) {
    if (!typed || this.deletingText) return null

    const lower = typed.toLowerCase()
    const match = this.searchHistory().find((entry) =>
      entry.length > typed.length && entry.toLowerCase().startsWith(lower))

    // Keep what the user actually typed, and add the rest of the old search
    return match ? typed + match.slice(typed.length) : null
  }

  // The list of earlier searches, shown under the box
  renderSearchHistory (query) {
    const state = this.props.state
    if (!state.find.historyOpen) return null

    const lower = query.toLowerCase()
    const history = this.searchHistory()
      .filter((entry) => !lower || entry.toLowerCase().includes(lower))

    if (history.length === 0) return null

    return (
      <div
        key='history' className='find-history'
        // Taking the focus off the box would close this list before the click
        // on it was delivered
        onMouseDown={(e) => e.preventDefault()}
      >
        {history.map((entry, i) => (
          <div
            key={'h' + i}
            className='find-history-item'
            role='button'
            onClick={() => dispatch('useSearchHistory', entry)}
          >
            {entry}
          </div>
        ))}
        <div
          className='find-history-clear'
          role='button'
          onClick={dispatcher('forgetSearchHistory')}
        >
          Clear
        </div>
      </div>
    )
  }

  // Show files grouped into folders, with per-file status and play buttons.
  // Only open folders are rendered, so a torrent with thousands of files costs
  // no more to draw than a torrent with ten.
  renderTorrentDetails (torrentSummary) {
    const state = this.props.state
    this.revealRow = null
    let filesElement
    if (torrentSummary.error || !torrentSummary.files) {
      let message = ''
      if (torrentSummary.error === 'path-missing') {
        // Special case error: this torrent's download dir or file is missing
        message = 'Missing path: ' + TorrentSummary.getFileOrFolder(torrentSummary)
      } else if (torrentSummary.error) {
        // General error for this torrent: just show the message
        message = torrentSummary.error.message || torrentSummary.error
      } else if (torrentSummary.status === 'paused') {
        // No file info, no infohash, and we're not trying to download from the DHT
        message = 'Failed to load torrent info. Click the download button to try again...'
      } else {
        // No file info, no infohash, trying to load from the DHT
        message = 'Downloading torrent info...'
      }
      filesElement = (
        <div key='files' className='files warning'>
          {message}
        </div>
      )
    } else {
      // Searching shows the files that match wherever they are, with the
      // folders they are in; otherwise the files are laid out as a tree
      const query = state.find.active ? state.find.query.trim() : ''
      const rows = query
        ? this.collectSearchRows(torrentSummary, query)
        : this.collectTreeRows(torrentSummary, FileTree.getTree(
          torrentSummary, state.saved.prefs.sortByName), 0, [])

      this.rowCount = rows.length
      this.revealRow = revealRowIn(rows, state.reveal, torrentSummary.infoHash)
      const range = this.visibleRange(rows.length)
      this.drawnRange = range

      // The rows above and below the ones drawn stand in as two empty rows
      // of the height they would have taken, so the scrollbar is the right
      // size and in the right place
      const drawn = []
      if (range.first > 0) drawn.push(spacerRow('top', range.first))
      for (let i = range.first; i < range.last; i++) {
        drawn.push(this.renderRow(torrentSummary, rows[i]))
      }
      if (range.last < rows.length) {
        drawn.push(spacerRow('bottom', rows.length - range.last))
      }

      filesElement = (
        <div key='files' className='files'>
          <table>
            <tbody ref={(elem) => { this.listBody = elem }}>
              {drawn}
            </tbody>
          </table>
        </div>
      )
    }

    return (
      <div key='details' className='torrent-details'>
        {this.renderFindBar(torrentSummary)}
        {filesElement}
      </div>
    )
  }

  /**
   * The search box, opened with Ctrl+F. It looks through the files of the
   * torrent that is open, by name and by the folder they are in.
   */
  renderFindBar (torrentSummary) {
    const state = this.props.state
    if (!state.find.active) return null

    const query = state.find.query.trim()
    const matches = query ? this.matchesFor(torrentSummary, query).length : null

    return (
      // Clicks and right-clicks belong to the box, not to the torrent row
      // it sits in, which would otherwise fold itself away under it
      <div
        key='find' className='find-bar'
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.stopPropagation()}
      >
        <i className='icon'>search</i>
        <input
          className='find-input'
          type='text'
          autoFocus
          placeholder='Search this torrent'
          value={state.find.query}
          onFocus={dispatcher('openSearchHistory')}
          onBlur={dispatcher('closeSearchHistory')}
          onChange={(e) => {
            const input = e.target
            const typed = input.value

            // Fill in the rest of an earlier search, with the added part
            // selected so that typing on simply replaces it
            const filled = this.completionFor(typed)
            dispatch('setFindQuery', filled || typed)

            if (filled) {
              window.requestAnimationFrame(() => {
                try {
                  input.setSelectionRange(typed.length, filled.length)
                } catch (err) {}
              })
            }
          }}
          onContextMenu={(e) => {
            e.preventDefault()
            e.stopPropagation()
            dispatch('openTextContextMenu')
          }}
          onKeyDown={(e) => {
            // Rubbing characters out must not be undone by filling them
            // straight back in
            this.deletingText = e.key === 'Backspace' || e.key === 'Delete'

            if (e.key === 'Escape') {
              if (state.find.historyOpen) dispatch('closeSearchHistory')
              else dispatch('closeFind')
            }
            if (e.key === 'Enter') {
              // The search is made as it is typed, so Enter is the user
              // saying they are done: keep it, and let the box go, rather
              // than leaving the cursor sitting in it
              dispatch('rememberSearch')
              dispatch('closeSearchHistory')
              e.target.blur()
            }
            if (e.key === 'ArrowDown') dispatch('toggleSearchHistory')
            e.stopPropagation()
          }}
        />
        <span className='find-count'>
          {matches == null
            ? ''
            : matches === 1 ? '1 file' : matches + ' files'}
        </span>
        {state.saved.prefs.searchHistory === false
          ? null
          : (
            <i
              className={'icon find-history-toggle' +
                (state.find.historyOpen ? ' active' : '')}
              title='Searches you have made before'
              role='button'
              onMouseDown={(e) => e.preventDefault()}
              onClick={dispatcher('toggleSearchHistory')}
            >
              history
            </i>
            )}
        <i
          className='icon find-close'
          title='Close the search'
          role='button'
          onClick={dispatcher('closeFind')}
        >
          close
        </i>
        {this.renderSearchHistory(query)}
      </div>
    )
  }

  /**
   * What searching shows: every file that matches, each one still inside the
   * folders it lives in, so a hit several folders down can be seen for where
   * it is. Folders with nothing matching inside them are left out, and the
   * ones that are shown are open whether or not they were open before: the
   * search is what decides what is on screen, not the folder buttons.
   *
   * The whole tree is walked once, from the bottom up, so a torrent of
   * thousands of files costs one pass however deep its folders go.
   */
  collectSearchRows (torrentSummary, query) {
    const matches = this.matchesFor(torrentSummary, query)
    if (matches.length === 0) return [{ empty: true }]

    const wanted = new Set(matches.map(match => match.index))
    const state = this.props.state
    const tree = FileTree.getTree(torrentSummary, state.saved.prefs.sortByName)

    const rows = []
    collectMatchingRows(tree, 0, wanted, rows)
    return rows
  }

  // Walks the folder tree and collects the rows that are currently visible:
  // a folder's contents only show up once that folder has been opened
  collectTreeRows (torrentSummary, node, depth, rows) {
    const state = this.props.state
    const infoHash = torrentSummary.infoHash

    const expanded = state.folderExpanded || {}
    node.folders.forEach((folder) => {
      const isExpanded = !!expanded[FileTree.getFolderKey(infoHash, folder.key)]
      rows.push({ folder, depth, isExpanded })
      if (isExpanded) this.collectTreeRows(torrentSummary, folder, depth + 1, rows)
    })

    node.files.forEach((entry) => {
      rows.push({ file: entry.file, index: entry.index, depth })
    })

    return rows
  }

  // Turns one of those descriptions into the row it stands for
  renderRow (torrentSummary, row) {
    if (row.empty) {
      return (
        <tr key='no-matches' className='file-row disabled'>
          <td className='col-icon' />
          <td className='col-name'>Nothing in this torrent matches</td>
          <td className='col-progress' />
          <td className='col-size' />
          <td className='col-preload' />
          <td className='col-select' />
        </tr>
      )
    }
    if (row.folder) {
      return this.renderFolderRow(torrentSummary, row.folder, row.depth,
        row.isExpanded, row.searching)
    }
    return this.renderFileRow(torrentSummary, row.file, row.index, row.depth)
  }

  // Looking through every file of a torrent is not something to do twice in
  // one draw: the find bar wants the number and the list wants the files
  matchesFor (torrentSummary, query) {
    const key = torrentSummary.infoHash + '|' + query + '|' +
      (torrentSummary.files || []).length
    if (this.matches && this.matches.key === key) return this.matches.found
    const found = matchingFiles(torrentSummary, query)
    this.matches = { key, found }
    return found
  }

  // A collapsible folder, like a row in a file explorer. Collapsed by default.
  renderFolderRow (torrentSummary, node, depth, isExpanded, searching) {
    const infoHash = torrentSummary.infoHash
    const fileCount = node.fileCount
    const size = node.byteCount > 0 ? prettyBytes(node.byteCount) : null

    return (
      <tr
        key={'folder-' + node.key}
        className={'folder-row' + (isExpanded ? ' expanded' : '') +
          (searching ? ' searching' : '')}
        // A folder shown because the search found something inside it is open
        // because of that, so there is nothing for clicking it to close
        onClick={searching
          ? stopClick
          : dispatcher('toggleFolder', infoHash, node.key)}
      >
        <td className='col-icon' />
        <td className='col-name' style={{ paddingLeft: indentFor(depth) }}>
          <i className='icon chevron'>{isExpanded ? 'expand_more' : 'chevron_right'}</i>
          <i className='icon folder'>{isExpanded ? 'folder_open' : 'folder'}</i>
          <span className='folder-name'>{node.name}</span>
        </td>
        <td className='col-progress' />
        <td className='col-size'>
          {size && <span className='folder-size'>{size}</span>}
          <span className='folder-files'>
            {(size ? ' · ' : '') +
              (fileCount === 1 ? '1 file' : fileCount + ' files')}
          </span>
        </td>
        <td className='col-preload'>
          {this.renderFolderPreloadButton(torrentSummary, node)}
        </td>
        <td className='col-select' />
      </tr>
    )
  }

  // Show a single torrentSummary file in the details view for a single torrent
  renderFileRow (torrentSummary, file, index, depth) {
    const state = this.props.state
    const infoHash = torrentSummary.infoHash

    // How much of the file do we have? This is only ever non-zero for the file
    // being previewed right now: its data is deleted as soon as we're done.
    let isDone = false
    let progress = ''
    const fileProg = torrentSummary.progress &&
      torrentSummary.progress.files &&
      torrentSummary.progress.files[index]
    let fraction = 0
    if (fileProg && fileProg.numPieces > 0) {
      isDone = fileProg.numPiecesPresent === fileProg.numPieces
      fraction = fileProg.numPiecesPresent / fileProg.numPieces
      progress = Math.floor(100 * fraction) + '%'
    }

    // Is this the file we're downloading right now, and is it the one that was
    // played last? The second is how the list shows where the user left off.
    const isStreaming = !!state.streaming &&
      state.streaming.infoHash === infoHash &&
      state.streaming.fileIndex === index
    const isLastPlayed = !!state.lastPlayed &&
      state.lastPlayed.infoHash === infoHash &&
      state.lastPlayed.fileIndex === index

    // Did the user ask for this file ahead of watching it?
    const preloads = state.preloads.get(infoHash)
    const isPreloading = !!preloads && preloads.has(index)

    // Where the user got to in this video last time
    const hasPosition = PlaybackPosition.hasProgress(file) && !PlaybackPosition.isFinished(file)
    const watched = PlaybackPosition.isWatched(file)

    let positionElem
    if (hasPosition) {
      // Radial progress bar. 0% = start from 0:00, 270% = 3/4 of the way thru
      positionElem = this.renderRadialProgressBar(PlaybackPosition.getFraction(file))
    }

    const isPlayable = TorrentPlayer.isPlayable(file)
    const isImage = TorrentPlayer.isImage(file)

    let icon
    let handleClick
    if (isPlayable) {
      // Playable? Clicking it downloads just this file and shows it
      icon = isImage ? 'image' : 'play_arrow'
      handleClick = dispatcher('playFile', infoHash, index)
    } else {
      icon = 'description' /* file icon, opens in OS default app */
      handleClick = isDone
        ? dispatcher('openPath', infoHash, index)
        : (e) => e.stopPropagation() // noop if file is not ready
    }

    // A file we can't show and don't have can't be opened at all
    const rowClass = (!isPlayable && !isDone) ? 'disabled' : ''

    const isRevealed = !!state.reveal &&
      state.reveal.infoHash === infoHash && state.reveal.index === index

    const classes = ['file-row']
    if (isRevealed) classes.push('revealed')
    if (isStreaming) classes.push('streaming')
    if (isLastPlayed) classes.push('last-played')
    if (file.played) classes.push('played')
    if (hasPosition) classes.push('in-progress')

    return (
      <tr
        key={'file-' + index}
        className={classes.join(' ')}
        onClick={handleClick}
        onContextMenu={dispatcher('openFileContextMenu', infoHash, index)}
      >
        <td className={'col-icon ' + rowClass}>
          {positionElem}
          <i className='icon'>{icon}</i>
        </td>
        <td className={'col-name ' + rowClass} style={{ paddingLeft: indentFor(depth) }}>
          <div className='file-name ellipsis'>{file.name}</div>
          {hasPosition ? this.renderWatchProgress(file) : null}
        </td>
        <td className={'col-progress ' + rowClass}>
          {isStreaming ? progress : ''}
        </td>
        <td className={'col-size ' + rowClass}>
          {prettyBytes(file.length)}
        </td>
        <td className='col-preload'>
          {isPlayable
            ? this.renderPreloadButton(infoHash, index, isPreloading, isDone, fraction)
            : null}
        </td>
        <td className='col-select'>
          {watched
            ? (<i className='icon played-check' title='You have watched this'>check</i>)
            : null}
        </td>
      </tr>
    )
  }

  /**
   * The cloud button on a file row: fetch this video now, so it is ready to
   * watch later, without opening the player. Clicking it again stops. While it
   * is coming down, a ring around the cloud fills up.
   */
  renderPreloadButton (infoHash, index, isPreloading, isDone, fraction) {
    return this.renderCloud(isPreloading, isDone, fraction, {
      idle: 'Download this file now, without playing it',
      busy: 'Downloading %, click to stop',
      done: 'Downloaded, ready to play'
    }, () => dispatch('togglePreloadFile', infoHash, index))
  }

  /**
   * The same button on a folder, which fetches every video inside it. The ring
   * shows how far along the whole folder is.
   */
  renderFolderPreloadButton (torrentSummary, node) {
    const state = this.props.state
    const infoHash = torrentSummary.infoHash
    const indexes = playableIndexesIn(node, torrentSummary)
    if (indexes.length === 0) return null

    const preloads = state.preloads.get(infoHash)
    const chosen = indexes.filter(i => preloads && preloads.has(i))
    const isPreloading = chosen.length === indexes.length

    // How far along the folder is, counted in pieces across its videos
    const files = (torrentSummary.progress && torrentSummary.progress.files) || []
    let pieces = 0
    let present = 0
    indexes.forEach(i => {
      const fileProg = files[i]
      if (!fileProg || !fileProg.numPieces) return
      pieces += fileProg.numPieces
      present += fileProg.numPiecesPresent
    })
    const fraction = pieces > 0 ? present / pieces : 0
    const isDone = pieces > 0 && present === pieces

    return this.renderCloud(isPreloading, isDone, fraction, {
      idle: 'Download every video in this folder',
      busy: 'Downloading this folder, %, click to stop',
      done: 'Downloaded, ready to play'
    }, () => dispatch('togglePreloadFolder', infoHash, indexes))
  }

  // The cloud itself, with its ring, however it was asked for
  renderCloud (isPreloading, isDone, fraction, titles, onToggle) {
    const done = isPreloading && isDone

    let title
    if (done) title = titles.done
    else if (isPreloading) title = titles.busy.replace('%', Math.floor(100 * fraction) + '%')
    else title = titles.idle

    const classes = ['preload']
    if (isPreloading) classes.push('active')
    if (done) classes.push('done')

    return (
      <span
        className={classes.join(' ')}
        title={title}
        role='button'
        aria-label={title}
        onClick={(e) => {
          e.stopPropagation()
          onToggle()
        }}
      >
        {isPreloading && !done ? renderPreloadRing(fraction) : null}
        <i className='icon'>{done ? 'cloud_done' : 'cloud_download'}</i>
      </span>
    )
  }

  // "12:34 / 45:00" with a thin bar, under a video the user started but has
  // not finished
  renderWatchProgress (file) {
    const fraction = PlaybackPosition.getFraction(file)
    return (
      <div key='watch-progress' className='watch-progress'>
        <div className='watch-bar'>
          <div className='watch-bar-fill' style={{ width: (fraction * 100) + '%' }} />
        </div>
        <span className='watch-time'>
          {formatPosition(file.currentTime)} / {formatPosition(file.duration)}
        </span>
      </div>
    )
  }

  /**
   * "Continue watching": the videos stopped partway through, most recent first,
   * so they can be picked straight back up.
   */
  renderContinueWatching () {
    const state = this.props.state
    const entries = PlaybackPosition.getContinueWatching(state)
    if (entries.length === 0) return null

    const items = entries.map(({ torrentSummary, file, index }) => {
      const fraction = PlaybackPosition.getFraction(file)
      return (
        <div
          key={torrentSummary.infoHash + ':' + index}
          className='continue-item'
          title={torrentSummary.name + ' — ' + file.name}
          onClick={dispatcher('playFile', torrentSummary.infoHash, index)}
          onContextMenu={dispatcher('openFileContextMenu', torrentSummary.infoHash, index)}
          role='button'
        >
          <div className='continue-name ellipsis'>{file.name}</div>
          <div className='continue-torrent ellipsis'>{torrentSummary.name}</div>
          <div className='watch-bar'>
            <div className='watch-bar-fill' style={{ width: (fraction * 100) + '%' }} />
          </div>
          <div className='continue-time'>
            {formatPosition(file.currentTime)} / {formatPosition(file.duration)}
          </div>
        </div>
      )
    })

    return (
      <div key='continue-watching' className='continue-watching'>
        <div className='continue-heading'>Continue watching</div>
        <div className='continue-row'>{items}</div>
      </div>
    )
  }

  renderRadialProgressBar (fraction, cssClass) {
    const rotation = 360 * fraction
    const transformFill = { transform: 'rotate(' + (rotation / 2) + 'deg)' }
    const transformFix = { transform: 'rotate(' + rotation + 'deg)' }

    return (
      <div key='radial-progress' className={'radial-progress ' + cssClass}>
        <div className='circle'>
          <div className='mask full' style={transformFill}>
            <div className='fill' style={transformFill} />
          </div>
          <div className='mask half'>
            <div className='fill' style={transformFill} />
            <div className='fill fix' style={transformFix} />
          </div>
        </div>
        <div className='inset' />
      </div>
    )
  }
}

// The columns of the file list, in order. Every row has all six, so the
// table's widths never depend on which row happens to be drawn first.
const COLUMNS = [
  'col-icon', 'col-name', 'col-progress', 'col-size', 'col-preload', 'col-select'
]

// How far a row at this depth in the folder tree is indented, in pixels
function indentFor (depth) {
  return depth * 18
}

function getErrorMessage (torrentSummary) {
  const err = torrentSummary.error
  if (err === 'path-missing') {
    return (
      <span key='path-missing'>
        Path missing.<br />
        Fix and restart the app, or delete the torrent.
      </span>
    )
  }
  return 'Error'
}

/**
 * The files of a torrent that match what was typed into the search box.
 *
 * Every word has to appear somewhere in the file's path, so "pmv aard" finds
 * "Aardstyle/In Our Heads PMV.mp4" however the words are ordered.
 */
// Stands in for the rows that are not drawn, so the list is as tall as it
// would be if they all were.
//
// It carries the same six cells as a real row, empty, rather than one cell
// spanning all six. The table lays itself out from the first row it has, and
// once the list is scrolled far enough for a spacer to be that row, a single
// spanning cell left the browser to divide the width evenly: every column came
// out the same size and the file names jumped to the right.
function spacerRow (where, count) {
  return (
    <tr
      key={'spacer-' + where}
      className='row-spacer'
      style={{ height: count * ROW_HEIGHT }}
    >
      {COLUMNS.map(name => <td key={name} className={name} />)}
    </tr>
  )
}

function matchingFiles (torrentSummary, query) {
  return FileSearch.matchingFiles(torrentSummary, query)
}

// For a row that does nothing when clicked, where the click must still not
// reach the torrent underneath, which would fold itself away
function stopClick (e) {
  e.stopPropagation()
}

// Where in the list the file that "Take to location" asked for has ended up,
// or null when it is not this torrent's list or is not in it
function revealRowIn (rows, reveal, infoHash) {
  if (!reveal || reveal.infoHash !== infoHash) return null
  const at = rows.findIndex((row) => !row.folder && row.index === reveal.index)
  return at < 0 ? null : at
}

/**
 * Adds the rows for one folder of a search: the files in it that match, and
 * the folders under it that hold a match somewhere. Returns whether anything
 * matched inside, which is how a folder with nothing in it is left out
 * without walking its contents twice.
 *
 * The rows of a folder are gathered before the folder's own row is known to
 * be wanted, so they are built to one side and only then added on.
 */
function collectMatchingRows (node, depth, wanted, rows) {
  let found = false

  node.folders.forEach((folder) => {
    const inside = []
    if (!collectMatchingRows(folder, depth + 1, wanted, inside)) return
    rows.push({ folder, depth, isExpanded: true, searching: true })
    rows.push(...inside)
    found = true
  })

  node.files.forEach((entry) => {
    if (!wanted.has(entry.index)) return
    rows.push({ file: entry.file, index: entry.index, depth })
    found = true
  })

  return found
}

// Every video or image inside a folder, however deeply nested
function playableIndexesIn (node, torrentSummary) {
  const indexes = []

  const walk = (folder) => {
    folder.files.forEach(entry => {
      if (TorrentPlayer.isPlayable(entry.file)) indexes.push(entry.index)
    })
    folder.folders.forEach(walk)
  }
  walk(node)

  return indexes
}

// The ring that fills up around the cloud button as the file comes down
function renderPreloadRing (fraction) {
  const radius = 10
  const circumference = 2 * Math.PI * radius
  const filled = Math.max(0, Math.min(1, fraction))

  return (
    <svg className='preload-ring' viewBox='0 0 24 24' key='preload-ring'>
      <circle className='preload-ring-track' cx='12' cy='12' r={radius} />
      <circle
        className='preload-ring-fill'
        cx='12'
        cy='12'
        r={radius}
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - filled)}
      />
    </svg>
  )
}
