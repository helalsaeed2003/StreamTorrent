# Changelog

All notable changes to StreamTorrent are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the version
numbers follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html),
with one addition: a small fix carries a fourth part, as in 0.98.8.1, so that
a build can be told from the one before it without claiming a release of its
own. Comparisons are made on the first three parts.

## [0.98.8.4] - 2026-12-27

### Changed

- **A new icon.** Three electrons race round a nucleus of three, and the near
  side of their paths makes the play button. It takes the place of one that was
  close to the Electron logo, and points right, as play does. The taskbar and
  other small sizes have drawings of their own, so they stay sharp.

## [0.98.8.3] - 2026-12-23

### Fixed

- **Episodes played out of order in some torrents.** Finishing episode 1 led to
  episode 3, or episode 5 to episode 1. The list on screen is sorted by name,
  but Next, Previous and autoplay went by the order the torrent holds its files
  in, which can be any order at all: one of these had episode 2 ahead of
  episode 1. They now follow the list as it is shown, including during a search
  and when sorting by name is turned off. 0.98.8.1 put the jump from episode 1
  to episode 3 down to the end of an episode being reported twice; this is what
  it really was.
- A search left open in one torrent no longer decides what comes next in
  another one, and opening a file the search did not find no longer stops Next
  from following the search afterwards.
- The play button on a torrent that has not been opened yet starts the first
  video in the list, rather than whichever the torrent happens to hold first.
  Files outside any folder are taken before the ones inside one, so a folder of
  extras listed above the episodes does not get played in their place.
- **Small fixes are offered as updates.** The app only looked at the first three
  parts of a version, so a copy of 0.98.8 took 0.98.8.3 for the same thing and
  said it was the newest. It looks at all four now, and shows all four. This
  works from this version on: 0.98.8 itself still has to be updated by
  downloading the installer.

## [0.98.8.2] - 2026-12-22

### Fixed

- The next episode starts playing by itself. It used to load and then wait,
  paused, until play was pressed.
- The seek bar no longer answers to the empty space underneath it.
- The player's bars go away with the mouse resting on them, after three seconds
  without it moving. They used to stay up for as long as it was there.
- The bars go away with the speed, subtitle or audio menu open too, and take the
  menu with them, after six seconds without the mouse moving.

## [0.98.8.1] - 2026-12-15

### Fixed

- **The bars took no presses after a video was opened**, again. Clicking the
  picture still paused, so the page behind the bars was hearing the mouse
  perfectly well while the bars themselves heard nothing, and only resizing
  the window brought them back. The two answers that worked before - putting
  the bars back on top, and bringing out the window their mouse input goes
  through - are now both applied once more at the one moment that was never
  covered: when mpv reports that it has the file open and the picture
  appears. Before that there is no video window in its final place and no
  picture, which is why opening a player with nothing playing never showed
  the fault. Both are cheap and do nothing when all is already well.
- **The end of an episode skipped the next one and wrote it off as watched.**
  When one finished, the one after next started, and the episode in between
  was marked as watched to the end without ever being shown. mpv is told to
  keep its window open at the end of a file, so it sits on the last frame
  with the end still reported rather than closing. Starting the next file
  takes a moment - the engine has to be told which file to fetch and the
  server asked for it - and in that moment mpv can report the end a second
  time for the file that has just finished. The length and position it is
  judged by still belong to that file, so the second report looked exactly
  like a real end: it stepped on again, and marked whatever was by then open
  as finished. An end is now acted on once, and only the next file loading
  allows another. The player is also told which file an end belongs to, so a
  late one can no longer be written against the file that followed it.

## [0.98.8] - 2026-12-15

### Added

- **"Take to location" on a search result.** Right-clicking a file the search
  found offers to go to it: the search closes, the folders it lives in open,
  and the list scrolls to it and marks it for a moment so it can be picked
  out from the rows around it.

### Changed

- **A search shows the folders a file is in.** A hit several folders down was
  listed on its own, with nothing to say where in the torrent it was. The
  folders leading down to it are shown above it now, and folders with nothing
  matching inside them are left out. They are open because the search put
  them there rather than because they were opened, so clicking one does
  nothing.
- **A search belongs to the torrent it was made in.** Opening another torrent,
  or closing the one being searched, closes the search rather than carrying
  what was typed over to a torrent it was never meant for.
- **Pictures are fetched behind as well as ahead.** Going back through a
  folder waited for the download every time, having thrown away what had just
  been passed. The setting in Preferences, under the image viewer, now reads
  either way: five means the next five and the last five. It arrives as five
  rather than the ten it used to be, since it is now asked for twice over.

### Fixed

- **None of the player's controls answered after opening a video**, until the
  player was resized or taken full screen and back. The bars are windows of
  their own, and Windows routes a window's mouse input through a child window
  that Chromium leaves hidden when a window is shown without being activated.
  The bar was drawn, sat in the right place and at the top of the pile, and
  the hit test landed on it, but nothing inside it ever heard the press. A
  change of size is what brings that child window out, which is exactly what
  resizing the player by hand did. It is brought out now whenever a bar is
  shown, and again once the bar's own page has loaded, since there is nothing
  to bring out before that. The ordering fix in 0.98.7 put the bars above the
  picture, which they needed, but it was not what was swallowing the presses.
- **The speed and subtitle menus went dead after being used once.** Opening
  one, changing something and closing it left every row, button and slider in
  it unresponsive the next time it was opened. The menu is a window of its
  own too, shown the same way the bars are, and it is hidden and shown again
  every time it is opened, which hides that child window afresh each time.
  The first opening escaped it because placing the panel changed its size.
  Every opening now brings the child window out deliberately; the menu and
  the bars share one helper rather than each keeping a copy.
- Pressing anywhere outside the search box left it holding the keyboard, so
  keys meant for the app were typed into the search instead. The box lets go
  when something else is pressed. The search itself stays open: the close
  button and Escape are what shut it.
- The up and down arrows on the seconds box in the picture viewer were drawn
  by the browser in its own colours - dark on white, against a dark bar.
  They are the app's own now, in the colours of the bar around them.

## [0.98.7] - 2026-12-06

### Changed

- **Two copies of the app running at once no longer undo each other's work.**
  Both held the whole list in memory and wrote it out whole, so a torrent added
  in one window vanished as soon as the other window saved, and closing both
  left whichever closed last in charge. Each copy now remembers what the file
  held when it last read or wrote it, and lays only its own additions,
  removals and setting changes over the file as it stands. It also watches the
  file, so a torrent added in one window turns up in the other within a second
  rather than at the next start. A torrent both copies have is still written as
  the copy doing the saving has it, so the last window to save decides where a
  video was left off. A torrent being played or streamed here is kept even if
  another copy removes it.

### Fixed

- The item names in a torrent's file list shifted to the right while scrolling.
  The list only builds the rows on screen and stands in for the rest with a
  single tall row, and the table takes its column widths from whatever row
  comes first, which was that stand-in. The stand-in rows now carry the same
  cells as a real one.
- None of the player's controls could be pressed after opening a video: the
  seek bar, pause, back, speed and subtitle buttons all did nothing until going
  full screen and back. The video window was being put in order against the
  main window before it was shown, and showing it afterwards put it over the
  bars, which were then left taking none of the presses.
- The handle on the seek bar sat to the left of the point it marked, by half
  its own width. It was being placed by its left edge rather than its centre.

## [0.98.6] - 2026-11-27

### Changed

- **The files inside a torrent are listed by name**, counting numbers as
  numbers, so part 2 comes before part 10. A torrent that lists its own files
  back to front no longer reads back to front. Folders were already listed
  this way. There is a setting for it in Preferences, under "Files in a
  torrent", as well as the item on a torrent's right-click menu.

### Fixed

- The sliders in the subtitle and speed menus could not be dragged: the handle
  jumped to where it was clicked and stayed there. Every move sent the new
  value to the player, whose answer drew the menu again and threw away the very
  handle being dragged. The menu now waits until the handle is let go.
- A menu left open stayed on screen after clicking away from the app, if it had
  been clicked in first. The main window had lost the focus long before and
  sent no second word of it.
- In full screen, pressing anything on the bars brought the Windows taskbar out
  in front of the picture. The bars are windows of their own, and activating a
  window that is not the full-screen one is what makes Windows do that. They
  no longer take the focus at all: a press on one works on mouse events, which
  a window that cannot be activated still receives.
- The bars jumped back up for a moment after going away. A window appearing or
  going away under the pointer makes Chromium report a mouse move although the
  pointer has not moved, which was taken for someone reaching for the controls.

## [0.98.5] - 2026-11-16

### Pictures

- **Keys for stepping through a folder.** Left and right, or A and D, move one
  picture; up and down, or W and S, move ten; space starts and stops the
  slideshow; F fills the screen. A jump of ten past either end lands on the
  last picture there is rather than doing nothing.
- **A row of buttons in the middle of the bar** — ten back, one back, play,
  one on, ten on — with "17 of 3809" beside them, so a folder has a position
  and a length rather than only a next and a previous.
- **A slideshow**, at a number of seconds you set in the bar itself or in
  Preferences. It stops at the end of the folder instead of looping, and any
  step of your own restarts the wait so a slide is never cut short.
- **Zoom.** The wheel zooms around the pointer, double click goes in and back
  out, and dragging moves the picture exactly as far as the pointer moves.
- **Filling the window**, top to bottom, with a button on the bar. The edges
  of a picture shaped differently from the window are cut off, which is what
  filling it means.
- **The next pictures are fetched while you look at this one**, ten by
  default, set in Preferences. They are asked for from the torrent rather
  than fetched over HTTP: the built-in server holds a connection open until a
  file arrives and a browser allows only six to one host, so fetching ahead
  that way starved the picture on screen.

### Torrents

- Folder rows say how big a folder is, not only how many files are in it:
  "71 GB · 129 files".

### Fixed

- Dragging a picture ended in "Please go back to the torrent list before
  creating a new torrent". Chromium was dragging the picture out of the app
  and the drop landed back on the window as a file.
- A zoomed picture lurched while it was being dragged. Once it had moved far
  enough the pointer was no longer over it, so the moves stopped arriving
  until the pointer caught up with it again.
- Pictures are no longer drawn behind the bar along the bottom.

## [0.98.4] - 2026-11-15

### Changed

- **The installer asks, instead of the app.** Setup now has the page every
  Windows installer has — a desktop shortcut, a Start menu shortcut, opening
  `.torrent` files, opening `magnet:` links — with a folder page before it.
  The window that used to appear over the app after the first start is gone.
  The answers are carried out the first time the app runs, because a shortcut
  has to be named the way the app names it and a file association has to be
  written by a program running as you.
- **Torrent files and magnet links are now two settings, not one.** Either can
  be taken without the other, on that page and in Preferences. A config that
  answered for both keeps that answer.

### Fixed

- The setup questions never appeared at all with the new installer: the app
  waited for a flag that only the old Squirrel installer passed.
- Uninstalling left the shortcuts, the registered file types and the entry in
  Windows' Default apps list behind. The uninstaller now takes back everything
  it put there, and still leaves the torrent list and watch progress alone.

## [0.98.3] - 2026-11-13

First public release. StreamTorrent is a fork of
[WebTorrent Desktop](https://github.com/webtorrent/webtorrent-desktop) 0.24.0;
what follows is what is different, and what the first release can do.

### Watching

- **Embedded mpv video engine.** Video no longer goes through the browser's
  `<video>` tag. mpv runs as its own process and draws into a window placed
  over the page, so HEVC, 10-bit, EAC3, DTS, `.mkv`, `.avi`, `.wmv` and
  embedded ASS/SRT subtitles all play as they are, with nothing to install.
- **A seek bar that tells the truth.** The red part shows the stretches of the
  file that have actually arrived, as separate segments. A torrent does not
  arrive front to back, so a single bar growing from the left said nothing
  useful once you had skipped.
- **Scrubbing follows the pointer.** Dragging the handle moves it with the
  mouse rather than with whatever mpv last reported, and the video is held
  still while the handle is held, so the picture no longer jumps between where
  you are pointing and where it had got to.
- **Pick up where you left off.** A video you stopped partway through offers to
  carry on from that point. The offer waits for the video to load before it
  appears, so a slow torrent does not use it up over a black screen, and it
  comes back if you watch the same video again later.
- **Continue watching.** A row at the top of the list of everything you are
  partway through, most recent first.
- **Player menus over the video** for subtitles, audio tracks and playback
  speed, each in its own window so they can be drawn on top of mpv's output.
- Playback speed from 0.25× to 4×, stepped with `<` and `>`.
- Subtitle files can be added by hand; the choice, the audio track and the
  subtitle timing are remembered per file.

### Getting around a torrent

- **Files as a folder tree.** A torrent's files are shown the way a file
  explorer shows them, collapsed by default. Only the folders you open are
  drawn, so a torrent with 177,000 files in it opens as quickly as one with
  five.
- **Search inside a torrent** with `Ctrl+F`, matching file and folder names.
  The box remembers the last five searches, offers to finish what you are
  typing, and can be turned off in Preferences.
- **Preload.** A cloud button beside any file or folder fetches it in the
  background while you carry on.
- **Reorder** the list by dragging a torrent by its title.
- Folders start closed every time the app opens, rather than reopening
  wherever they were left.

### Windows

- **Installer** that asks, once, which shortcuts to make and whether to open
  `.torrent` files and `magnet:` links with StreamTorrent — and then actually
  takes those associations, by writing a correctly signed Windows `UserChoice`
  entry rather than only registering and hoping.
- Desktop and Start menu shortcuts written directly, so the Start menu entry
  appears where the Start menu looks for it.
- Nothing is drawn over the taskbar icon while downloading.
- A portable build that keeps its settings in a `Portable Settings` folder
  beside the executable.

### Speed

- The file list draws only the rows on screen. With a large torrent fully
  expanded this took a redraw from 366 ms to 2.5 ms, the page from 213,144
  elements to 661, and the window's memory from 1275 MB to 190 MB.
- The settings file is written without indentation, off the interface thread,
  and the saves that run on a timer do nothing when nothing has changed.
- The progress report passed between the torrent engine and the window no
  longer carries the torrent's bitfield or per-file piece numbers, which
  nothing read.

### Fixed

- A torrent that had just been added would sit at no peers for ever. With
  nothing selected the engine counted it as finished, and a finished torrent
  turns away every peer its trackers offer; asking for a file afterwards did
  not undo that. Asking for something now makes it look again.
- A short, wrong duration reported by mpv while a file was still arriving could
  mark a video as watched to the end and throw away the point you had reached.
- Finishing the setup window no longer freezes the app for several seconds.
- The default-torrent-app setting took effect but Windows kept opening the old
  program, because the user's own choice outranks registration.

### Privacy

- Nothing phones home. No telemetry, no announcement check, no update feed
  other than this repository's own releases.
- A fresh install starts empty — no bundled torrents, no history, no
  preferences carried over from anyone.
- Everything downloaded is deleted when the app quits.

[0.98.6]: https://github.com/helalsaeed2003/StreamTorrent/releases/tag/v0.98.6
[0.98.5]: https://github.com/helalsaeed2003/StreamTorrent/releases/tag/v0.98.5
[0.98.4]: https://github.com/helalsaeed2003/StreamTorrent/releases/tag/v0.98.4
[0.98.3]: https://github.com/helalsaeed2003/StreamTorrent/releases/tag/v0.98.3
