import QtQuick
import qs
import qs.components

// One item of a list on the settings pages (a network, a device, a profile): the name
// (settings.rowSize), the stamp after it when `stamp`, the description under it
// (settings.detailSize; `warning`: color.warning), and the `trailing` items at the right
// (the default property). `over`: buttons shown over the end of the texts, before the trailing items, while
// engaged (Move up / Move down): they take no room, so the texts have the whole width and the line's
// height never changes. `clickable`: Tab reaches it, a click / Space / Enter is
// `activated`. `dim`: name in off. Hover: surfaceAlt behind (layout.settings akane: the name
// in fgStrong, no band). `line`: the `nagi` line shown in the header while hovered or focused.
// `engaged`: hovered, or the focus is on it or on one of its trailing items.
Item {
  id: root

  property string text: ""
  property string detail: ""
  property bool stamp: false
  property bool dim: false
  property bool warning: false
  property bool clickable: true
  property bool wrap: false          // a long name takes more lines instead of being cut
  property string line: ""
  property Component lead: null      // something before the name (a page's tile, an app's icon)
  default property alias trailing: trail.data
  property alias over: overRow.data
  property bool held: false          // being dragged (ReorderList): on its band, the buttons away
  signal activated()

  readonly property bool akane: Theme.layout.settings === "akane"
  readonly property bool hovered: hover.hovered
  readonly property bool focusInside: {
    for (let p = Window.activeFocusItem; p; p = p.parent)
      if (p === root) return true
    return false
  }
  readonly property bool engaged: hovered || focusInside

  implicitHeight: Math.max(Theme.settings.listRowHeight, texts.implicitHeight + 2 * Theme.settings.listPad)
  activeFocusOnTab: clickable || activeFocus    // Qt refuses to drop it while focused
  Keys.onSpacePressed: if (root.clickable) root.activated()
  Keys.onReturnPressed: if (root.clickable) root.activated()
  Keys.onEnterPressed: if (root.clickable) root.activated()

  property string hinted: ""       // the line it put in the header
  function showHint() { SettingsState.hint = root.hinted = root.line }
  function hideHint() {
    if (SettingsState.hint === root.hinted) SettingsState.hint = ""
    root.hinted = ""
  }
  // the switch of the item was used: what it runs now is the other way
  onLineChanged: if (hinted !== "" && SettingsState.hint === hinted) showHint()
  onActiveFocusChanged: activeFocus ? showHint() : hideHint()

  HoverHandler {
    id: hover
    onHoveredChanged: hovered ? root.showHint() : root.hideHint()
  }

  Rectangle {
    anchors.fill: parent
    anchors.leftMargin: -Theme.space.md
    anchors.rightMargin: -Theme.space.md
    visible: !root.akane && root.hovered && root.clickable
    radius: Theme.radius.chip
    color: Theme.color.surfaceAlt
  }

  MouseArea {
    anchors.fill: parent
    enabled: root.clickable
    cursorShape: Qt.PointingHandCursor
    onClicked: root.activated()
  }

  Loader {
    id: before
    anchors.verticalCenter: parent.verticalCenter
    sourceComponent: root.lead
  }

  Column {
    id: texts
    anchors.left: parent.left
    anchors.leftMargin: root.lead ? before.width + Theme.settings.leadGap : 0
    anchors.right: trail.left
    anchors.rightMargin: trail.width > 0 ? Theme.space.lg : 0
    anchors.verticalCenter: parent.verticalCenter
    spacing: Theme.settings.detailGap

    Item {
      width: parent.width
      height: name.implicitHeight

      Label {
        id: name
        width: Math.min(implicitWidth, parent.width - (root.stamp ? Theme.settings.markGap + mark.width : 0))
        elide: root.wrap ? Text.ElideNone : Text.ElideRight
        wrapMode: root.wrap ? Text.WordWrap : Text.NoWrap
        text: root.text
        font.pixelSize: Theme.settings.rowSize
        color: root.dim ? Theme.color.off
             : root.akane && root.clickable && root.engaged ? Theme.color.fgStrong : Theme.color.label
      }

      StampMark {
        id: mark
        visible: root.stamp
        x: name.width + Theme.settings.markGap
        anchors.verticalCenter: name.verticalCenter
      }
    }

    Label {
      visible: text !== ""
      width: parent.width
      wrapMode: Text.WordWrap
      text: root.detail
      font.pixelSize: Theme.settings.detailSize
      color: root.warning ? Theme.color.warning : root.akane ? Theme.color.off : Theme.color.fgSubtle
    }
  }

  // on the page's color, which comes in over the texts from the left
  Item {
    id: overlay
    readonly property bool shown: root.engaged && !root.held && overRow.width > 0
    anchors.right: trail.left
    width: overRow.width + Theme.space.lg + (trail.width > 0 ? Theme.space.lg : 0)
    height: parent.height
    opacity: shown ? 1 : 0

    Rectangle {
      anchors.right: parent.left
      width: Theme.settings.overFade
      height: parent.height
      gradient: Gradient {
        orientation: Gradient.Horizontal
        GradientStop { position: 0; color: Qt.alpha(Theme.color.bgAlt, 0) }
        GradientStop { position: 1; color: Theme.color.bgAlt }
      }
    }
    Rectangle {
      anchors.fill: parent
      color: Theme.color.bgAlt
    }
    // never in the way of a drag while they don't show; Tab reaches them always
    Row {
      id: overRow
      x: Theme.space.lg
      anchors.verticalCenter: parent.verticalCenter
      spacing: Theme.space.sm
    }
  }

  Row {
    id: trail
    anchors.right: parent.right
    anchors.verticalCenter: parent.verticalCenter
    spacing: Theme.space.lg
  }

  FocusRing { shown: root.activeFocus }
}
