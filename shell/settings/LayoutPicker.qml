import QtQuick
import Quickshell
import Quickshell.Io
import qs
import qs.components
import "js/xkb.js" as Xkb

// "Add layout…"'s list, made in the window's overlay (fills it: a click outside closes it):
// a search field, then every layout and variant XKB has (`nagi keyboard available --json`),
// without the ones in use, its code at the right. As SelectMenu: color.raised, a color.border
// outline, settings.pickerWidth wide, under the button (over it, or as low as fits, when
// there's no room). Typing searches, ↑↓ move, Enter or a click picks, Esc or Tab closes.
FocusScope {
  id: root

  property real listX: 0
  property real listY: 0
  property real boxHeight: 0
  property var pairs: []
  signal picked(var layout)
  signal closed()

  readonly property bool akane: Theme.layout.settings === "akane"
  property var all: []
  property int highlighted: 0
  readonly property var shown: Xkb.search(all, input.text, pairs)
  onShownChanged: {
    highlighted = 0
    view.positionViewAtBeginning()
  }

  function focusField() {
    root.forceActiveFocus()
    input.forceActiveFocus()
  }
  function move(dir) {
    highlighted = Math.max(0, Math.min(shown.length - 1, highlighted + dir))
    view.positionViewAtIndex(highlighted, ListView.Contain)
  }
  // the list moving under a still pointer (typing, a menu that opens there) picks nothing
  property var pointer: null
  function hover(p, i) {
    if (pointer && (pointer.x !== p.x || pointer.y !== p.y)) highlighted = i
    pointer = p
  }
  function pick(i) {
    if (shown[i]) root.picked(shown[i])
  }

  anchors.fill: parent

  Process {
    running: true
    command: [SettingsState.nagi, "keyboard", "available", "--json"]
    stdout: StdioCollector { id: out }
    onExited: {
      try { root.all = JSON.parse(out.text) } catch (e) { console.warn("settings: no layouts from `nagi keyboard available`") }
      read = true
    }
    property bool read: false
    id: proc
  }

  MouseArea {
    anchors.fill: parent
    onPressed: root.closed()
    onWheel: {}
  }

  Rectangle {
    id: box
    readonly property real chrome: Theme.settings.searchHeight + 2 * Theme.button.border + Theme.size.dividerWidth
    readonly property int rows: Math.max(1, Math.min(Theme.settings.menuMaxRows,
      Math.floor((root.height - 2 * Theme.space.sm - chrome) / Theme.settings.menuRowHeight)))
    // placed for the whole list, so it doesn't move while typing shortens it
    readonly property real full: chrome + rows * Theme.settings.menuRowHeight
    readonly property real over: root.listY - root.boxHeight - Theme.space.xs - full
    x: Math.max(Theme.space.sm, Math.min(root.listX, root.width - width - Theme.space.sm))
    y: root.listY + Theme.space.xs + full <= root.height ? root.listY + Theme.space.xs
       : over >= 0 ? over : root.height - full - Theme.space.sm
    width: Math.min(Theme.settings.pickerWidth, root.width - 2 * Theme.space.sm)
    height: proc.read ? chrome + Math.max(1, Math.min(rows, root.shown.length)) * Theme.settings.menuRowHeight : full
    color: Theme.color.raised
    radius: Theme.radius.chip
    border.width: Theme.button.border
    border.color: Theme.color.border

    MouseArea { anchors.fill: parent }

    Item {
      id: field
      x: Theme.settings.controlPaddingX
      y: Theme.button.border
      width: parent.width - 2 * x
      height: Theme.settings.searchHeight

      Icon {
        id: glass
        anchors.verticalCenter: parent.verticalCenter
        name: "magnify"
        size: Theme.settings.searchIcon
        color: Theme.color.off
      }
      Label {
        anchors.left: input.left
        anchors.verticalCenter: parent.verticalCenter
        visible: input.text === ""
        text: "Search layouts…"
        font.pixelSize: Theme.settings.controlSize
        color: Theme.color.off
      }
      TextInput {
        id: input
        anchors.left: glass.right
        anchors.leftMargin: Theme.settings.searchGap
        anchors.right: parent.right
        height: parent.height
        verticalAlignment: TextInput.AlignVCenter
        clip: true
        focus: true
        font.family: Theme.font.text
        font.weight: Theme.font.textWeight
        font.pixelSize: Theme.settings.controlSize
        color: Theme.color.fgStrong
        selectionColor: Theme.color.border
        selectedTextColor: Theme.color.fgStrong
        renderType: Theme.font.renderType
        Keys.onUpPressed: root.move(-1)
        Keys.onDownPressed: root.move(1)
        Keys.onReturnPressed: root.pick(root.highlighted)
        Keys.onEnterPressed: root.pick(root.highlighted)
        Keys.onEscapePressed: root.closed()
        Keys.onTabPressed: root.closed()
        Keys.onBacktabPressed: root.closed()
      }
    }

    Rectangle {
      id: line
      anchors.top: field.bottom
      x: Theme.button.border
      width: parent.width - 2 * x
      height: Theme.size.dividerWidth
      color: Theme.color.border
    }

    Label {
      anchors.horizontalCenter: view.horizontalCenter
      y: view.y + (Theme.settings.menuRowHeight - height) / 2
      visible: proc.read && root.shown.length === 0
      text: "No layout found"
      font.pixelSize: Theme.settings.controlSize
      color: Theme.color.off
    }

    ListView {
      id: view
      anchors.top: line.bottom
      anchors.bottom: parent.bottom
      anchors.bottomMargin: Theme.button.border
      x: Theme.button.border
      width: parent.width - 2 * x
      clip: true
      model: root.shown
      boundsBehavior: Flickable.StopAtBounds
      delegate: Item {
        id: item
        required property var modelData
        required property int index
        readonly property bool lit: index === root.highlighted
        width: view.width
        height: Theme.settings.menuRowHeight

        Rectangle {
          anchors.fill: parent
          visible: item.lit && !root.akane
          color: Theme.color.surfaceAlt
        }
        Label {
          x: Theme.settings.controlPaddingX - view.x
          anchors.verticalCenter: parent.verticalCenter
          width: code.x - x - Theme.settings.markGap
          text: item.modelData.name
          elide: Text.ElideRight
          font.pixelSize: Theme.settings.controlSize
          color: item.lit ? Theme.color.fgStrong : Theme.color.fgMuted
        }
        Label {
          id: code
          x: parent.width - width - Theme.settings.controlPaddingX + view.x
          anchors.verticalCenter: parent.verticalCenter
          text: item.modelData.layout + (item.modelData.variant ? " " + item.modelData.variant : "")
          font.family: Theme.font.monoSmall
          font.pixelSize: Theme.size.monoSmall
          color: Theme.color.off
        }
        MouseArea {
          anchors.fill: parent
          hoverEnabled: true
          cursorShape: Qt.PointingHandCursor
          onPositionChanged: mouse => root.hover(mapToItem(root, mouse.x, mouse.y), item.index)
          onClicked: root.pick(item.index)
        }
      }
    }
  }
}
