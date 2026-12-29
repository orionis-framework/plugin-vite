import { randomUUID } from 'node:crypto'
import { statSync } from 'node:fs'

/** Identify a file revision to coalesce duplicate watcher events. */
function fileVersion(file) {
  try {
    const stats = statSync(file, { bigint: true, throwIfNoEntry: false })
    return stats ? [stats.ino, stats.size, stats.mtimeNs, stats.ctimeNs].join(':') : 'missing'
  } catch {
    // Treat each unreadable revision as new so that a locked file still triggers a reload.
    return randomUUID()
  }
}

/** Coalesce saves of backend files that require a fresh HTML document. */
export function pageRefresh() {
  let refreshTimer
  const pendingFiles = new Set()
  let previousVersions = new Map()

  return {
    schedule(file, hot) {
      // Editors and Windows watchers can report both create and update for one save.
      // Vite's HTML notification targets the template URL. Orionis needs a route reload.
      pendingFiles.add(file)
      clearTimeout(refreshTimer)
      refreshTimer = setTimeout(() => {
        const versions = new Map()
        let changed = false
        for (const source of pendingFiles) {
          const version = fileVersion(source)
          if (previousVersions.get(source) !== version) changed = true
          versions.set(source, version)
        }
        pendingFiles.clear()
        previousVersions = versions
        if (changed) hot.send({ type: 'full-reload', path: '*' })
      }, 50)
      refreshTimer.unref()
    },
    dispose() {
      clearTimeout(refreshTimer)
      pendingFiles.clear()
      previousVersions.clear()
    },
  }
}
