import QtQuick
import Quickshell
import qs
import qs.components
import "js/nav.js" as Nav

// A select with many or long options (Nav.selectStyle "menu"), as the canvas' Resolution
// row: a box settings.controlWidth × controlHeight, border color.border (hover / focus
// fgSubtle), the chosen label and › (off). Click, Space or Enter opens the menu under it
// (SelectMenu, in the window's overlay): ↑↓ move, Enter picks, Esc closes. ←→ on the closed
// box move the choice.
FocusScope {
  id: root

  property var row: null
  property var value: null
  property var entry: undefined
  // a page's own view (Displays) picks through this instead of `nagi settings set`
  property var pick: null

  function choose(v) {
    if (root.pick) root.pick(v)
    else SettingsState.set(root.row, v)
  }

  readonly property var chosen: row ? row.options.find(o => String(o.value) === String(value)) : null
  property Item menu: null

  implicitWidth: Theme.settings.controlWidth
  implicitHeight: Theme.settings.controlHeight
  activeFocusOnTab: true

  function openMenu() {
    if (root.menu) return
    const overlay = QsWindow.window ? QsWindow.window.overlay : null
    if (!overlay) return
    const p = root.mapToItem(overlay, 0, root.height)
    root.menu = menuComponent.createObject(overlay, { box: root, listX: p.x, listY: p.y })
    root.menu.forceActiveFocus()
  }

  function closeMenu() {
    if (!root.menu) return
    root.menu.destroy()
    root.menu = null
    root.forceActiveFocus()
  }

  Keys.onSpacePressed: root.openMenu()
  Keys.onReturnPressed: root.openMenu()
  Keys.onEnterPressed: root.openMenu()
  Keys.onLeftPressed: root.choose(Nav.cycleOption(root.row, root.value, -1))
  Keys.onRightPressed: root.choose(Nav.cycleOption(root.row, root.value, 1))

  Component.onDestruction: if (root.menu) root.menu.destroy()

  Rectangle {
    anchors.fill: parent
    color: "transparent"
    radius: Theme.radius.chip
    border.width: Theme.button.border
    border.color: area.containsMouse || root.activeFocus || root.menu ? Theme.color.fgSubtle : Theme.color.border
  }

  Label {
    anchors.left: parent.left
    anchors.leftMargin: Theme.settings.controlPaddingX
    anchors.right: chevron.left
    anchors.rightMargin: Theme.space.sm
    anchors.verticalCenter: parent.verticalCenter
    text: root.chosen ? root.chosen.label : root.value === null ? "" : String(root.value)
    elide: Text.ElideRight
    font.pixelSize: Theme.size.textSmall
    color: Theme.color.fg
  }

  Icon {
    id: chevron
    anchors.right: parent.right
    anchors.rightMargin: Theme.settings.controlPaddingX
    anchors.verticalCenter: parent.verticalCenter
    name: "chevron-right"
    size: Theme.size.icon * 0.75
    color: Theme.color.off
  }

  MouseArea {
    id: area
    anchors.fill: parent
    hoverEnabled: true
    cursorShape: Qt.PointingHandCursor
    onClicked: {
      root.forceActiveFocus()
      root.menu ? root.closeMenu() : root.openMenu()
    }
  }

  Component {
    id: menuComponent
    SelectMenu {}
  }
}
