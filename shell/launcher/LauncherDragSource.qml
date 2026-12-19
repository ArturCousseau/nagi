import QtQuick
import Quickshell.Io
import qs
import "js/items.js" as Items

// Makes its parent draggable out of the launcher when its item says what to drag (a file
// as text/uri-list, a text, a picture as image/png): a real Wayland drag (Drag.Automatic)
// that any app can take. The launcher lets go of the keyboard and its focus grab meanwhile
// (Launcher.dragging) and closes once it ends outside the window. A picture's bytes are read
// while the item is selected (`ready`), so they are there when the drag starts.
Item {
  id: root

  property var item: null
  property bool ready: false
  readonly property var spec: item ? item.drag : null
  readonly property alias active: handler.active

  anchors.fill: parent
  enabled: spec !== null

  FileView {
    id: picture
    path: root.ready && root.spec && root.spec.kind === "image" ? root.spec.path : ""
    blockLoading: true
    printErrors: false
  }

  Drag.active: handler.active
  Drag.dragType: Drag.Automatic
  Drag.supportedActions: Qt.CopyAction
  Drag.mimeData: root.spec ? Items.mime(root.spec, root.spec.kind === "image" && picture.loaded ? picture.data() : null) : ({})
  Drag.onDragStarted: Launcher.dragStarted(root.item)
  Drag.onDragFinished: dropAction => Launcher.dragFinished(root.item, dropAction)

  DragHandler {
    id: handler
    target: null
    enabled: root.spec !== null
  }
}
