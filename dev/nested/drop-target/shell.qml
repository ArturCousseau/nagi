import QtQuick
import Quickshell

// A drop target for drag tests in nested (task 45a): a window that logs, for each drop,
// the formats it carried, its URLs, its text and the size of any image data.
//   nagi-dev nested run qs -p dev/nested/drop-target    (its log: what was dropped)
ShellRoot {
  FloatingWindow {
    title: "nagi-drop-target"
    implicitWidth: 400
    implicitHeight: 300
    color: "#203040"

    DropArea {
      anchors.fill: parent
      onEntered: d => d.accept(Qt.CopyAction)
      onDropped: d => {
        const out = { formats: d.formats, urls: d.urls.map(u => String(u)), text: d.hasText ? d.text : null }
        for (const f of d.formats) {
          if (!f.startsWith("image/")) continue
          const b = d.getDataAsArrayBuffer(f)
          out[f] = b ? b.byteLength : -1
        }
        console.info("DROP " + JSON.stringify(out))
        d.accept(Qt.CopyAction)
      }
    }
  }
}
