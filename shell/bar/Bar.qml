pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Wayland
import qs
import qs.applets
import qs.components
import qs.services

// Top bar, one per screen. Applets come from BarConfig (bar.json):
//   left:   凪 (the system applet) │ <left applets>
//   center: <center applets>, a divider between two that show (the date │ the toggles)
//   right:  [● 00:42] <collapsible applets> ‹ │ <fixed applets>   (› while collapsed)
// The recording chip (applets/recording, "fixed" like 凪) shows only while recording.
// Dividers only after 凪, between the center's applets and between the collapsible and
// the fixed applets. One spacing everywhere: bar.gap between applets (and around a
// divider), bar.edge at both ends (35b).
PanelWindow {
  id: bar

  required property ShellScreen modelData
  screen: modelData
  // mapped again when the monitor's scale changes (ScaleFix)
  visible: scaleFix.shown

  ScaleFix {
    id: scaleFix
    window: bar
    name: "bar"
  }

  anchors {
    top: true
    left: true
    right: true
  }
  implicitHeight: Theme.size.bar
  // The space is asked for together with the first picture: once Hyprland has given the window
  // its width, before anything is drawn. Asked for when the window is made, it would be given
  // at once and with no event, on top of what is kept for a shell that restarted
  // (default/hypr/space.lua), and the windows would shrink twice. The dock does the same
  exclusionMode: ExclusionMode.Normal
  exclusiveZone: width !== implicitWidth ? Theme.size.bar : 0
  color: Theme.color.bgAlt

  WlrLayershell.namespace: "nagi-bar"
  WlrLayershell.layer: WlrLayer.Top
  // While a panel is open on this screen the bar can take the keyboard on demand (it
  // gets it when clicked, e.g. the click that opened the panel), so Esc reaches it: the
  // panel popup can't take keyboard focus on its own. Never exclusive: apps keep the
  // keyboard otherwise. Opened from the CLI, Esc works after a click on the bar/panel.
  readonly property bool panelHere: Panels.openId !== "" && Panels.openScreen === modelData.name
  WlrLayershell.keyboardFocus: panelHere ? WlrKeyboardFocus.OnDemand : WlrKeyboardFocus.None

  property bool collapsed: false

  // how many collapsible / fixed applets actually show (a failed one hides itself)
  function shownCount(repeater) {
    let n = 0
    for (let i = 0; i < repeater.count; i++) {
      const item = repeater.itemAt(i)
      if (item && item.shown) n++
    }
    return n
  }
  readonly property int collapsibleShown: shownCount(collapsibleRepeater)
  readonly property int centerShown: shownCount(centerRepeater)
  readonly property int fixedShown: shownCount(fixedRepeater)

  // Each entry carries the generation: the Repeater compares models by value, so a
  // reload with the same layout must still change them to rebuild (and reload) the slots.
  function sectionModel(list, filter) {
    const gen = BarConfig.generation
    return list.filter(filter).map(e => Object.assign({ generation: gen }, e))
  }
  readonly property var leftModel: sectionModel(BarConfig.layout.left, () => true)
  readonly property var centerModel: sectionModel(BarConfig.layout.center, () => true)
  readonly property var collapsibleModel: sectionModel(BarConfig.layout.right, e => e.collapsible)
  readonly property var fixedModel: sectionModel(BarConfig.layout.right, e => !e.collapsible)

  Item {
    focus: true
    Keys.onEscapePressed: Panels.close("", "Esc")
  }

  // a click on an empty part of the bar closes the open panel
  MouseArea {
    anchors.fill: parent
    enabled: bar.panelHere
    onClicked: Panels.close("", "click on the bar")
  }

  // bottom border, inside the bar height
  Rectangle {
    anchors.left: parent.left
    anchors.right: parent.right
    anchors.bottom: parent.bottom
    height: Theme.size.barBorder
    color: Theme.color.barLine
  }

  // ------------------------------------------------------------ left

  Row {
    anchors.left: parent.left
    anchors.leftMargin: Theme.bar.edge
    anchors.verticalCenter: parent.verticalCenter
    spacing: Theme.bar.gap

    // 凪 is the "system" applet (applets/system, "fixed": not in bar.json): a click
    // opens the system panel
    AppletSlot {
      id: systemSlot
      appletId: "system"
      section: "left"
      screen: bar.modelData
      generation: BarConfig.generation
      anchors.verticalCenter: parent.verticalCenter
    }

    // the bare mark, only while the applet doesn't show (failed to load)
    Label {
      visible: !systemSlot.shown
      anchors.verticalCenter: parent.verticalCenter
      text: "凪"
      font.family: Theme.font.display
      font.weight: Theme.font.displayBoldWeight
      font.pixelSize: Theme.size.text
      color: Theme.color.fg
    }

    Divider {}

    Repeater {
      model: bar.leftModel
      BarSlot { section: "left"; barScreen: bar.modelData }
    }
  }

  // ------------------------------------------------------------ center

  Row {
    anchors.centerIn: parent
    spacing: Theme.bar.gap

    // each applet after the first one that shows gets a divider before it
    Repeater {
      id: centerRepeater
      model: bar.centerModel

      Row {
        id: centerItem
        required property var modelData
        required property int index
        readonly property bool shown: slot.shown
        // another applet before this one shows
        readonly property bool after: {
          bar.centerShown
          for (let i = 0; i < index; i++) {
            const item = centerRepeater.itemAt(i)
            if (item && item.shown) return true
          }
          return false
        }
        visible: shown
        anchors.verticalCenter: parent ? parent.verticalCenter : undefined
        spacing: Theme.bar.gap

        Divider { visible: centerItem.after }

        BarSlot {
          id: slot
          modelData: centerItem.modelData
          section: "center"
          barScreen: bar.modelData
        }
      }
    }
  }

  // ------------------------------------------------------------ right

  Row {
    // after a restart: shown whole, the system's state read (Startup)
    opacity: Startup.holding ? 0 : 1
    anchors.right: parent.right
    anchors.rightMargin: Theme.bar.edge
    anchors.verticalCenter: parent.verticalCenter
    spacing: Theme.bar.gap

    // hides itself when nothing is being recorded
    AppletSlot {
      appletId: "recording"
      section: "right"
      screen: bar.modelData
      generation: BarConfig.generation
      anchors.verticalCenter: parent.verticalCenter
    }

    Row {
      anchors.verticalCenter: parent.verticalCenter
      spacing: Theme.bar.gap
      visible: !bar.collapsed && bar.collapsibleShown > 0

      Repeater {
        id: collapsibleRepeater
        model: bar.collapsibleModel
        BarSlot { section: "right"; barScreen: bar.modelData }
      }
    }

    // collapses / shows only the collapsible applets
    Label {
      anchors.verticalCenter: parent.verticalCenter
      visible: bar.collapsibleShown > 0
      text: bar.collapsed ? "›" : "‹"
      font.family: Theme.font.display
      font.pixelSize: Theme.size.text
      color: Theme.color.fgSubtle

      MouseArea {
        anchors.fill: parent
        anchors.margins: -Theme.space.xs
        cursorShape: Qt.PointingHandCursor
        onClicked: bar.collapsed = !bar.collapsed
      }
    }

    Divider {
      visible: bar.collapsibleShown > 0 && bar.fixedShown > 0
    }

    Repeater {
      id: fixedRepeater
      model: bar.fixedModel
      BarSlot { section: "right"; barScreen: bar.modelData }
    }
  }
}
