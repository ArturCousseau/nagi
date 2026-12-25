pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import qs.dialogs

// Tailscale panel (36a).
//   header: "Tailscale" 繋, the switch: `nagi tailscale up|down`
//   "this device": name (stamp while up), IP, "Copy IP" (a click on the name too)
//   "machines": a dot (color.charging online, color.offMuted offline), "online" /
//     "offline 9 d", "SSH" on the online ones (a click on the name too): a terminal
//   "exit node": None and the machines that offer it, the chosen one with the stamp
//   footer (right): "Admin console"
AppletPanel {
  id: root

  readonly property bool known: backendData !== null
  readonly property bool up: known && backendData.up === true

  title: "Tailscale"
  kanji: "繋"
  dimmed: known && !up
  switchVisible: known && backendData.state !== ""
  switchChecked: up
  onSwitchToggled: {
    if (!root.up) actions.run("switch", ["tailscale", "up"], "connecting…")
    else if (!check.running && !actions.busy) check.running = true
  }
  externalLabel: "Admin console"
  onExternalClicked: actions.launch(["open", "https://login.tailscale.com/admin/machines"])

  NagiAction { id: actions; name: "tailscale" }

  function down() { actions.run("switch", ["tailscale", "down"], "disconnecting…") }

  // switching off asks only when it would cut a connection (SSH to or from a machine of
  // the tailnet); when that can't be read, it asks too
  Process {
    id: check
    command: [actions.nagi, "tailscale", "connections", "--json"]
    stdout: StdioCollector { id: found }
    onExited: {
      let d = null
      try {
        d = JSON.parse(found.text)
      } catch (e) {}
      const unknown = d === null || d.error !== undefined
      console.info("tailscale: " + (unknown ? "connections unknown" : d.active.length + " connections over the tailnet"))
      if (!unknown && d.active.length === 0) {
        root.down()
        return
      }
      // the closure outlives the panel (the dialog closes it)
      const nagi = actions.nagi
      const err = Dialogs.ask({ title: "Turn Tailscale off?", button: "Turn off", destructive: false,
        detail: unknown ? "Couldn't tell whether a connection is using it." : "This cuts " + d.text + "." },
        () => Quickshell.execDetached([nagi, "tailscale", "down"]))
      if (err) console.warn("tailscale: " + err)
    }
  }

  PanelNote {
    text: actions.text("switch") || (!root.known ? "reading…" : root.backendData.error ? root.backendData.error
        : root.backendData.state === "NeedsLogin" ? "signed out: run `tailscale login`" : !root.up ? "Tailscale is off" : "")
    error: actions.failed("switch") || (root.known && root.backendData.error !== undefined)
    bottomPadding: visible && root.up ? root.theme.applet.itemGap : 0
  }

  PanelList {
    visible: root.up

    PanelSection {
      label: "this device"

      PanelItem {
        text: root.up ? root.backendData.self.name : ""
        chosen: true
        centered: true
        meta: root.up ? root.backendData.self.ip : ""
        onClicked: actions.launch(["tailscale", "copy-ip"])

        Button {
          text: "Copy IP"
          onClicked: actions.launch(["tailscale", "copy-ip"])
        }
      }
    }

    PanelSection {
      visible: root.up && root.backendData.machines.length > 0
      divider: true
      label: "machines"

      Repeater {
        model: ScriptModel { values: root.up ? root.backendData.machines : []; objectProp: "name" }

        PanelItem {
          id: item
          required property var modelData

          text: modelData.name
          centered: true
          tint: modelData.online ? root.theme.color.item : root.theme.color.fgSubtle
          meta: modelData.meta
          clickable: modelData.online
          onClicked: actions.launch(["tailscale", "ssh", modelData.name])

          leading: Rectangle {
            width: root.theme.applet.dotSize
            height: root.theme.applet.dotSize
            radius: root.theme.radius.chip
            color: item.modelData.online ? root.theme.color.charging : root.theme.color.offMuted
          }

          Button {
            visible: item.modelData.online
            text: "SSH"
            onClicked: actions.launch(["tailscale", "ssh", item.modelData.name])
          }
        }
      }
    }

    PanelSection {
      divider: true
      label: "exit node"

      Repeater {
        model: ScriptModel {
          values: !root.up ? [] : [{ name: "None", target: "none", exit: root.backendData.exitNode === "", online: true }]
            .concat(root.backendData.exitNodes.map(n => ({ name: n.name, target: n.name, exit: n.exit, online: n.online })))
          objectProp: "target"
        }

        PanelItem {
          required property var modelData

          text: modelData.name
          chosen: modelData.exit
          tint: modelData.online ? root.theme.color.item : root.theme.color.fgSubtle
          clickable: !modelData.exit && !actions.busy
          meta: actions.text("exit " + modelData.target)
          metaColor: actions.failed("exit " + modelData.target) ? root.theme.color.warning : root.theme.color.off
          onClicked: actions.run("exit " + modelData.target, ["tailscale", "exit-node", modelData.target], "switching…")
        }
      }
    }
  }
}
