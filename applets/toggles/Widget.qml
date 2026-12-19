pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import qs.components
import qs.idle
import qs.services

// The toggles, in the center next to the date (35b): first the keyboard layout ("BR",
// font.display, UPPERCASE; only with 2+ layouts: one layout, it isn't there), then one
// icon (size.icon, color.fg) for each of the menu's toggles that is on, bar.gap apart.
// settings.show, in order: "layout", "stay-awake", "mic-mute". Do not disturb is not a
// toggle: the bell shows it (applets/notifications).
// Click on the layout: `nagi keyboard layout next` (a short chip behind it); on an icon: it
// turns that toggle off (its own `nagi` command). Right click: the menu's Toggle.
// Nothing to show: the applet is hidden (and the divider before it goes).
// settings.simulate: { "layouts": ["us", "br"], "layout": "br", "on": ["stay-awake"] } draws
// that state instead of the real one (tests and screenshots: clicks only log).
AppletWidget {
  id: root

  readonly property string nagi: Quickshell.shellDir + "/../bin/nagi"
  // a plain copy: arrays nested in the settings come as lists Array.isArray refuses
  readonly property var simulate: settings.simulate ? JSON.parse(JSON.stringify(settings.simulate)) : null
  readonly property var show: Array.isArray(settings.show) ? settings.show : []

  readonly property var layouts: simulate ? (simulate.layouts || []) : keyboard.layouts
  readonly property string layoutCode: (simulate ? (simulate.layout || "") : keyboard.code).toUpperCase()
  readonly property bool layoutShown: show.indexOf("layout") !== -1 && layouts.length > 1 && layoutCode !== ""

  readonly property var known: ({
    "stay-awake": { icon: "eye", on: Idle.manual, off: ["idle", "inhibit", "off"] },
    "mic-mute": { icon: "mic-off", on: Audio.sourceReady && Audio.sourceMuted, off: ["audio", "mic-mute", "off"] }
  })
  function isOn(id) {
    if (simulate) return Array.isArray(simulate.on) && simulate.on.indexOf(id) !== -1
    return known[id].on
  }
  readonly property var active: show.filter(id => known[id] !== undefined && isOn(id))

  hidden: !layoutShown && active.length === 0
  implicitWidth: row.implicitWidth
  implicitHeight: Math.max(row.implicitHeight, theme.size.chip)

  function run(args) {
    console.info("toggles: nagi " + args.join(" ") + (simulate ? " (simulated: not run)" : ""))
    if (!simulate) Quickshell.execDetached([root.nagi].concat(args))
  }

  Row {
    id: row
    anchors.verticalCenter: parent.verticalCenter
    spacing: root.theme.bar.gap

    // the layout: a click switches it; the chip shows for motion.blink × 2 after it
    Item {
      id: layout
      visible: root.layoutShown
      anchors.verticalCenter: parent.verticalCenter
      implicitWidth: code.implicitWidth
      implicitHeight: code.implicitHeight
      property bool flash: false

      Rectangle {
        visible: layout.flash || layoutArea.pressed
        x: -root.theme.space.sm
        width: parent.width + 2 * root.theme.space.sm
        height: root.theme.size.chip
        anchors.verticalCenter: parent.verticalCenter
        radius: root.theme.radius.chip
        color: root.theme.color.surfaceAlt
      }

      Label {
        id: code
        text: root.layoutCode
        font.family: root.theme.font.display
        font.weight: root.theme.font.displayWeight
        font.pixelSize: root.theme.size.text
        color: root.theme.color.fg
      }

      Timer {
        id: flashTimer
        interval: 2 * root.theme.motion.blink
        onTriggered: layout.flash = false
      }

      MouseArea {
        id: layoutArea
        anchors.fill: parent
        anchors.margins: -root.theme.space.sm
        acceptedButtons: Qt.LeftButton | Qt.RightButton
        cursorShape: Qt.PointingHandCursor
        onClicked: mouse => {
          if (mouse.button === Qt.RightButton) return root.run(["launcher", "open", "nagi/toggle"])
          layout.flash = true
          flashTimer.restart()
          root.run(["keyboard", "layout", "next"])
        }
      }
    }

    Repeater {
      model: root.active

      Icon {
        id: mark
        required property string modelData
        anchors.verticalCenter: parent ? parent.verticalCenter : undefined
        name: root.known[modelData] ? root.known[modelData].icon : ""
        color: root.theme.color.fg

        MouseArea {
          anchors.fill: parent
          anchors.margins: -root.theme.space.xs
          acceptedButtons: Qt.LeftButton | Qt.RightButton
          cursorShape: Qt.PointingHandCursor
          onClicked: mouse => root.run(mouse.button === Qt.RightButton ? ["launcher", "open", "nagi/toggle"]
                                                                       : root.known[mark.modelData].off)
        }
      }
    }
  }

  // the active layout from Hyprland (shared with the lock screen)
  KeyboardLayout {
    id: keyboard
  }
}
