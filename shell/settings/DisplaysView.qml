import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Hyprland
import qs
import qs.components
import qs.dialogs
import "../js/monitors.js" as M

// The Displays page (`view: "displays"`, docs/agents/monitors.md; canvas "Configurações —
// telas"). Reads `nagi monitor list --json`, `status --json` and `profile list --json`;
// again when Hyprland adds or removes a monitor or reloads its config (the daemon switched
// profile, a change was applied or reverted).
// Changes are a draft (M.draftOf, M.changeOutput, M.snapPosition) until Apply: one
// `nagi monitor apply '<json>'` with every monitor. Then the daemon's 15 s preview: the
// KeepCard ("Keep these settings?") shows while `status.pending` is set, read every
// displays.keepPoll ms; Keep → `nagi monitor keep`, Revert → `nagi monitor revert`, the end
// of the time → the daemon puts the old layout back by itself (also with the window closed).
// A preview started elsewhere (`nagi monitor apply` in a terminal) shows the card too.
// Outside the nested session the page only reads: Apply, Keep and the profile actions need
// NAGI_MONITOR_REAL=1 in the shell's environment (they then pass --real). Revert and
// Identify always work.
Column {
  id: root

  readonly property bool nested: Quickshell.env("NAGI_NESTED") === "1"
  readonly property bool allowed: nested || Quickshell.env("NAGI_MONITOR_REAL") === "1"
  readonly property var real: nested ? [] : ["--real"]

  property var live: []                // the layout as it is (M.draftOf)
  property var draft: []               // the layout as the page shows it
  property int selected: 0
  property var status: null            // { active, recommended, override, pending }
  property var profiles: []
  property string error: ""            // the last command's refusal
  property bool loaded: false
  property bool _reset: true           // the next list read replaces the draft
  property bool saving: false          // "Save as…" field open
  property string primaryPort: ""      // the main display's port now ("" none or not connected)

  readonly property var pending: status ? status.pending : null
  readonly property var current: draft[selected] || null
  readonly property bool dirty: M.draftChanged(draft, live)
  readonly property var layoutErrors: dirty ? M.layoutErrors(draft) : []
  readonly property bool canApply: allowed && dirty && !layoutErrors.length && !pending
  readonly property string why: !root.allowed ? "Read only here: monitor changes apply in the nested session (NAGI_MONITOR_REAL=1 allows them here)."
                              : root.layoutErrors.length ? root.layoutErrors[0]
                              : root.error

  spacing: 0

  // ------------------------------------------------------------ reading

  function reload() {
    if (!listProc.running) listProc.running = true
    else listProc.again = true
    root.readStatus()
    if (!profilesProc.running) profilesProc.running = true
    if (!primaryProc.running) primaryProc.running = true
  }

  // the main display (task 41b): not part of the draft, set at once (`nagi display primary`,
  // ~/.config/nagi/settings.json): one at a time, the switch of another turns this one off
  function setPrimary(port: string, on: bool): void {
    primarySet.command = [SettingsState.nagi, "display", "primary", on ? port : "--clear"]
    primarySet.running = true
  }

  Process {
    id: primaryProc
    command: [SettingsState.nagi, "display", "primary", "--json"]
    stdout: StdioCollector { id: primaryOut }
    onExited: code => {
      let p = null
      try { p = JSON.parse(primaryOut.text) } catch (e) {}
      root.primaryPort = code === 0 && p && p.primary && p.primary.port ? p.primary.port : ""
    }
  }

  Process {
    id: primarySet
    stderr: StdioCollector { id: primarySetErr }
    onExited: code => {
      root.error = code === 0 ? "" : primarySetErr.text.trim().replace(/^nagi: /, "")
      if (!primaryProc.running) primaryProc.running = true
    }
  }

  function readStatus() {
    if (!statusProc.running) statusProc.running = true
  }

  Component.onCompleted: root.reload()

  Process {
    id: listProc
    property bool again: false
    command: [SettingsState.nagi, "monitor", "list", "--json"]
    stdout: StdioCollector { id: listOut }
    stderr: StdioCollector { id: listErr }
    onExited: code => {
      let list = null
      try { list = JSON.parse(listOut.text) } catch (e) {}
      if (code === 0 && Array.isArray(list)) root._took(M.draftOf(list))
      else console.warn("settings: `nagi monitor list` failed (" + code + "): " + listErr.text.trim())
      if (listProc.again) {
        listProc.again = false
        listProc.running = true
      }
    }
  }

  // a new read of the monitors: the draft follows unless it holds changes for the same ones
  function _took(now) {
    const ports = d => d.map(o => o.name).join(" ")
    const same = ports(now) === ports(root.live)
    const keepDraft = root.loaded && same && !root._reset && M.draftChanged(root.draft, root.live)
    root.live = now
    if (!keepDraft) {
      root.draft = now
      root._reset = false
    }
    if (!same) root.selected = 0
    root.selected = Math.max(0, Math.min(root.selected, now.length - 1))
    root.loaded = true
  }

  Process {
    id: statusProc
    command: [SettingsState.nagi, "monitor", "status", "--json"]
    stdout: StdioCollector { id: statusOut }
    onExited: code => {
      let s = null
      try { s = JSON.parse(statusOut.text) } catch (e) {}
      const was = root.pending
      root.status = code === 0 ? s : null
      // a preview ended (kept, reverted, timed out): the draft is the layout again
      if (was && !root.pending) {
        root._reset = true
        root.reload()
      }
    }
  }

  Process {
    id: profilesProc
    command: [SettingsState.nagi, "monitor", "profile", "list", "--json"]
    stdout: StdioCollector { id: profilesOut }
    onExited: code => {
      let p = null
      try { p = JSON.parse(profilesOut.text) } catch (e) {}
      root.profiles = code === 0 && Array.isArray(p) ? p : []
    }
  }

  Timer {
    interval: Theme.displays.keepPoll
    repeat: true
    running: root.pending !== null && SettingsState.open
    onTriggered: root.readStatus()
  }

  // Hyprland: a monitor came or went, the config was reloaded (hyprmoncfgd writes and
  // reloads on every apply, revert and profile switch)
  Connections {
    target: Hyprland
    function onRawEvent(event) {
      if (["monitoradded", "monitoraddedv2", "monitorremoved", "monitorremovedv2", "configreloaded"].indexOf(event.name) >= 0)
        hyprDebounce.restart()
    }
  }

  // hyprmoncfg's profiles folder (NAGI_MONITOR_PROFILES: the nested test daemon's): a
  // profile saved or deleted elsewhere shows
  FileView {
    path: Quickshell.env("NAGI_MONITOR_PROFILES")
          || (Quickshell.env("XDG_CONFIG_HOME") || Quickshell.env("HOME") + "/.config") + "/hyprmoncfg/profiles"
    watchChanges: true
    printErrors: false
    onFileChanged: hyprDebounce.restart()
  }

  Timer {
    id: hyprDebounce
    interval: Theme.displays.reloadDelay
    onTriggered: root.reload()
  }

  // ------------------------------------------------------------ changing

  function change(c) {
    root.error = ""
    root.draft = M.changeOutput(root.draft, root.selected, c)
  }

  function moveOutput(i, x, y) {
    root.error = ""
    root.draft = root.draft.map((o, j) => j === i ? Object.assign({}, o, { x: x, y: y }) : o)
  }

  function undo() {
    root.error = ""
    root.draft = root.live
  }

  function _run(args, after) {
    SettingsState.hint = "nagi " + args.map(a => /[\s{"]/.test(a) ? "'" + a + "'" : a).join(" ")
    SettingsState.run(args, (code, out) => {
      if (code !== 0) root.error = out.replace(/^nagi: /, "")
      if (after) after(code)
      root.reload()
    })
  }

  function apply() {
    if (!root.canApply) return
    root._run(["monitor", "apply", M.applyJson(root.draft, root.live)].concat(root.real), code => {
      if (code === 0) root._reset = true
    })
  }

  function keep() {
    root._run(["monitor", "keep"].concat(root.real), () => { root._reset = true })
  }

  function revert() {
    root._run(["monitor", "revert"], () => { root._reset = true })
  }

  function identify() {
    root._run(["monitor", "identify"])
  }

  function applyProfile(p) {
    if (!root.allowed || root.pending || !p.usable) return
    root._run(["monitor", "profile", "apply", p.name].concat(root.real), code => {
      if (code === 0) root._reset = true
    })
  }

  function saveProfile(name) {
    const err = M.nameError(name)
    if (err) {
      root.error = err
      return
    }
    root.saving = false
    root._run(["monitor", "profile", "save", name].concat(root.real))
  }

  function deleteProfile(p) {
    const err = Dialogs.ask({
      title: "Delete the profile \"" + p.name + "\"?",
      button: "Delete",
      detail: "hyprmoncfg forgets this arrangement. The monitors stay as they are."
    }, () => root._run(["monitor", "profile", "delete", p.name].concat(root.real)))
    if (err) console.warn("settings: " + err)
  }

  // ------------------------------------------------------------ keep these settings?

  property Item keepCard: null

  onPendingChanged: Qt.callLater(root._card)
  Component.onDestruction: if (root.keepCard) root.keepCard.destroy()

  function _card() {
    if (root.pending && !root.keepCard) {
      const overlay = QsWindow.window ? QsWindow.window.overlay : null
      if (!overlay) return
      root.keepCard = keepComponent.createObject(overlay, {})
      root.keepCard.secondsLeft = Qt.binding(() => root.pending ? root.pending.secondsLeft : 0)
      root.keepCard.forceActiveFocus()
    } else if (!root.pending && root.keepCard) {
      root.keepCard.destroy()
      root.keepCard = null
    }
  }

  Component {
    id: keepComponent
    KeepCard {
      onKeep: root.keep()
      onRevert: root.revert()
    }
  }

  // ------------------------------------------------------------ the arrangement

  DisplaysArrangement {
    width: parent.width
    draft: root.draft
    selected: root.selected
    onPicked: i => root.selected = i
    onMoved: (i, x, y) => root.moveOutput(i, x, y)
  }

  // ------------------------------------------------------------ profiles

  Item { width: 1; height: Theme.displays.gap }

  Flow {
    width: parent.width
    spacing: Theme.settings.segmentGap

    Label {
      height: Theme.settings.controlHeight
      verticalAlignment: Text.AlignVCenter
      text: "profile"
      font.pixelSize: Theme.size.textSmall
      color: Theme.color.off
    }

    Repeater {
      model: root.profiles
      Item {
        id: prof
        required property var modelData
        readonly property bool active: !!root.status && root.status.active === modelData.name
        implicitWidth: name.implicitWidth + (active ? Theme.settings.segmentMarkGap + Theme.settings.markSize : 0)
                       + (profHover.hovered && root.allowed ? Theme.space.sm + Theme.size.icon : 0)
        implicitHeight: Theme.settings.controlHeight

        // the whole item, × included (a MouseArea's hover would drop over the ×)
        HoverHandler { id: profHover }

        Label {
          id: name
          anchors.verticalCenter: parent.verticalCenter
          text: prof.modelData.name
          color: !prof.modelData.usable ? Theme.color.off
               : prof.active || profHover.hovered ? Theme.color.fg : Theme.color.fgMuted
        }
        Rectangle {
          id: mark
          visible: prof.active
          anchors.left: name.right
          anchors.leftMargin: Theme.settings.segmentMarkGap
          anchors.verticalCenter: parent.verticalCenter
          width: Theme.settings.markSize
          height: Theme.settings.markSize
          color: Theme.color.active
        }
        MouseArea {
          id: profArea
          anchors.fill: parent
          hoverEnabled: true
          cursorShape: prof.modelData.usable && root.allowed ? Qt.PointingHandCursor : Qt.ArrowCursor
          onContainsMouseChanged: {
            const h = "nagi monitor profile apply " + prof.modelData.name
            if (containsMouse) SettingsState.hint = h
            else if (SettingsState.hint === h) SettingsState.hint = ""
          }
          onClicked: root.applyProfile(prof.modelData)
        }
        // delete, while hovered
        Icon {
          visible: profHover.hovered && root.allowed
          anchors.right: parent.right
          anchors.verticalCenter: parent.verticalCenter
          name: "close"
          color: delArea.containsMouse ? Theme.color.fg : Theme.color.off
          MouseArea {
            id: delArea
            anchors.fill: parent
            anchors.margins: -Theme.space.xs
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onClicked: root.deleteProfile(prof.modelData)
          }
        }
      }
    }

    Label {
      visible: !root.saving && root.allowed
      height: Theme.settings.controlHeight
      verticalAlignment: Text.AlignVCenter
      text: "Save as…"
      font.pixelSize: Theme.size.textSmall
      color: saveArea.containsMouse ? Theme.color.fg : Theme.color.off
      MouseArea {
        id: saveArea
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onClicked: {
          root.saving = true
          Qt.callLater(() => nameInput.forceActiveFocus())
        }
      }
    }

    // the new profile's name: Enter saves, Esc closes
    Item {
      visible: root.saving
      width: Theme.settings.controlWidth
      height: Theme.settings.controlHeight
      Rectangle {
        anchors.fill: parent
        color: "transparent"
        radius: Theme.radius.chip
        border.width: Theme.button.border
        border.color: nameInput.activeFocus ? Theme.color.fgSubtle : Theme.color.border
      }
      TextInput {
        id: nameInput
        anchors.fill: parent
        anchors.leftMargin: Theme.settings.controlPaddingX
        anchors.rightMargin: Theme.settings.controlPaddingX
        verticalAlignment: TextInput.AlignVCenter
        clip: true
        maximumLength: 64
        font.family: Theme.font.text
        font.weight: Theme.font.textWeight
        font.pixelSize: Theme.size.textSmall
        color: Theme.color.fg
        selectionColor: Theme.color.surfaceAlt
        selectedTextColor: Theme.color.fg
        renderType: Theme.font.renderType
        onTextChanged: SettingsState.hint = "nagi monitor profile save " + (text || "<name>")
        onAccepted: root.saveProfile(text.trim())
        Keys.onEscapePressed: {
          root.saving = false
          text = ""
        }
        Label {
          visible: nameInput.text === ""
          anchors.verticalCenter: parent.verticalCenter
          text: "profile name"
          font.pixelSize: Theme.size.textSmall
          color: Theme.color.offMuted
        }
      }
    }
  }

  Item { width: 1; height: Theme.displays.gap }
  Divider { horizontal: true; width: parent.width }
  Item { width: 1; height: Theme.displays.gap }

  // ------------------------------------------------------------ the selected monitor

  Label {
    visible: !!root.current
    height: Theme.settings.controlHeight
    verticalAlignment: Text.AlignVCenter
    text: root.current ? root.current.number + "  " + M.displayLabel(root.current) : ""
    color: Theme.color.fg
  }

  DisplayRow {
    visible: !!root.current
    width: parent.width
    label: "Resolution"
    hint: root.current ? "nagi monitor apply " + root.current.name + " --mode " + root.current.width + "x" + root.current.height : ""
    SelectBox {
      row: ({ id: "resolution", options: root.current ? M.resolutionOptions(root.current.modes) : [] })
      value: root.current ? root.current.width + "x" + root.current.height : null
      pick: v => {
        const m = M.parseMode(v)
        const rates = M.rateOptions(root.current.modes, m.width, m.height)
        if (rates.length) root.change({ mode: rates[0].value })
      }
    }
  }

  DisplayRow {
    visible: !!root.current
    width: parent.width
    label: "Refresh rate"
    hint: root.current ? "nagi monitor apply " + root.current.name + " --mode " + root.current.mode.replace(/Hz$/, "") : ""
    SelectBox {
      readonly property var options: root.current ? M.rateOptions(root.current.modes, root.current.width, root.current.height) : []
      row: ({ id: "rate", options: options })
      value: {
        const o = root.current
        if (!o) return null
        const hit = options.find(x => Math.abs(M.parseMode(x.value).refresh - o.refresh) <= 0.5)
        return hit ? hit.value : o.mode
      }
      pick: v => root.change({ mode: v })
    }
  }

  DisplayRow {
    visible: !!root.current
    width: parent.width
    label: "Scale"
    hint: root.current ? "nagi monitor apply " + root.current.name + " --scale " + root.current.scale : ""
    SelectSegments {
      row: ({ id: "scale", options: root.current ? M.scaleOptions(root.current.width, root.current.height, root.current.scale) : [] })
      value: root.current ? root.current.scale : null
      pick: v => root.change({ scale: Number(v) })
    }
  }

  DisplayRow {
    visible: !!root.current
    width: parent.width
    label: "Rotation"
    hint: root.current ? "nagi monitor apply " + root.current.name + " --transform " + root.current.transform : ""
    SelectSegments {
      row: ({ id: "rotation", options: [{ value: 0, label: "0°" }, { value: 1, label: "90°" }, { value: 2, label: "180°" }, { value: 3, label: "270°" }] })
      value: root.current ? root.current.transform : null
      pick: v => root.change({ transform: Number(v) })
    }
  }

  DisplayRow {
    visible: !!root.current
    width: parent.width
    label: "On"
    hint: root.current ? "nagi monitor apply " + root.current.name + (root.current.enabled ? " --on" : " --off") : ""
    Item {
      id: onSwitch
      implicitWidth: pix.implicitWidth
      implicitHeight: pix.implicitHeight
      width: implicitWidth
      height: implicitHeight
      activeFocusOnTab: true
      Keys.onSpacePressed: root.change({ enabled: !root.current.enabled })
      Keys.onReturnPressed: root.change({ enabled: !root.current.enabled })
      PixelSwitch {
        id: pix
        checked: !!root.current && root.current.enabled !== false
        onToggled: root.change({ enabled: !root.current.enabled })
      }
      FocusRing { shown: onSwitch.activeFocus }
    }
  }

  DisplayRow {
    visible: !!root.current
    width: parent.width
    label: "Main display"
    readonly property bool isMain: !!root.current && root.current.name === root.primaryPort
    hint: root.current ? "nagi display primary " + (isMain ? "--clear" : root.current.name) : ""
    Item {
      id: mainSwitch
      implicitWidth: mainPix.implicitWidth
      implicitHeight: mainPix.implicitHeight
      width: implicitWidth
      height: implicitHeight
      activeFocusOnTab: true
      Keys.onSpacePressed: root.setPrimary(root.current.name, !mainPix.checked)
      Keys.onReturnPressed: root.setPrimary(root.current.name, !mainPix.checked)
      PixelSwitch {
        id: mainPix
        checked: !!root.current && root.current.name === root.primaryPort
        onToggled: root.setPrimary(root.current.name, !checked)
      }
      FocusRing { shown: mainSwitch.activeFocus }
    }
  }

  // ------------------------------------------------------------ why not / footer

  Item { width: 1; height: Theme.settings.footerGap }

  Label {
    visible: root.why !== ""
    width: parent.width
    wrapMode: Text.WordWrap
    bottomPadding: Theme.space.md
    text: root.why
    font.pixelSize: Theme.size.textSmall
    color: root.allowed ? Theme.color.warning : Theme.color.off
  }

  Item {
    width: parent.width
    height: Theme.button.height

    Button {
      anchors.left: parent.left
      text: "Identify"
      onClicked: root.identify()
      HoverHandler {
        onHoveredChanged: {
          if (hovered) SettingsState.hint = "nagi monitor identify"
          else if (SettingsState.hint === "nagi monitor identify") SettingsState.hint = ""
        }
      }
    }

    Row {
      anchors.right: parent.right
      spacing: Theme.space.md
      Button {
        text: "Undo"
        enabled: root.dirty
        onClicked: root.undo()
      }
      Button {
        text: "Apply"
        variant: "primary"
        enabled: root.canApply
        onClicked: root.apply()
        HoverHandler {
          onHoveredChanged: {
            const h = "nagi monitor apply '{…}'" + (root.nested ? "" : " --real")
            if (hovered) SettingsState.hint = h
            else if (SettingsState.hint === h) SettingsState.hint = ""
          }
        }
      }
    }
  }
}
