import QtQuick
import Quickshell
import qs
import qs.components
import qs.services
import "js/nav.js" as Nav

// A select with many or long options (Nav.selectStyle "menu"): the chosen label (item; hover,
// focus or open fgStrong), at most settings.controlWidth wide with its ⌄. Click, Space or Enter opens the menu under it
// (SelectMenu, in the window's overlay): ↑↓ move, Enter picks, Esc closes. ←→ on the closed
// one move the choice. An option with an `icon` (a name of the icon theme or a path, "" too: an
// app) shows it before its label, resolved as the dock's (AppIcons).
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
  // nothing chosen: what applies by itself (a row's automaticCommand), an option or a bare name
  readonly property string automatic: !chosen && !value && entry && entry.automatic ? entry.automatic : ""
  readonly property var shown: chosen || (row && automatic !== "" ? row.options.find(o => String(o.value) === automatic)
                                                                    || { value: automatic, label: automatic.replace(/\.desktop$/, "") } : null)
  property Item menu: null

  readonly property bool lit: area.containsMouse || activeFocus || menu !== null
  property real menuWidth: Math.max(width, Theme.settings.controlWidth)   // a view with long options sets it

  readonly property bool pictured: !!shown && shown.icon !== undefined
  readonly property real pictureWidth: pictured ? Theme.settings.appIcon + Theme.space.sm : 0

  implicitWidth: Math.min(Theme.settings.controlWidth, pictureWidth + label.implicitWidth + Theme.settings.chevronGap + Theme.settings.chevronSize)
  implicitHeight: Theme.settings.controlHeight
  activeFocusOnTab: true

  function openMenu() {
    if (root.menu) return
    const overlay = QsWindow.window ? QsWindow.window.overlay : null
    if (!overlay) return
    const p = root.mapToItem(overlay, 0, root.height)
    root.menu = menuComponent.createObject(overlay, { box: root, listX: Math.max(0, p.x + root.width - root.menuWidth), listY: p.y })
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

  // the window was resized: the box is somewhere else
  Connections {
    target: root.menu ? root.menu.parent : null
    function onWidthChanged() { root.closeMenu() }
    function onHeightChanged() { root.closeMenu() }
  }

  Component.onDestruction: if (root.menu) root.menu.destroy()

  AppIcon {
    visible: root.pictured
    x: label.x + label.width - Math.min(label.implicitWidth, label.width) - root.pictureWidth
    anchors.verticalCenter: parent.verticalCenter
    size: Theme.settings.appIcon
    source: root.pictured ? AppIcons.url(root.shown.icon) : ""
    backing: false
    fallbackIcon: ""
  }

  Label {
    id: label
    anchors.left: parent.left
    anchors.leftMargin: root.pictureWidth
    anchors.right: chevron.left
    anchors.rightMargin: Theme.settings.chevronGap
    anchors.verticalCenter: parent.verticalCenter
    horizontalAlignment: Text.AlignRight
    text: root.shown ? root.shown.label + (root.automatic !== "" ? " (automatic)" : "") : root.value === null || root.value === "" ? "Not set" : String(root.value)
    elide: Text.ElideRight
    font.pixelSize: Theme.settings.controlSize
    color: root.lit ? Theme.color.fgStrong : !root.shown && !root.value ? Theme.color.off : Theme.color.item
  }

  Icon {
    id: chevron
    anchors.right: parent.right
    anchors.verticalCenter: parent.verticalCenter
    name: "chevron-down"
    size: Theme.settings.chevronSize
    stroke: Theme.settings.chevronStroke
    color: Theme.layout.settings === "akane" ? Theme.color.off : Theme.color.fgSubtle
  }

  FocusRing { shown: root.activeFocus }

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
