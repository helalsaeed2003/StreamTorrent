/**
 * Telling whether a release is a small fix on the version that is running.
 *
 * A small fix carries a fourth part, as in 0.98.8.3, which package.json cannot
 * hold in its version field (see src/config.js). The updater goes by that field
 * alone, so to it 0.98.8.3 and 0.98.8.4 are both 0.98.8 and there is never
 * anything new. The tag of the release has all four parts, and electron-updater
 * hands it over along with the rest of what it found out.
 */

module.exports = {
  fullVersion,
  isNewerFix
}

const VERSION = /^v?(\d+\.\d+\.\d+)(?:\.(\d+))?$/

// "v0.98.8.3" becomes { base: '0.98.8', fix: 3 }, and "v0.98.8" has a fix of 0.
// Null for anything that is not a version.
function parse (version) {
  const match = VERSION.exec(String(version || '').trim())
  return match && { base: match[1], fix: Number(match[2] || 0) }
}

// The whole version of a release the updater found, for showing to the user.
// The tag only counts when it agrees with the version the release gives itself.
function fullVersion (info) {
  const tag = parse(info.tag)
  if (!tag || tag.base !== info.version || tag.fix === 0) return info.version
  return tag.base + '.' + tag.fix
}

/**
 * Whether a release is the same version as `current` with a higher fourth part.
 * Anything that differs in the first three is for electron-updater to judge.
 */
function isNewerFix (info, current) {
  const running = parse(current)
  const found = parse(fullVersion(info))
  return !!running && !!found && found.base === running.base && found.fix > running.fix
}
