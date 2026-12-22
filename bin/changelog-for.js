#!/usr/bin/env node
/**
 * Prints the CHANGELOG section for one version, for the release notes.
 *
 *   node bin/changelog-for.js 0.98.3
 *   node bin/changelog-for.js v0.98.3 > notes.md
 *
 * It takes everything under the "## [0.98.3] - date" heading up to the next
 * "## " heading, with the link definitions at the bottom left out. If there
 * is no section for that version it says so and exits 1, so a release is not
 * published with empty notes by accident.
 *
 * A small fix, such as 0.98.8.3, comes with the ones before it: the sections
 * for 0.98.8.2 and 0.98.8.1 follow its own, each under its number, since those
 * may never have had a release of their own.
 */

const fs = require('fs')
const path = require('path')

const wanted = String(process.argv[2] || '').replace(/^v/, '').trim()
if (!wanted) {
  console.error('Usage: node bin/changelog-for.js <version>')
  process.exit(1)
}

const file = path.join(__dirname, '..', 'CHANGELOG.md')
const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/)

// The version in "## [0.98.3] - 2026-11-13" or "## 0.98.3", or null when the
// line is not a heading
function versionIn (line) {
  const match = /^##\s+\[?([^\]\s]+)\]?(\s|$)/.exec(line)
  return match && match[1]
}

const start = lines.findIndex(line => versionIn(line) === wanted)
if (start < 0) {
  console.error('CHANGELOG.md has no section for ' + wanted)
  process.exit(1)
}

// What is under the heading on one line, up to the next heading
function sectionAt (at) {
  const rest = lines.slice(at + 1)
  const end = rest.findIndex(line => /^##\s/.test(line))
  const body = (end < 0 ? rest : rest.slice(0, end))
    .filter(line => !/^\[[^\]]+\]:\s/.test(line))
    .join('\n')
    .trim()

  if (!body) {
    console.error('The section for ' + versionIn(lines[at]) + ' in CHANGELOG.md is empty')
    process.exit(1)
  }
  return body
}

// The small fixes before this one, as 0.98.8.2 and 0.98.8.1 are to 0.98.8.3
const parts = wanted.split('.')
const base = parts.length === 4 ? parts.slice(0, 3).join('.') + '.' : null
const earlier = []
lines.forEach((line, at) => {
  const version = versionIn(line)
  if (base && at > start && version && version.startsWith(base)) earlier.push(at)
})

console.log(earlier.length === 0
  ? sectionAt(start)
  : [start, ...earlier]
      .map(at => '## ' + versionIn(lines[at]) + '\n\n' + sectionAt(at))
      .join('\n\n'))
