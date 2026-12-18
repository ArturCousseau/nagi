pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components

// System panel, under 凪 (35b: the panels' one grammar).
//   header:  "Nagi" 凪, no switch
//   who:     user@host (applet.secondarySize, fgSubtle) + superscript version (font.display,
//            applet.kanjiSize), from `nagi system info`, read once when the panel opens
//   items:   two groups, a divider between them (and one above the first), no section
//            labels and no keyboard shortcuts:
//            About Nagi · Settings | Lock · Suspend · Restart… · Shut down… · Log out…
//   no footer (no System page in the Settings: decision kept from 35a)
// Theme.layout.headline stacked (Akane, 44c): the same content arranged as the other applets'
//   headline: the version in the header (right), the user's name big (ValueText) with the host at
//   its right on its baseline. Nothing else moves; the groups' dividers go edge to edge.
// Every item runs a `nagi` command and closes the panel; its output goes to the log.
// "…" = asks first: `nagi power confirm <action>` opens the shell's confirmation dialog.
AppletPanel {
  id: root

  readonly property string nagi: Quickshell.shellDir + "/../bin/nagi"
  property var info: null

  title: "Nagi"
  kanji: "凪"
  switchVisible: false
  footerVisible: false

  // ------------------------------------------------------------ data
  Process {
    running: true
    command: [root.nagi, "system", "info"]
    stdout: StdioCollector {
      onStreamFinished: {
        try {
          root.info = JSON.parse(text)
        } catch (e) {
          console.warn("system: bad `nagi system info` output: " + text.trim())
        }
      }
    }
  }

  // ------------------------------------------------------------ actions
  // one at a time; its output goes to the shell log, then the panel closes
  function run(args) {
    if (action.running) return
    console.info("system: nagi " + args.join(" "))
    action.command = [root.nagi].concat(args)
    action.running = true
  }

  Process {
    id: action
    stdout: StdioCollector { id: actionOut }
    stderr: StdioCollector { id: actionErr }
    onExited: code => {
      const out = (actionOut.text + actionErr.text).trim()
      if (out !== "") console.info("system: " + out.split("\n").join(" / "))
      if (code !== 0) console.warn("system: `nagi " + action.command.slice(1).join(" ") + "` exited with " + code)
      Quickshell.execDetached([root.nagi, "panel", "close", "system"])
    }
  }

  readonly property bool stacked: root.theme.layout.headline === "stacked"

  // ------------------------------------------------------------ who
  // stacked: the version sits in the header, on the right
  headerContent: Label {
    visible: root.stacked && root.info !== null
    text: root.info ? "v" + root.info.version : ""
    font.family: root.theme.font.display
    font.weight: root.theme.font.displayWeight
    font.pixelSize: root.theme.applet.metaSize
    color: root.theme.color.fgSubtle
  }

  Item {
    visible: root.stacked && root.info !== null
    width: parent ? parent.width : 0
    height: visible ? bigName.implicitHeight : 0

    ValueText {
      id: bigName
      text: root.info ? root.info.user : ""
      pixelSize: root.theme.applet.headlineSize
      maxWidth: parent.width - host.implicitWidth - root.theme.applet.iconGap
    }

    Label {
      id: host
      anchors.right: parent.right
      y: bigName.baselineOffset - baselineOffset
      text: root.info ? root.info.host : ""
      font.pixelSize: root.theme.applet.secondarySize
      color: root.theme.color.fgSubtle
    }
  }

  Row {
    visible: !root.stacked && root.info !== null

    Label {
      text: root.info ? root.info.user + "@" + root.info.host : ""
      font.pixelSize: root.theme.applet.secondarySize
      color: root.theme.color.fgSubtle
    }

    // superscript like the title's kanji: its top on the text's top
    Label {
      leftPadding: root.theme.space.xs / 2
      text: root.info ? "v" + root.info.version : ""
      font.family: root.theme.font.display
      font.weight: root.theme.font.displayWeight
      font.pixelSize: root.theme.applet.kanjiSize
      color: root.theme.color.fgSubtle
    }
  }

  // ------------------------------------------------------------ items
  Repeater {
    model: [
      [
        { label: "About Nagi", args: ["about"] },
        { label: "Settings", args: ["settings"] }
      ],
      [
        { label: "Lock", args: ["system", "lock"] },
        { label: "Suspend", args: ["system", "suspend"] },
        { label: "Restart…", args: ["power", "confirm", "reboot"] },
        { label: "Shut down…", args: ["power", "confirm", "poweroff"] },
        { label: "Log out…", args: ["power", "confirm", "logout"] }
      ]
    ]

    PanelSection {
      id: group
      required property var modelData
      // the first group's divider parts it from user@host (none when that isn't there)
      divider: true

      Repeater {
        model: group.modelData

        PanelItem {
          required property var modelData
          text: modelData.label
          markOnHover: true
          onClicked: root.run(modelData.args)
        }
      }
    }
  }
}
