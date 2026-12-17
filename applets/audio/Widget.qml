import QtQuick
import qs.components
import qs.services

// Default sink: volume icon + number (font.display), bar.iconGap apart (35b). Muted: only
// the volume-muted icon, in color.off. 0 % unmuted is not muted: the icon and "0". Scroll over it: ±settings.step % (up = louder; natural scrolling
// handled through wheel.inverted; touchpad deltas add up to one notch per step).
AppletWidget {
  id: root

  hidden: !Audio.ready
  // settings.simulate: { "volume": 0, "muted": true } draws that state instead of the real
  // one (tests and screenshots: nothing is changed)
  readonly property var simulate: settings.simulate || null
  readonly property bool muted: simulate ? simulate.muted === true : Audio.muted
  readonly property real volume: simulate ? Number(simulate.volume) || 0 : Audio.volume
  readonly property color tint: muted ? theme.color.off : theme.color.fg

  implicitWidth: row.implicitWidth
  implicitHeight: row.implicitHeight

  Row {
    id: row
    spacing: root.theme.bar.iconGap

    Icon {
      anchors.verticalCenter: parent.verticalCenter
      name: root.muted ? "volume-muted" : "volume"
      color: root.tint
    }

    Label {
      anchors.verticalCenter: parent.verticalCenter
      visible: !root.muted
      text: Math.round(root.volume * 100)
      font.family: root.theme.font.display
      font.weight: root.theme.font.displayWeight
      font.pixelSize: root.theme.size.text
      color: root.tint
    }
  }

  MouseArea {
    anchors.fill: parent
    acceptedButtons: Qt.NoButton
    property real acc: 0
    onWheel: wheel => {
      const step = (root.settings.step || 5) / 100
      acc += wheel.inverted ? -wheel.angleDelta.y : wheel.angleDelta.y
      while (Math.abs(acc) >= 120) {
        Audio.step(acc > 0 ? step : -step)
        acc -= acc > 0 ? 120 : -120
      }
    }
  }
}
