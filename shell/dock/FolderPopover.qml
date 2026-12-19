pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Hyprland
import Qt.labs.folderlistmodel
import qs
import qs.components
import "js/folders.js" as Folders

// A dock folder's popover (left click on a folder tile): the DockMenu's look (color.bgAlt,
// dock.popupRadius corners, the card's border), dock.folderPadding inside, dock.folderColumns × dock.folderGridSize
// wide; centred over the tile, its bottom dock.tooltipGap above the card.
//   header  "‹" (inside a subfolder: back up) · the folder's name (fg, medium) · "24 items"
//           (off) · on the right, the sort (name | kind | modified | size, a click moves to
//           the next) and the view (grid | list, a click switches): text in textSmall, off,
//           fg on hover. Both are written to the user's dock.json (`nagi dock pin-folder
//           --sort/--view`); the popover follows at once
//   grid    dock.folderColumns columns of dock.folderGridSize cells: the file's icon
//           (dock.folderGridIconSize: its thumbnail from the freedesktop cache when one is
//           already there, never made here; else the theme's icon for its kind) over its
//           name (textSmall, elided). Selected cell: surfaceAlt behind
//   list    rows dock.folderRowHeight: icon (dock.folderListIconSize), the name (elided)
//           over "1.4 MB · 3 days ago" (textSmall, off). Selected row: the menu's red mark
//   Folders first, then the sort (js/folders.js). Scrolls past dock.folderMaxHeight.
//   footer  "Open in Files" (the panels' link style; the trash: "Open Trash", and with items
//           "Empty All")
// Click (or Enter) on a folder steps into it; on a file: opened in its default app
// (`nagi open`), the popover closes. The trash: every trash's items (DockState.trashItems:
// the home one and the mounted disks', with the disk's name in a list row), with their
// original name and deletion date; a click opens trash:/// in the file manager.
// Keys (forwarded by Dock.qml): arrows, Home/End, Enter/Space opens, Backspace goes up,
// Esc closes. A click outside closes (Hyprland focus grab). Dock.qml shows it for
// DockState.folderId.
PopupWindow {
  id: pop

  property Item target: null   // the folder's DockItem
  property var entry: null     // its DockState view
  property var dockWindow: null

  visible: target !== null && entry !== null
  color: "transparent"
  implicitWidth: Theme.dock.folderColumns * Theme.dock.folderGridSize + 2 * Theme.dock.folderPadding
  implicitHeight: loader.item ? Math.max(1, loader.item.implicitHeight) : 1

  anchor {
    id: a
    item: pop.target
    edges: Edges.Top
    gravity: Edges.Top
    adjustment: PopupAdjustment.Slide
    rect.x: 0
    // above the card, or above the item when it has grown past the card (magnification)
    rect.y: -(Math.max(Theme.dock.paddingTop, pop.rise) + Theme.dock.tooltipGap)
    rect.width: pop.target ? pop.target.width : 1
    rect.height: 1
  }

  // magnification moves and grows the item: follow it (DockRow.layoutRev), in whole px only
  property int layoutRev: 0
  readonly property int rise: pop.target && pop.target.rise > 0 ? Math.ceil(pop.target.rise) : 0
  property string _anchorKey: ""
  onLayoutRevChanged: pop._reanchor()
  onRiseChanged: pop._reanchor()
  onTargetChanged: pop._anchorKey = ""
  function _reanchor() {
    if (!pop.visible || !pop.target) return
    const p = pop.target.mapToItem(null, 0, 0)
    const k = Math.round(p.x) + ":" + Math.round(p.y) + ":" + Math.round(pop.target.width) + ":" + pop.rise
    if (k === pop._anchorKey) return
    pop._anchorKey = k
    a.updateAnchor()
  }

  onImplicitHeightChanged: if (visible) a.updateAnchor()

  function close(why) {
    if (DockState.folderId !== "") console.info("dock: folder closed (" + why + ")")
    DockState.folderId = ""
  }

  // keys from Dock.qml (the dock's layer has the keyboard, not this popup)
  function key(event) {
    if (pop.visible && loader.item) loader.item.key(event)
  }

  property bool grabbing: false
  onVisibleChanged: {
    grabbing = false
    if (visible) grabDelay.restart()
  }
  Timer {
    id: grabDelay
    interval: 50
    onTriggered: pop.grabbing = pop.visible
  }

  HyprlandFocusGrab {
    active: pop.grabbing
    windows: pop.dockWindow ? [pop, pop.dockWindow] : [pop]
    onCleared: pop.close("click outside")
  }

  // the dock's popups round like its card (dock.popupRadius) and share its border
  Rectangle {
    anchors.fill: parent
    radius: Theme.dock.popupRadius
    color: Theme.color.bgAlt
    border.width: Settings.surfaceBorders ? Theme.dock.border : 0
    border.color: Theme.layout.dock === "akane" ? Theme.color.line : Theme.color.surfaceAlt
  }

  // fresh state (subfolder, selection) every time it opens. Tied to folderId, not to
  // `visible`: a dock.json change rebuilds the tiles, the target is null for a moment, and
  // the state must survive that
  Loader {
    id: loader
    anchors.fill: parent
    active: DockState.folderId.startsWith("folder:")
    sourceComponent: content
  }

  Component {
    id: content

    Item {
      id: body

      readonly property var entry: pop.entry
      readonly property string entryId: entry ? entry.id : ""
      readonly property bool trash: entry ? entry.trash : false
      // subfolders stepped into, below the entry's folder
      property var stack: []
      readonly property bool atRoot: stack.length === 0
      readonly property string dir: atRoot ? (entry ? entry.dir : "") : stack[stack.length - 1]
      // shown at once; DockConfig catches up when bin/nagi has written dock.json
      property string sort: entry ? entry.sort : "modified"
      property string view: entry ? entry.view : "grid"
      property int selected: -1
      property var items: []
      property var thumbs: ({})        // "<md5>.png" → true (present in the cache)

      readonly property real now: Date.now()

      onEntryIdChanged: {
        stack = []
        selected = -1
      }
      onSortChanged: rebuild()

      implicitWidth: pop.implicitWidth
      implicitHeight: col.implicitHeight + 2 * Theme.dock.folderPadding

      function rebuild() {
        const out = []
        if (body.trash) {
          for (const i of DockState.trashItems) out.push(Object.assign({ md5: "" }, i))
        }
        for (let i = 0; !body.trash && dirCheck.exists && i < files.count; i++) {
          const name = files.get(i, "fileName")
          const mod = files.get(i, "fileModified")
          const it = {
            name: name,
            path: files.get(i, "filePath"),
            isDir: files.get(i, "fileIsDir") === true,
            size: Number(files.get(i, "fileSize")) || 0,
            modified: mod ? mod.getTime() : 0
          }
          it.md5 = Folders.hasThumbnail(it) ? Qt.md5(Folders.fileUri(it.path)) : ""
          out.push(it)
        }
        body.items = Folders.sortItems(out, body.sort)
        if (body.selected >= body.items.length) body.selected = body.items.length - 1
        const wanted = body.items.filter(i => i.md5 !== "").map(i => i.md5 + ".png")
        thumbFiles.nameFilters = wanted.length > 0 ? wanted : ["-"]
      }

      function iconFor(it) {
        if (it.md5 !== "" && body.thumbs[it.md5 + ".png"])
          return "file://" + Folders.thumbnailPath(DockState.thumbnailDir, "normal", it.md5)
        const name = Folders.iconFor(it)
        return name === "folder" ? DockState.placeIcon(name) : Quickshell.iconPath(name, "text-x-generic")
      }

      function open(i) {
        const it = body.items[i]
        if (!it) return
        if (body.trash) {
          DockState.openInFiles(body.entryId)
          pop.close("opened the trash")
        } else if (it.isDir) {
          body.stack = body.stack.concat([it.path])
          body.selected = -1
        } else {
          DockState.openPath(it.path)
          pop.close("opened a file")
        }
      }

      function up() {
        if (body.atRoot) return
        body.stack = body.stack.slice(0, -1)
        body.selected = -1
      }

      function cycleSort() {
        const s = ["name", "kind", "modified", "size"]
        body.sort = s[(s.indexOf(body.sort) + 1) % s.length]
        DockState.setFolderOption(body.entryId, "sort", body.sort)
      }

      function toggleView() {
        body.view = body.view === "grid" ? "list" : "grid"
        DockState.setFolderOption(body.entryId, "view", body.view)
      }

      function key(event) {
        const k = event.key
        const n = body.items.length
        const step = body.view === "grid" ? Theme.dock.folderColumns : 1
        const move = d => {
          if (n === 0) return
          body.selected = body.selected < 0 ? 0 : Math.max(0, Math.min(n - 1, body.selected + d))
        }
        if (k === Qt.Key_Escape) pop.close("Esc")
        else if (k === Qt.Key_Backspace || (k === Qt.Key_Left && (event.modifiers & Qt.AltModifier))) body.up()
        else if (k === Qt.Key_Down) move(step)
        else if (k === Qt.Key_Up) move(-step)
        else if (k === Qt.Key_Right && body.view === "grid") move(1)
        else if (k === Qt.Key_Left && body.view === "grid") move(-1)
        else if (k === Qt.Key_Home) body.selected = n > 0 ? 0 : -1
        else if (k === Qt.Key_End) body.selected = n - 1
        else if ((k === Qt.Key_Return || k === Qt.Key_Enter || k === Qt.Key_Space) && body.selected >= 0) body.open(body.selected)
        else return
        event.accepted = true
        if (body.selected >= 0) (body.view === "grid" ? grid : list).positionViewAtIndex(body.selected, ListView.Contain)
      }

      // a missing folder would list the shell's current one: read only what exists
      DirCheck {
        id: dirCheck
        path: body.trash ? "" : body.dir
        onExistsChanged: rebuildSoon.restart()
      }

      FolderListModel {
        id: files
        folder: body.dir !== "" && dirCheck.exists ? "file://" + body.dir : ""
        showDirs: true
        showDirsFirst: true
        showHidden: false
        showDotAndDotDot: false
        onCountChanged: rebuildSoon.restart()
        onStatusChanged: if (status === FolderListModel.Ready) rebuildSoon.restart()
        onFolderChanged: rebuildSoon.restart()
      }

      // the thumbnails that exist, among the ones the items would have
      FolderListModel {
        id: thumbFiles
        folder: "file://" + DockState.thumbnailDir + "/normal"
        showDirs: false
        nameFilters: ["-"]
        onCountChanged: thumbsSoon.restart()
        onStatusChanged: thumbsSoon.restart()
      }

      Timer {
        id: thumbsSoon
        interval: 30
        onTriggered: {
          const m = {}
          for (let i = 0; i < thumbFiles.count; i++) m[thumbFiles.get(i, "fileName")] = true
          body.thumbs = m
        }
      }

      Timer {
        id: rebuildSoon
        interval: 30
        onTriggered: body.rebuild()
      }

      Component.onCompleted: if (body.trash) body.rebuild()
      Connections {
        target: DockState
        function onTrashItemsChanged() { if (body.trash) body.rebuild() }
      }

      Column {
        id: col
        x: Theme.dock.folderPadding
        y: Theme.dock.folderPadding
        width: parent.width - 2 * Theme.dock.folderPadding
        spacing: Theme.space.md

        // ---------------------------------------------------------- header
        Item {
          width: parent.width
          height: Math.max(title.implicitHeight, options.implicitHeight)

          Row {
            id: title
            anchors.verticalCenter: parent.verticalCenter
            width: parent.width - options.width - Theme.space.md
            spacing: Theme.space.xs

            Label {
              id: back
              visible: !body.atRoot
              text: "‹"
              color: backArea.containsMouse ? Theme.color.fg : Theme.color.fgMuted
              MouseArea {
                id: backArea
                anchors.fill: parent
                anchors.margins: -Theme.space.xs
                hoverEnabled: true
                cursorShape: Qt.PointingHandCursor
                onClicked: body.up()
              }
            }

            Label {
              id: name
              width: Math.min(implicitWidth, title.width - count.implicitWidth - (back.visible ? back.implicitWidth + Theme.space.xs : 0) - Theme.space.xs)
              text: body.atRoot ? (body.entry ? body.entry.name : "") : Folders.baseName(body.dir)
              elide: Text.ElideRight
              font.weight: Theme.font.textMediumWeight
              color: Theme.color.fg
            }

            Label {
              id: count
              text: Folders.countLabel(body.items.length)
              color: Theme.color.off
            }
          }

          Row {
            id: options
            anchors.right: parent.right
            anchors.verticalCenter: parent.verticalCenter
            spacing: Theme.space.md

            Repeater {
              model: [
                { text: body.sort, act: () => body.cycleSort() },
                { text: body.view, act: () => body.toggleView() }
              ]
              Label {
                id: opt
                required property var modelData
                text: modelData.text
                font.pixelSize: Theme.size.textSmall
                color: optArea.containsMouse ? Theme.color.fg : Theme.color.off
                MouseArea {
                  id: optArea
                  anchors.fill: parent
                  anchors.margins: -Theme.space.xs
                  hoverEnabled: true
                  cursorShape: Qt.PointingHandCursor
                  onClicked: opt.modelData.act()
                }
              }
            }
          }
        }

        // ---------------------------------------------------------- items
        Label {
          visible: body.items.length === 0
          width: parent.width
          height: Theme.dock.folderRowHeight
          verticalAlignment: Text.AlignVCenter
          horizontalAlignment: Text.AlignHCenter
          text: body.trash ? "The trash is empty"
              : !dirCheck.exists ? "Folder not found"
              : files.status === FolderListModel.Ready ? "Empty folder" : ""
          color: Theme.color.off
        }

        GridView {
          id: grid
          visible: body.view === "grid" && body.items.length > 0
          width: Theme.dock.folderColumns * Theme.dock.folderGridSize
          // from the count, not contentHeight (an estimate until every delegate exists)
          height: visible ? Math.min(Math.ceil(body.items.length / Theme.dock.folderColumns) * Theme.dock.folderGridSize, Theme.dock.folderMaxHeight) : 0
          cellWidth: Theme.dock.folderGridSize
          cellHeight: Theme.dock.folderGridSize
          clip: true
          boundsBehavior: Flickable.StopAtBounds
          model: body.view === "grid" ? body.items : []

          delegate: Item {
            id: cell
            required property var modelData
            required property int index
            readonly property bool isSelected: body.selected === index
            width: Theme.dock.folderGridSize
            height: Theme.dock.folderGridSize

            Rectangle {
              anchors.fill: parent
              visible: cell.isSelected
              radius: Theme.dock.thumbRadius
              color: Theme.color.surfaceAlt
            }

            AppIcon {
              anchors.horizontalCenter: parent.horizontalCenter
              y: Theme.space.sm
              width: Theme.dock.folderGridIconSize
              height: Theme.dock.folderGridIconSize
              size: Theme.dock.folderGridIconSize
              source: body.iconFor(cell.modelData)
              backing: false
              fallbackIcon: ""
            }

            Label {
              x: Theme.space.xs
              width: parent.width - 2 * Theme.space.xs
              anchors.bottom: parent.bottom
              anchors.bottomMargin: Theme.space.xs
              horizontalAlignment: Text.AlignHCenter
              text: cell.modelData.name
              elide: Text.ElideMiddle
              font.pixelSize: Theme.size.textSmall
              color: cell.isSelected ? Theme.color.fg : Theme.color.fgMuted
            }

            MouseArea {
              anchors.fill: parent
              hoverEnabled: true
              cursorShape: Qt.PointingHandCursor
              onContainsMouseChanged: if (containsMouse) body.selected = cell.index
              onClicked: body.open(cell.index)
            }
          }
        }

        ListView {
          id: list
          visible: body.view === "list" && body.items.length > 0
          width: parent.width
          height: visible ? Math.min(body.items.length * Theme.dock.folderRowHeight, Theme.dock.folderMaxHeight) : 0
          clip: true
          boundsBehavior: Flickable.StopAtBounds
          model: body.view === "list" ? body.items : []

          delegate: Item {
            id: row
            required property var modelData
            required property int index
            readonly property bool isSelected: body.selected === index
            width: list.width
            height: Theme.dock.folderRowHeight

            AppIcon {
              id: rowIcon
              anchors.verticalCenter: parent.verticalCenter
              width: Theme.dock.folderListIconSize
              height: Theme.dock.folderListIconSize
              size: Theme.dock.folderListIconSize
              source: body.iconFor(row.modelData)
              backing: false
              fallbackIcon: ""
            }

            Column {
              anchors.left: rowIcon.right
              anchors.leftMargin: Theme.space.md
              anchors.right: mark.left
              anchors.rightMargin: Theme.space.md
              anchors.verticalCenter: parent.verticalCenter

              Label {
                width: parent.width
                text: row.modelData.name
                elide: Text.ElideMiddle
                color: row.isSelected ? Theme.color.fg : Theme.color.fgMuted
              }

              Label {
                width: parent.width
                text: Folders.detailLabel(row.modelData, body.now) + (row.modelData.disk ? " · " + row.modelData.disk : "")
                elide: Text.ElideRight
                font.pixelSize: Theme.size.textSmall
                color: Theme.color.off
              }
            }

            Rectangle {
              id: mark
              anchors.right: parent.right
              anchors.verticalCenter: parent.verticalCenter
              width: Theme.dock.menuMarkSize
              height: Theme.dock.menuMarkSize
              visible: row.isSelected
              color: Theme.color.active
            }

            MouseArea {
              anchors.fill: parent
              hoverEnabled: true
              cursorShape: Qt.PointingHandCursor
              onContainsMouseChanged: if (containsMouse) body.selected = row.index
              onClicked: body.open(row.index)
            }
          }
        }

        // ---------------------------------------------------------- footer
        Item {
          width: parent.width
          height: openLink.implicitHeight

          Link {
            id: openLink
            text: body.trash ? "Open Trash" : "Open in Files"
            onActivated: {
              DockState.openInFiles(body.entryId)
              pop.close("open in files")
            }
          }

          Link {
            anchors.right: parent.right
            visible: body.trash && DockState.trashCount > 0
            text: "Empty All"
            onActivated: DockState.confirmEmptyTrash("")
          }
        }
      }
    }
  }

  // the panels' footer link: textSmall, underlined, off (fg on hover)
  component Link: Label {
    id: link
    signal activated()
    font.pixelSize: Theme.size.textSmall
    font.underline: true
    color: linkArea.containsMouse ? Theme.color.fg : Theme.color.off
    MouseArea {
      id: linkArea
      anchors.fill: parent
      anchors.margins: -Theme.space.xs
      hoverEnabled: true
      cursorShape: Qt.PointingHandCursor
      onClicked: link.activated()
    }
  }
}
