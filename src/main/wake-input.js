/**
 * Brings out the window Windows routes a window's mouse input through.
 *
 * Chromium keeps that window - a child of the window it belongs to - hidden
 * when a window is shown without being activated, and hides it again every
 * time the window is put away. The window is then drawn, sits in the right
 * place and at the top of the pile, and the hit test lands on it, but nothing
 * inside it ever hears the press: every button on the player's bars was dead
 * until the player was resized or taken full screen and back, which is what
 * used to put it right.
 *
 * A change of size is what brings it out, so the window is stretched by a
 * pixel and put straight back. Both happen before anything is drawn, so
 * nothing is seen to move.
 *
 * Every window shown with showInactive() needs this, both when it is first
 * loaded and on each show after a hide.
 */
module.exports = function wakeInput (win) {
  if (!win || win.isDestroyed() || !win.isVisible()) return

  const bounds = win.getBounds()
  win.setBounds(Object.assign({}, bounds, { height: bounds.height + 1 }))
  win.setBounds(bounds)
}
