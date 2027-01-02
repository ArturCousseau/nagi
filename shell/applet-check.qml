import QtQuick
import Quickshell
import Quickshell.Io
import qs
// the same modules as shell.qml: an applet outside shell/ can import only what its shell does
import qs.bar
import qs.applets
import qs.osd
import qs.dialogs
import qs.notifications
import qs.lock
import qs.idle
import qs.dock
import qs.launcher
import qs.components
import qs.services
import qs.windows
import qs.overview
import qs.capture
import qs.settings
import qs.wallpaper
import qs.polkit

// The entry of `nagi applet check` (bin/nagi-applet-check.mjs), a shell of its own with no screen:
// one applet's real Widget.qml and Panel.qml, as AppletSlot and PanelHost give them their five
// properties, first with no data and then with the backend's, drawn into one picture. Nothing
// here is part of the session's shell or of the greeter's copy.
// NAGI_CHECK: a JSON file with { widget, panel, settings, data, hasData, theme, above, out }.
// What it has to say goes to the log in lines that start with "nagi-check ".
ShellRoot {
  id: root

  property var job: ({})
  // the two pictures of `stage`, kept while the sheet shows them
  property var shots: []
  readonly property var states: root.job.hasData ? ["without data", "with data"] : ["without data"]
  readonly property real scale: win.devicePixelRatio

  function say(what, more) { console.info("nagi-check " + JSON.stringify(Object.assign({ at: what }, more))) }

  FileView {
    id: file
    path: Quickshell.env("NAGI_CHECK")
    blockLoading: true
  }

  // what the loaded root is like: what the bar would make of it
  function look(loader) {
    const item = loader.item
    if (!item) return { loaded: false }
    return {
      loaded: true,
      contract: ["backendData", "settings", "theme", "screen", "panelOpen"].every(p => p in item),
      hidden: item.hidden === true,
      width: item.implicitWidth,
      height: item.implicitHeight
    }
  }

  function load(loader, url, data, open) {
    loader.setSource(url, { backendData: data, settings: root.job.settings, theme: Theme, screen: win.screen, panelOpen: open })
  }

  function start() {
    if (root.shots.length || !Theme.ready || settle.running) return
    root.say("widget", { state: 0 })
    root.load(widget, root.job.widget, null, false)
    if (root.job.panel) {
      root.say("panel", { state: 0 })
      root.load(panel, root.job.panel, null, true)
      if (widget.item && "panelOpen" in widget.item) widget.item.panelOpen = true
    }
    settle.restart()
  }

  // the widget is the same one, as on the bar when the first answer comes; the panel a new one,
  // as when it is opened after it
  function feed() {
    root.say("widget", { state: 1 })
    if (widget.item && "backendData" in widget.item) widget.item.backendData = root.job.data
    if (root.job.panel) {
      root.say("panel", { state: 1 })
      panel.source = ""
      root.load(panel, root.job.panel, root.job.data, true)
    }
    settle.restart()
  }

  Connections {
    target: Theme
    function onReadyChanged() { Qt.callLater(root.start) }
  }

  // long enough for a meter's animation and for what an applet does a moment after it loads
  Timer {
    id: settle
    interval: 1000
    onTriggered: {
      root.say("look", { state: root.shots.length, widget: root.look(widget), panel: root.job.panel ? root.look(panel) : null })
      stage.grabToImage(shot => {
        root.shots = root.shots.concat([shot])
        if (root.shots.length < root.states.length) root.feed()
        else drawn.restart()
      })
    }
  }

  // the sheet's pictures are in place
  Timer {
    id: drawn
    interval: 100
    onTriggered: sheet.grabToImage(shot => {
      root.say("done", { saved: shot.saveToFile(root.job.out) })
      Qt.exit(0)
    })
  }

  FloatingWindow {
    id: win
    color: "transparent"
    implicitWidth: 1280
    implicitHeight: 720

    Component.onCompleted: {
      root.job = JSON.parse(file.text())
      Qt.callLater(root.start)
    }

    // the bar with the applet, and its panel under it
    Rectangle {
      id: stage
      width: Math.ceil(Math.max(Theme.applet.width, panel.width, widget.width) + 2 * Theme.space.lg)
      height: Math.ceil(panel.visible ? panel.y + panel.height + Theme.space.lg : bar.height + Theme.space.lg)
      color: Theme.color.bg

      Rectangle {
        id: bar
        width: parent.width
        height: Theme.size.bar
        color: Theme.color.bgAlt

        Rectangle {
          anchors.bottom: parent.bottom
          width: parent.width
          height: Theme.size.barBorder
          color: Theme.color.barLine
        }

        // the open chip (AppletSlot)
        Rectangle {
          visible: panel.visible && widget.visible
          x: widget.x - Theme.space.sm
          width: widget.width + 2 * Theme.space.sm
          height: Theme.size.chip
          anchors.verticalCenter: parent.verticalCenter
          radius: Theme.radius.chip
          color: Theme.color.surfaceAlt
        }

        Loader {
          id: widget
          visible: item !== null && item.hidden !== true
          x: Theme.space.lg + Theme.space.sm
          width: item ? item.implicitWidth : 0
          height: item ? item.implicitHeight : 0
          anchors.verticalCenter: parent.verticalCenter
        }

        Label {
          visible: !widget.visible
          x: Theme.space.lg + Theme.space.sm
          anchors.verticalCenter: parent.verticalCenter
          text: widget.item ? "hidden" : "Widget.qml didn't load"
          color: Theme.color.off
        }
      }

      Loader {
        id: panel
        visible: item !== null
        x: Theme.space.lg
        y: bar.height + Theme.panel.gap
        width: item ? item.implicitWidth : 0
        height: item ? item.implicitHeight : 0
      }
    }

    Rectangle {
      id: sheet
      width: Math.max(above.width, body.width)
      height: body.y + body.height
      color: Theme.color.bg

      // the themes drawn before this one
      Image {
        id: above
        source: root.job.above || ""
        width: source != "" ? implicitWidth / root.scale : 0
        height: source != "" ? implicitHeight / root.scale : 0
      }

      Row {
        id: body
        y: above.height
        padding: Theme.space.lg
        spacing: Theme.space.lg

        Repeater {
          model: root.shots

          Column {
            id: one
            required property var modelData
            required property int index
            spacing: Theme.space.sm

            Label {
              text: root.states[one.index] + " · " + root.job.theme
              font.pixelSize: Theme.size.textSmall
              color: Theme.color.fgSubtle
            }

            Image {
              source: one.modelData.url
              width: implicitWidth / root.scale
              height: implicitHeight / root.scale
            }
          }
        }
      }
    }
  }
}
