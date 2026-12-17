pragma ComponentBehavior: Bound
import QtQuick
import qs.components
import "js/data.js" as LocalSend

// LocalSend panel (36a): what can be known without speaking its protocol (no
// "Receive" switch, no nearby devices).
//   header: "LocalSend" 送
//   "this device": the app's alias, the stamp and "running" while it runs
//   "received": the app's receive history, newest first; a click opens the file
//   footer: "Open received folder" · "Open LocalSend"
AppletPanel {
  id: root

  readonly property bool known: backendData !== null
  readonly property var received: known ? backendData.received : []

  title: "LocalSend"
  kanji: "送"
  switchVisible: false
  externalLabel: "Open LocalSend"
  onExternalClicked: actions.launch(["localsend", "open"])

  NagiAction { id: actions; name: "localsend" }

  PanelNote {
    text: !root.known ? "reading…" : root.backendData.error || ""
    error: root.known
    bottomPadding: visible ? root.theme.applet.itemGap : 0
  }

  PanelList {
    visible: root.known

    PanelSection {
      label: "this device"

      PanelItem {
        readonly property bool on: root.known && root.backendData.running
        text: root.known ? root.backendData.alias : ""
        chosen: on
        meta: on ? "running" : "not running"
        clickable: !on
        onClicked: actions.launch(["localsend", "open"])
      }
    }

    PanelSection {
      divider: true
      label: "received"

      PanelNote { text: root.received.length === 0 ? "nothing received yet" : "" }

      Repeater {
        model: root.received

        PanelItem {
          required property var modelData

          text: modelData.name
          meta: LocalSend.when(modelData.time, Date.now())
          onClicked: actions.launch(["open", modelData.path])

          leading: Icon {
            name: "file"
            color: root.theme.color.fgSubtle
          }
        }
      }
    }
  }

  footerContent: FooterLink {
    text: "Open received folder"
    onClicked: if (root.known) actions.launch(["open", root.backendData.folder])
  }
}
