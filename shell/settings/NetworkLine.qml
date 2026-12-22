import QtQuick
import qs
import qs.components
import "js/lists.js" as Lists

// One network of the Network page (NetworkView), a ListItem: name, stamp on the active one,
// the description under it ("Connected · WPA2 · <IP>", "Saved", "Connecting…"; a refusal in
// color.warning). At the right, in fixed places: the Disconnect button (the active one, while
// hovered or focused), × (a saved one, always: forget), the lock (secured) and the signal.
// Weak or out of range: name off, icons border. `open`: the password field under it (dots;
// Enter = Connect (red), Esc = Cancel). The password goes from the field to `submit(text)`
// and the field is emptied: it is never kept here.
// `line` / `forgetLine` / `disconnectLine`: the `nagi` lines shown in the header while hovered.
Column {
  id: root

  property var network: null
  property var lineState: ({})        // Lists.wifiRow
  property string click: ""           // Lists.wifiClick: "connect", "password", ""
  property bool open: false
  property string line: ""
  property string forgetLine: ""
  property string disconnectLine: ""

  signal activated()
  signal forget()
  signal disconnect()
  signal submit(string password)
  signal cancel()

  readonly property color iconColor: root.lineState.dim ? Theme.color.border
                                   : root.network && root.network.active ? Theme.color.fg : Theme.color.fgSubtle

  onOpenChanged: if (root.open) Qt.callLater(() => input.forceActiveFocus())

  ListItem {
    id: item
    width: parent.width
    text: root.network ? root.network.ssid : ""
    detail: root.lineState.detail || ""
    warning: !!root.lineState.warning
    stamp: !!root.lineState.stamp
    dim: !!root.lineState.dim
    clickable: root.click !== ""
    line: root.line
    onActivated: root.activated()

    // the active one: Disconnect (no dialog: nothing is lost)
    SettingsButton {
      anchors.verticalCenter: parent.verticalCenter
      visible: !!root.lineState.disconnect
      opacity: item.engaged ? 1 : 0
      tab: true
      text: "Disconnect"
      onClicked: root.disconnect()
      HoverHandler {
        onHoveredChanged: SettingsState.hint = hovered ? root.disconnectLine : root.line
      }
    }

    Item {
      anchors.verticalCenter: parent.verticalCenter
      width: Theme.size.icon
      height: Theme.size.icon
      IconAction {
        visible: !!root.lineState.forget
        icon: "close"
        destructive: true
        line: root.forgetLine
        back: root.line
        onClicked: root.forget()
      }
    }

    Item {
      anchors.verticalCenter: parent.verticalCenter
      width: Theme.size.icon
      height: Theme.size.icon
      Icon {
        visible: !!root.lineState.locked
        name: "lock"
        color: root.iconColor
      }
    }

    SignalIcon {
      anchors.verticalCenter: parent.verticalCenter
      level: root.network ? Lists.signalIcon(root.network) : ""
      color: root.iconColor
    }
  }

  // ---------------------------------------------------------- the password
  Item {
    visible: root.open
    width: parent.width
    height: Theme.settings.controlHeight + Theme.space.md

    Row {
      width: parent.width
      height: Theme.settings.controlHeight
      spacing: Theme.space.md

      Item {
        width: parent.width - connectButton.width - cancelButton.width - 2 * parent.spacing
        height: parent.height

        Rectangle {
          anchors.fill: parent
          color: "transparent"
          radius: Theme.radius.chip
          border.width: Theme.button.border
          border.color: input.activeFocus ? Theme.color.fgSubtle : Theme.color.border
        }

        Label {
          anchors.verticalCenter: parent.verticalCenter
          x: Theme.settings.controlPaddingX
          visible: input.text === ""
          text: "password"
          font.pixelSize: Theme.size.textSmall
          color: Theme.color.off
        }

        TextInput {
          id: input
          anchors.fill: parent
          anchors.leftMargin: Theme.settings.controlPaddingX
          anchors.rightMargin: Theme.settings.controlPaddingX
          verticalAlignment: TextInput.AlignVCenter
          clip: true
          echoMode: TextInput.Password
          passwordCharacter: "•"
          font.family: Theme.font.text
          font.weight: Theme.font.textWeight
          font.pixelSize: Theme.size.text
          color: Theme.color.fg
          selectionColor: Theme.color.surfaceAlt
          selectedTextColor: Theme.color.fg
          renderType: Theme.font.renderType
          activeFocusOnTab: root.open
          Keys.onReturnPressed: event => { event.accepted = true; root._send() }
          Keys.onEnterPressed: event => { event.accepted = true; root._send() }
          Keys.onEscapePressed: event => { event.accepted = true; root._cancel() }
        }
      }

      SettingsButton {
        id: connectButton
        anchors.verticalCenter: parent.verticalCenter
        tab: true
        text: "Connect"
        variant: "destructive"
        enabled: input.text !== ""
        onClicked: root._send()
      }

      SettingsButton {
        id: cancelButton
        anchors.verticalCenter: parent.verticalCenter
        tab: true
        text: "Cancel"
        onClicked: root._cancel()
      }
    }
  }

  function _send() {
    if (input.text === "") return
    const p = input.text
    input.text = ""
    root.submit(p)
  }

  function _cancel() {
    input.text = ""
    root.cancel()
  }
}
