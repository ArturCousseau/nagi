pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io

// Screen backlight, read-only: the first /sys/class/backlight/<dev> found at startup.
// The value is `brightness` (what was asked for: actual_brightness ramps on amdgpu and
// reads e.g. 68 % right after a set to 70 %). Both files are watched with inotify (the
// kernel notifies them on sysfs writes and firmware changes): no polling.
//   ready, value (0–1), device (e.g. "amdgpu_bl1")
Singleton {
  id: root

  property string dir: ""            // /sys/class/backlight/<dev>
  readonly property string device: dir === "" ? "" : dir.split("/").pop()
  property int max: 0
  property int raw: -1
  readonly property bool ready: max > 0 && raw >= 0
  readonly property real value: ready ? Math.max(0, Math.min(1, raw / max)) : 0

  Process {
    running: true
    command: ["sh", "-c", "for d in /sys/class/backlight/*/; do [ -r \"$d/max_brightness\" ] && echo \"${d%/}\" && break; done"]
    stdout: StdioCollector {
      onStreamFinished: {
        root.dir = text.trim()
        if (root.dir === "") console.info("brightness: no backlight device")
      }
    }
  }

  FileView {
    path: root.dir === "" ? "" : root.dir + "/max_brightness"
    printErrors: false
    onLoaded: root.max = parseInt(text()) || 0
  }

  FileView {
    path: root.dir === "" ? "" : root.dir + "/actual_brightness"
    watchChanges: true
    printErrors: false
    onFileChanged: requested.reload()
  }

  FileView {
    id: requested
    path: root.dir === "" ? "" : root.dir + "/brightness"
    watchChanges: true
    printErrors: false
    onFileChanged: reload()
    onLoaded: {
      const v = parseInt(text())
      if (!isNaN(v)) root.raw = v
    }
    onLoadFailed: error => console.warn("brightness: can't read " + path + ": " + FileViewError.toString(error))
  }
}
