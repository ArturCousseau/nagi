pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import qs.components
import qs.dialogs
import "js/data.js" as Media

// Removable media panel (36a).
//   header: "Removable media" 盤
//   "mounted": name, size, "Open" (a click on the name too); "path · 12 GB free" under it
//   "not mounted": name, size, "Mount" (a click on the name too); the filesystem under it
//   footer: "Eject all" (asks first): unmounts everything and powers the drives off
AppletPanel {
  id: root

  readonly property var volumes: backendData !== null ? backendData.volumes : []
  readonly property var sections: Media.sections(volumes)

  title: "Removable media"
  kanji: "盤"
  switchVisible: false
  footerVisible: volumes.length > 0

  function ejectAll() {
    // the dialog may outlive the panel, so its answer runs the command on its own
    const cmd = [actions.nagi, "media", "eject", "--all"]
    const err = Dialogs.ask({
      title: "Eject all removable media?",
      button: "Eject all",
      destructive: false,
      detail: "Everything is unmounted and the drives are powered off."
    }, () => {
      console.info("media: nagi media eject --all")
      Quickshell.execDetached(cmd)
    })
    if (err) console.warn("media: " + err)
  }

  NagiAction { id: actions; name: "media" }

  PanelNote {
    text: root.backendData === null ? "reading…" : root.backendData.error ? root.backendData.error
        : root.volumes.length === 0 ? "no removable media" : ""
    error: root.backendData !== null && root.backendData.error !== undefined
  }

  PanelList {
    visible: root.volumes.length > 0

    Group { label: "mounted"; list: root.sections.mounted }
    Group { label: "not mounted"; list: root.sections.unmounted; divider: root.sections.mounted.length > 0 }
  }

  footerContent: FooterLink {
    text: "Eject all"
    onClicked: root.ejectAll()
  }

  component Group: PanelSection {
    id: group

    property var list: []

    visible: list.length > 0

    Repeater {
      model: ScriptModel { values: group.list; objectProp: "dev" }

      PanelItem {
        id: item
        required property var modelData
        readonly property bool mounted: modelData.mounted
        function act() {
          if (mounted) actions.launch(["open", modelData.path])
          else actions.run(modelData.dev, ["media", "mount", modelData.dev], "mounting…")
        }

        text: modelData.name
        centered: true
        tint: mounted ? root.theme.color.item : root.theme.color.fgSubtle
        meta: modelData.size
        onClicked: act()

        below: Label {
          width: parent.width
          wrapMode: Text.Wrap
          text: actions.text(item.modelData.dev) || (item.mounted
                ? item.modelData.path + (item.modelData.free ? " · " + item.modelData.free + " free" : "")
                : item.modelData.fstype)
          font.pixelSize: root.theme.applet.metaSize
          color: actions.failed(item.modelData.dev) ? root.theme.color.warning : root.theme.color.off
        }

        Button {
          text: item.mounted ? "Open" : "Mount"
          enabled: item.mounted || !actions.busy
          onClicked: item.act()
        }
      }
    }
  }
}
