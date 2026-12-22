import QtQuick
import Quickshell.Io
import qs
import qs.components

// The Bar page (`view: "bar"`): one row per applet that can leave
// the bar (`nagi applet list --json`, the fixed ones are left out), with the pixel switch.
// On: `nagi applet enable <id> <its manifest's section>`; off: `nagi applet disable <id>`.
// Detail: the section it sits in, or why it can't load. Reloads when bar.json changes.
Column {
  id: root

  property var applets: []

  function load() {
    if (!listProc.running) listProc.running = true
  }

  function toggle(a) {
    const args = a.section ? ["applet", "disable", a.id] : ["applet", "enable", a.id, a.defaultSection]
    SettingsState.hint = "nagi " + args.join(" ")
    // shown at once; the list read after the command says how it went
    root.applets = root.applets.map(x => x.id === a.id ? Object.assign({}, x, { section: a.section ? null : a.defaultSection }) : x)
    SettingsState.run(args, () => root.load())
  }

  Component.onCompleted: root.load()

  Connections {
    target: SettingsState
    function onChangesChanged() { root.load() }
  }

  Process {
    id: listProc
    command: [SettingsState.nagi, "applet", "list", "--json"]
    stdout: StdioCollector { id: listOut }
    onExited: code => {
      let list = null
      try { list = JSON.parse(listOut.text) } catch (e) {}
      if (code === 0 && Array.isArray(list)) root.applets = list.filter(a => !a.fixed)
      else console.warn("settings: `nagi applet list --json` failed (" + code + ")")
    }
  }

  Label {
    text: "Applets"
    font.pixelSize: Theme.settings.sectionTitleSize
    color: Theme.layout.settings === "akane" ? Theme.color.off : Theme.color.fgSubtle
    bottomPadding: Theme.settings.sectionTitleGap
  }

  Repeater {
    model: root.applets
    Item {
      id: line
      required property var modelData
      readonly property bool on: !!modelData.section
      readonly property string detail: modelData.status === "requires" || modelData.status === "error" ? modelData.detail
                                     : modelData.wip ? "Work in progress"
                                     : on ? modelData.section.charAt(0).toUpperCase() + modelData.section.slice(1) : ""
      width: root.width
      height: Math.max(Theme.settings.rowHeight, labels.implicitHeight + Theme.settings.rowGap + Theme.settings.rowSpacing)

      HoverHandler {
        onHoveredChanged: SettingsState.hint = hovered
          ? "nagi applet " + (line.on ? "disable " + line.modelData.id : "enable " + line.modelData.id + " " + line.modelData.defaultSection)
          : ""
      }

      Column {
        id: labels
        anchors.left: parent.left
        anchors.right: sw.left
        anchors.rightMargin: Theme.space.lg
        anchors.verticalCenter: parent.verticalCenter
        spacing: Theme.settings.detailGap
        Label {
          width: parent.width
          elide: Text.ElideRight
          text: line.modelData.name
          font.pixelSize: Theme.settings.rowSize
          color: Theme.color.label
        }
        Label {
          width: parent.width
          visible: text !== ""
          elide: Text.ElideRight
          text: line.detail
          font.pixelSize: Theme.settings.detailSize
          color: line.modelData.status === "requires" || line.modelData.status === "error" ? Theme.color.warning : Theme.layout.settings === "akane" ? Theme.color.off : Theme.color.fgSubtle
        }
      }

      Item {
        id: sw
        anchors.right: parent.right
        anchors.verticalCenter: parent.verticalCenter
        implicitWidth: pix.implicitWidth
        implicitHeight: pix.implicitHeight
        width: implicitWidth
        height: implicitHeight
        activeFocusOnTab: true
        Keys.onSpacePressed: root.toggle(line.modelData)
        Keys.onReturnPressed: root.toggle(line.modelData)
        Keys.onEnterPressed: root.toggle(line.modelData)

        PixelSwitch {
          id: pix
          applet: true
          wide: Theme.settings.switchWidth
          tall: Theme.settings.switchHeight
          checked: line.on
          onToggled: root.toggle(line.modelData)
        }
        FocusRing { shown: sw.activeFocus }
      }
    }
  }
}
