import QtQuick
import qs
import qs.components
import "js/nav.js" as Nav

// A select drawn as the themes' miniatures (`style: "themes"`: Appearance), across the row:
// each theme's own colors, read from its theme.json (ThemeMini), its name under it. The one in
// use has a red outline and the stamp after its name. One Tab stop: ←→ go through them (the
// focus ring), Enter / Space or a click pick one (`nagi theme set`, through the row's `set`).
Item {
  id: root

  property var row: null
  property var value: null
  property var entry: undefined

  // kept while the list says the same: a reload never rebuilds the miniatures
  property var options: []
  property int at: 0
  readonly property int chosen: options.findIndex(o => String(o.value) === String(value))

  function _take() {
    const list = root.row && root.row.options ? root.row.options : []
    if (JSON.stringify(list) !== JSON.stringify(root.options)) root.options = list
  }
  onRowChanged: root._take()
  Component.onCompleted: root._take()

  function pick(i) {
    const o = root.options[i]
    if (o) SettingsState.set(root.row, o.value)
  }

  implicitWidth: flow.implicitWidth
  implicitHeight: Math.max(flow.implicitHeight, Theme.settings.themeHeight)
  activeFocusOnTab: true
  onActiveFocusChanged: if (activeFocus && root.chosen >= 0) root.at = root.chosen
  Keys.onLeftPressed: root.at = Nav.moveIndex(root.at, -1, root.options.length)
  Keys.onRightPressed: root.at = Nav.moveIndex(root.at, 1, root.options.length)
  Keys.onReturnPressed: root.pick(root.at)
  Keys.onEnterPressed: root.pick(root.at)
  Keys.onSpacePressed: root.pick(root.at)

  Flow {
    id: flow
    x: (root.width - width) / 2
    width: Nav.gridWidth(root.options.length, Theme.settings.themeWidth, Theme.settings.themeGap, root.width, SettingsState.wide.width)
    spacing: Theme.settings.themeGap

    Repeater {
      model: root.options
      Item {
        id: tile
        required property var modelData
        required property int index
        readonly property bool chosen: index === root.chosen
        readonly property bool lit: chosen || area.containsMouse || (root.activeFocus && index === root.at)

        width: Theme.settings.themeWidth
        height: Theme.settings.themeHeight + Theme.settings.themeLabelGap + name.implicitHeight

        ThemeMini {
          id: mini
          width: parent.width
          height: Theme.settings.themeHeight
          theme: tile.modelData.value

          FocusRing {
            anchors.margins: -(Theme.settings.themeOffset + Theme.settings.themeBorder + Theme.button.focusGap)
            shown: root.activeFocus && tile.index === root.at
          }

          // the one in use: a red outline, set off from the picture
          Rectangle {
            visible: tile.chosen
            anchors.fill: parent
            anchors.margins: -(Theme.settings.themeOffset + Theme.settings.themeBorder)
            color: "transparent"
            border.width: Theme.settings.themeBorder
            border.color: Theme.color.active
          }
        }

        Label {
          id: name
          anchors.top: mini.bottom
          anchors.topMargin: Theme.settings.themeLabelGap
          width: Math.min(implicitWidth, tile.width - Theme.settings.markGap - stamp.width)
          elide: Text.ElideRight
          text: tile.modelData.label
          font.pixelSize: Theme.settings.controlSize
          color: tile.lit ? Theme.color.fgStrong : Theme.color.fgMuted
        }

        StampMark {
          id: stamp
          anchors.left: name.right
          anchors.leftMargin: Theme.settings.markGap
          anchors.verticalCenter: name.verticalCenter
          visible: tile.chosen
        }

        MouseArea {
          id: area
          anchors.fill: parent
          hoverEnabled: true
          cursorShape: Qt.PointingHandCursor
          onClicked: root.pick(tile.index)
        }
      }
    }
  }
}
