import QtQuick
import qs
import qs.components

// A shortcut's key: its caps, "Record hotkey" or "Recording…", and ↺ when it isn't the
// default any more. A click or Enter records (the next key with HYPR / Ctrl / Alt / Super
// held; F1–F24, Print and XF86 alone), Backspace removes, Esc cancels. Read only: the caps.
// General's rows load it (`row.bind`) with its own Tab stop; the Shortcuts table gives
// `bindId`, keeps the keyboard itself (`tab: false`) and draws its cursor (`ring`).
Item {
  id: root

  property var row: null
  property var value: null
  property var entry: undefined
  property string bindId: row && row.bind ? row.bind : ""
  property bool tab: true
  property bool ring: false
  property bool revertRing: false
  signal picked()                      // clicked: the table moves its cursor here

  readonly property var bound: Shortcuts.byId[bindId] || null
  readonly property bool editable: !!bound && bound.editable
  readonly property bool recording: bindId !== "" && Shortcuts.recordingId === bindId

  implicitWidth: line.implicitWidth
  implicitHeight: Theme.settings.controlHeight
  activeFocusOnTab: tab && editable

  Component.onCompleted: if (tab) Shortcuts.load()

  Keys.onShortcutOverride: event => { if (root.recording) event.accepted = true }
  Keys.onPressed: event => {
    if (!root.tab) return
    if (root.recording) Shortcuts.key(event)
    else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter || event.key === Qt.Key_Space) {
      event.accepted = true
      Shortcuts.record(root.bindId)
    } else if (event.key === Qt.Key_Backspace || event.key === Qt.Key_Delete) {
      event.accepted = true
      Shortcuts.remove(root.bindId)
    }
  }
  onActiveFocusChanged: if (tab && !activeFocus && recording) Shortcuts.stop()

  Row {
    id: line
    anchors.verticalCenter: parent.verticalCenter
    spacing: Theme.settings.keysGap

    Item {
      id: revert
      visible: root.editable && !!root.bound && root.bound.changed && !root.recording
      width: Theme.size.icon
      height: Theme.size.icon
      anchors.verticalCenter: parent.verticalCenter
      activeFocusOnTab: root.tab && visible
      Keys.onSpacePressed: Shortcuts.reset(root.bindId)
      Keys.onReturnPressed: Shortcuts.reset(root.bindId)
      Keys.onEnterPressed: Shortcuts.reset(root.bindId)
      IconButton {
        icon: "history"
        onClicked: {
          root.picked()
          Shortcuts.reset(root.bindId)
        }
      }
      FocusRing { shown: revert.activeFocus || root.revertRing }
    }

    Item {
      anchors.verticalCenter: parent.verticalCenter
      implicitWidth: caps.visible ? caps.implicitWidth : words.implicitWidth
      implicitHeight: Theme.settings.controlHeight

      KeyCaps {
        id: caps
        anchors.verticalCenter: parent.verticalCenter
        visible: !root.recording && !!root.bound && root.bound.caps.length > 0
        keys: root.bound ? root.bound.caps : []
        opacity: root.bound && !root.bound.enabled ? Theme.settings.offOpacity : 1
      }

      Label {
        id: words
        anchors.verticalCenter: parent.verticalCenter
        visible: !caps.visible && !!root.bound
        text: root.recording ? "Recording…" : root.editable ? "Record hotkey" : "Not bound"
        font.pixelSize: Theme.settings.controlSize
        color: root.recording ? Theme.color.fgStrong : area.containsMouse && root.editable ? Theme.color.fgMuted : Theme.color.off
      }

      MouseArea {
        id: area
        anchors.fill: parent
        enabled: root.editable
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onClicked: {
          if (root.tab) root.forceActiveFocus()
          root.picked()
          if (root.recording) Shortcuts.stop()
          else Shortcuts.record(root.bindId)
        }
      }

      FocusRing { shown: root.activeFocus && root.tab || root.ring }
    }
  }
}
