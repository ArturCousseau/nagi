pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import qs.components
import "js/data.js" as Docker

// Docker panel (36a).
//   header: "Docker" 箱, "N running" / "daemon stopped"
//   sections "running" (ports on the right, "image · up 2 h" under the name, Stop) and
//     "stopped" (Start). A click on a name opens its logs in a terminal
//   footer: "Logs…": one container: its logs; more: pick one (a click on its name)
AppletPanel {
  id: root

  readonly property bool known: backendData !== null
  readonly property bool up: known && backendData.daemon === true
  readonly property var containers: up ? backendData.containers : []
  readonly property var sections: Docker.sections(containers)
  property bool picking: false

  title: "Docker"
  kanji: "箱"
  dimmed: known && !up
  switchVisible: false
  footerVisible: containers.length > 0

  function logs(name) {
    root.picking = false
    actions.launch(["docker", "logs", name])
  }

  NagiAction { id: actions; name: "docker" }

  headerContent: Label {
    text: !root.known ? "" : !root.up ? "daemon stopped" : root.picking ? "pick a container" : root.backendData.running + " running"
    font.pixelSize: root.theme.applet.metaSize
    color: root.theme.color.fgSubtle
  }

  PanelNote {
    text: !root.known ? "reading…" : root.backendData.error ? root.backendData.error
        : !root.up ? "The Docker daemon isn't running" : root.containers.length === 0 ? "no containers" : ""
    error: root.known && root.backendData.error !== undefined
  }

  PanelList {
    visible: root.containers.length > 0

    Group { label: "running"; list: root.sections.running }
    Group { label: "stopped"; list: root.sections.stopped; divider: root.sections.running.length > 0 }
  }

  footerContent: FooterLink {
    text: root.picking ? "Cancel" : "Logs…"
    onClicked: {
      if (root.picking) root.picking = false
      else if (root.containers.length === 1) root.logs(root.containers[0].name)
      else root.picking = true
    }
  }

  component Group: PanelSection {
    id: group

    property var list: []

    visible: list.length > 0

    Repeater {
      model: ScriptModel { values: group.list; objectProp: "name" }

      PanelItem {
        id: item
        required property var modelData

        text: modelData.name
        centered: true
        tint: modelData.running ? root.theme.color.item : root.theme.color.fgSubtle
        meta: modelData.ports.join(", ")
        onClicked: root.logs(modelData.name)

        below: Label {
          width: parent.width
          elide: Text.ElideRight
          text: actions.text(item.modelData.name) || item.modelData.image + " · " + item.modelData.status
          font.pixelSize: root.theme.applet.metaSize
          color: actions.failed(item.modelData.name) ? root.theme.color.warning : root.theme.color.off
        }

        Button {
          visible: !root.picking
          text: item.modelData.running ? "Stop" : "Start"
          enabled: !actions.busy
          onClicked: actions.run(item.modelData.name, ["docker", item.modelData.running ? "stop" : "start", item.modelData.name],
                                 item.modelData.running ? "stopping…" : "starting…")
        }
      }
    }
  }
}
