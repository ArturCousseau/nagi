import QtQuick
import qs
import qs.components
import qs.services
import "js/shortcuts.js" as Table

// One line of the Shortcuts page (ShortcutsView, `view`), of what js/shortcuts.js lines() says: a big
// group, a small one, a shortcut, "Add app…" or "Open user.lua". Under a shortcut's name, why its last
// change was refused, or what there is to know about it.
Item {
  id: root

  property Item view: null
  property var line: ({ kind: "", key: "" })
  property bool cursor: false
  property bool first: false

  readonly property string kind: line.kind
  readonly property bool isRow: kind === "row"
  readonly property var row: line.row || none    // never null: the bindings below don't update all at once
  readonly property var none: ({ name: "", uses: "", appIcon: null, reason: "", origin: "", keys: "", caps: [], editable: false, enabled: false, changed: false, missing: false })
  readonly property bool akane: Theme.layout.settings === "akane"
  readonly property bool changed: isRow && row.editable && row.changed && row.origin !== "app"
  readonly property bool off: isRow && (!!row.missing || Table.canTurn(row) && !row.enabled)
  readonly property string said: Shortcuts.messages[isRow ? line.id : line.key] || ""
  readonly property string note: said !== "" ? said : isRow ? row.reason : ""
  readonly property bool warn: said !== "" || isRow && (row.missing || row.twin === true || row.reason === "Also bound in user.lua")
  readonly property bool hovered: hover.hovered
  // what stands in the key's place, and where it begins
  readonly property Item keyItem: control.visible ? control : caps.visible ? caps : unbound
  readonly property real keysX: view.keysRight - keyItem.width
  readonly property real revertX: keysX - Theme.settings.tableGap - Theme.size.icon
  // a row's icon and name start under the names of the big groups
  readonly property int indent: kind === "top" ? 0 : view.nameX
  readonly property int nameX: kind === "group" ? indent : indent + Math.max(Theme.settings.tileSize, Theme.settings.appIcon) + Theme.settings.itemIconGap

  height: Math.max(kind === "group" ? Theme.settings.tableGroupHeight : Theme.settings.tableRowHeight, names.implicitHeight + Theme.settings.rowGap * 2)

  Rectangle {
    anchors.fill: parent
    visible: root.cursor && !root.akane
    color: Theme.color.surfaceAlt
    radius: Theme.radius.chip
  }
  Rectangle {
    visible: root.akane
    anchors.bottom: parent.bottom
    x: Theme.space.md + root.indent
    width: cells.width - root.indent
    height: Theme.size.dividerWidth
    color: Theme.color.barLine
  }

  HoverHandler {
    id: hover
    onPointChanged: if (hovered) root.view.hover(point.scenePosition, root.line)
  }
  MouseArea {
    anchors.fill: parent
    cursorShape: root.isRow ? Qt.ArrowCursor : Qt.PointingHandCursor
    onClicked: {
      root.view.pick(root.line.key, "keys")
      if (root.kind === "top" || root.kind === "group") root.view.toggleOpen(root.line)
      else if (!root.isRow) root.view.use()
    }
  }

  Item {
    id: cells
    x: Theme.space.md
    width: root.view.width
    height: parent.height

    // -------------------------------------------------------- icon
    AppIcon {
      visible: root.isRow && root.row.appIcon !== null
      x: root.indent
      anchors.verticalCenter: parent.verticalCenter
      size: Theme.settings.appIcon
      source: visible ? AppIcons.url(root.row.appIcon) : ""
      backing: false
      fallbackIcon: ""
      opacity: root.off ? Theme.settings.offOpacity : 1
    }
    TileIcon {
      visible: root.kind === "top" || root.isRow && root.row.appIcon === null
      x: root.indent + (root.isRow ? Math.max(0, (Theme.settings.appIcon - width) / 2) : 0)
      anchors.verticalCenter: parent.verticalCenter
      icon: root.line.icon || "apps"
      tint: root.line.tint || "neutral"
      opacity: root.off ? Theme.settings.offOpacity : 1
    }
    Icon {
      visible: root.kind === "add" || root.kind === "file"
      x: root.indent + Math.max(0, (Theme.settings.appIcon - width) / 2)
      anchors.verticalCenter: parent.verticalCenter
      name: root.kind === "add" ? "plus" : "external"
      color: Theme.color.fgSubtle
    }

    // -------------------------------------------------------- name
    Column {
      id: names
      x: root.nameX - (root.kind === "top" ? root.nameX - root.view.nameX : 0)
      width: (root.isRow ? root.revertX : root.view.keysRight) - x - (root.isRow ? Theme.settings.tableGap : 0)
      anchors.verticalCenter: parent.verticalCenter
      spacing: Theme.settings.detailGap

      Row {
        width: parent.width
        spacing: Theme.settings.tableGap
        Label {
          id: name
          width: Math.min(implicitWidth, parent.width - (chevron.visible ? chevron.width + parent.spacing : 0))
          elide: Text.ElideRight
          textFormat: Text.PlainText
          text: root.kind === "add" ? "Add app…" : root.kind === "file" ? "Open user.lua" : root.isRow ? root.row.name : root.line.title || ""
          font.pixelSize: root.kind === "top" ? Theme.settings.rowSize : root.kind === "group" ? Theme.settings.sectionTitleSize : Theme.settings.controlSize
          color: root.kind === "top" ? Theme.color.fgStrong
               : root.kind === "group" ? (root.akane ? Theme.color.off : Theme.color.fgSubtle)
               : root.off ? Theme.color.off
               : root.isRow && root.row.editable ? Theme.color.label : Theme.color.fgMuted
        }
        Icon {
          id: chevron
          anchors.verticalCenter: name.verticalCenter
          visible: root.kind === "top" || root.kind === "group"
          name: root.line.open ? "chevron-down" : "chevron-right"
          size: Theme.settings.chevronSize
          stroke: Theme.settings.chevronStroke
          color: root.hovered || root.cursor ? Theme.color.fgStrong : root.akane ? Theme.color.off : Theme.color.fgSubtle
        }
        // the app a default app's key opens now
        Label {
          anchors.baseline: name.baseline
          visible: root.isRow && root.row.uses !== "" && !root.view.narrow
          width: Math.max(0, parent.width - name.width - parent.spacing)
          elide: Text.ElideRight
          textFormat: Text.PlainText
          text: root.isRow ? root.row.uses : ""
          font.pixelSize: Theme.settings.detailSize
          color: Theme.color.off
        }
      }
      Label {
        width: parent.width
        visible: text !== ""
        wrapMode: Text.WordWrap
        textFormat: Text.PlainText
        text: root.note !== "" ? root.note : root.isRow && root.view.narrow ? root.row.uses : ""
        font.pixelSize: Theme.settings.detailSize
        color: root.warn ? Theme.color.warning : Theme.color.off
      }
    }

    // -------------------------------------------------------- key
    HotkeyControl {
      id: control
      x: root.view.keysRight - width
      anchors.verticalCenter: parent.verticalCenter
      tab: false
      visible: root.isRow && !!root.row.editable && !root.row.missing
      bindId: root.isRow ? root.line.id : ""
      ring: root.cursor && root.view.cell === "keys"
      onPicked: root.view.pick(root.line.key, "keys")
    }
    // read only: the caps alone
    KeyCaps {
      id: caps
      x: root.view.keysRight - width
      anchors.verticalCenter: parent.verticalCenter
      visible: root.isRow && (!root.row.editable || !!root.row.missing)
      keys: root.isRow ? root.row.caps : []
      opacity: Theme.settings.offOpacity
    }
    Label {
      id: unbound
      x: root.view.keysRight - width
      anchors.verticalCenter: parent.verticalCenter
      visible: root.isRow && !root.row.editable && root.row.caps.length === 0
      text: "Not bound"
      font.pixelSize: Theme.settings.controlSize
      color: Theme.color.off
    }

    // -------------------------------------------------------- back to the default; an app that is gone: out (its place is always kept)
    Item {
      id: revert
      x: root.revertX
      width: Theme.size.icon
      height: Theme.size.icon
      anchors.verticalCenter: parent.verticalCenter
      visible: root.isRow && !!root.row.missing || root.changed && (root.cursor || root.hovered) && Shortcuts.recordingId !== root.line.id
      IconButton {
        icon: root.isRow && root.row.missing ? "close" : "reset"
        onClicked: {
          root.view.pick(root.line.key, "revert")
          Shortcuts.reset(root.line.id)
        }
      }
      FocusRing { shown: root.cursor && (root.view.cell === "revert" || root.view.cell === "remove") }
    }

    // -------------------------------------------------------- on / off
    CheckSquare {
      x: root.view.checkX
      anchors.verticalCenter: parent.verticalCenter
      visible: root.isRow ? Table.canTurn(root.row) : root.kind === "group" && root.line.state !== ""
      checked: root.isRow ? !!root.row.enabled : root.line.state === "on"
      some: root.kind === "group" && root.line.state === "some"
      ring: root.cursor && (root.kind === "group" || root.view.cell === "check")
      onToggled: {
        root.view.pick(root.line.key, "check")
        root.view.use()
      }
    }
    Label {
      anchors.right: parent.right
      anchors.verticalCenter: parent.verticalCenter
      visible: root.kind === "top" && root.line.off > 0
      text: root.kind === "top" ? root.line.off + " off" : ""
      font.pixelSize: Theme.settings.detailSize
      color: Theme.color.off
    }
  }
}
