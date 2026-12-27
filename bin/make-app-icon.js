#!/usr/bin/env node

/**
 * Turns the drawings in bin/app-icon/ into the app's icon: static/StreamTorrent.ico
 * and static/StreamTorrent.png. Electron does the drawing, so there is no image
 * library to install:
 *
 *   node_modules/electron/dist/electron.exe bin/make-app-icon.js
 *
 * The small sizes have drawings of their own, because the full one turns to mush
 * when it is shrunk that far. Run bin/make-loading-gif.js afterwards: the picture
 * the installer shows has the icon in it.
 */

const { app, BrowserWindow } = require('electron')
const fs = require('fs')
const path = require('path')

const encodeIco = require('./encode-ico')

const DRAWINGS_PATH = path.join(__dirname, 'app-icon')
const STATIC_PATH = path.join(__dirname, '..', 'static')

// Sizes that go inside the .ico, and the drawing each one is made from. Windows
// picks whichever size it needs.
const DRAWINGS = {
  16: '16.svg',
  24: '24.svg',
  32: '32.svg',
  48: '48.svg',
  64: '64-and-up.svg',
  128: '64-and-up.svg',
  256: '64-and-up.svg'
}
const PNG_SIZE = 256

// Runs in the page: draws one picture at exactly the size asked for
async function draw (uri, size) {
  const image = new Image() // eslint-disable-line no-undef
  image.src = uri
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  canvas.getContext('2d').drawImage(image, 0, 0, size, size)
  return canvas.toDataURL('image/png')
}

// Not needed for a few small pictures, and it can fail in a hidden window
app.disableHardwareAcceleration()

async function main () {
  await app.whenReady()
  const win = new BrowserWindow({ show: false })
  await win.loadURL('about:blank')

  const images = []
  for (const [size, file] of Object.entries(DRAWINGS)) {
    const svg = fs.readFileSync(path.join(DRAWINGS_PATH, file))
    const uri = 'data:image/svg+xml;base64,' + svg.toString('base64')
    const dataURL = await win.webContents.executeJavaScript(
      `(${draw})(${JSON.stringify(uri)}, ${size})`)
    images.push({
      size: Number(size),
      png: Buffer.from(dataURL.split(',')[1], 'base64')
    })
  }

  const base = path.join(STATIC_PATH, 'StreamTorrent')
  fs.writeFileSync(base + '.ico', encodeIco(images))
  fs.writeFileSync(base + '.png', images.find(i => i.size === PNG_SIZE).png)
  console.log('wrote ' + base + '.ico and .png')
}

main().then(() => app.quit(), err => {
  console.error(err)
  app.exit(1)
})
