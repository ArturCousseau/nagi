pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io

// SVG path data for the bar icons (icons.json: viewBox 0 0 24 24, stroke, round caps
// and joins, no fill). Keys starting with "_" are notes, not icons.
Singleton {
  id: root

  function path(name) {
    const p = json.icons ? json.icons[name] : undefined
    if (typeof p !== "string") {
      console.warn("Icons: unknown icon \"" + name + "\"")
      return ""
    }
    return p
  }

  // blocking first read, so icons have their path before any binding runs
  readonly property bool _booted: file.text() !== null

  QtObject {
    id: json
    property var icons: ({})
  }

  FileView {
    id: file
    path: Qt.resolvedUrl("icons.json").toString().replace("file://", "")
    blockLoading: true
    watchChanges: true
    printErrors: false
    onFileChanged: reload()
    onLoaded: {
      try {
        json.icons = JSON.parse(text())
      } catch (e) {
        console.warn("Icons: invalid icons.json: " + e.message)
      }
    }
    onLoadFailed: error => console.warn("Icons: can't read icons.json: " + FileViewError.toString(error))
  }
}
