import QtQuick
import QtQuick.Effects
import qs

// The mark under a dock icon (js/marks.js): "focus" the red line (dock.focusWidth ×
// focusHeight, color.active); "one" / "two" dashes (dock.dashWidth × dashHeight, color.fg,
// dashGap apart); "none" nothing (the room stays, so icons don't move). Centred, x
// snapped to the physical pixel grid. dock.focusGlow > 0 (Akane, 44e): the red line glows.
Item {
  id: root

  property string mark: "none"
  property int dashes: 0
  property real dpr: 1

  function px(v) { return Math.round(v * dpr) / dpr }

  implicitHeight: Math.max(Theme.dock.focusHeight, Theme.dock.dashHeight)

  Rectangle {
    visible: root.mark === "focus"
    x: root.px((root.width - width) / 2)
    width: Theme.dock.focusWidth
    height: Theme.dock.focusHeight
    color: Theme.color.active

    layer.enabled: visible && Theme.dock.focusGlow > 0
    layer.effect: MultiEffect {
      autoPaddingEnabled: true
      shadowEnabled: true
      shadowColor: Theme.color.active
      shadowOpacity: Theme.dock.focusGlowOpacity
      shadowBlur: Math.min(1, Theme.dock.focusGlow / 16)
    }
  }

  Row {
    visible: root.dashes > 0
    x: root.px((root.width - width) / 2)
    spacing: Theme.dock.dashGap

    Repeater {
      model: root.dashes
      Rectangle {
        width: Theme.dock.dashWidth
        height: Theme.dock.dashHeight
        color: Theme.color.fg
      }
    }
  }
}
