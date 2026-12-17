pragma ComponentBehavior: Bound
import QtQuick
import qs
import qs.components
import qs.greeter

// "Restart" 再 / "Shut down" 止, as the shell's power dialogs look (PanelBody, Button),
// without their countdown. Focus starts on Cancel; Tab and ←/→ move it, Enter or Space
// acts, Esc or a click outside cancels.
FocusScope {
  id: root

  property string action: ""
  property int at: 0
  readonly property bool restart: action === "reboot"

  Component.onCompleted: {
    action = Greeter.confirm
    console.info("greeter: asks before " + action)
    forceActiveFocus()
  }

  function leave() { Greeter.confirm = "" }

  readonly property var buttons: [
    { label: "Cancel", variant: "normal", act: () => root.leave() },
    { label: restart ? "Restart" : "Shut down", variant: "destructive", act: () => Greeter.power(root.action) }
  ]

  Keys.onPressed: event => {
    if (event.key === Qt.Key_Escape) root.leave()
    else if (event.key === Qt.Key_Tab || event.key === Qt.Key_Backtab || event.key === Qt.Key_Left || event.key === Qt.Key_Right)
      root.at = 1 - root.at
    else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter || event.key === Qt.Key_Space) root.buttons[root.at].act()
    else return
    event.accepted = true
  }

  Rectangle {
    anchors.fill: parent
    color: Theme.color.scrim
    opacity: Theme.dialog.scrimOpacity
  }

  MouseArea {
    anchors.fill: parent
    hoverEnabled: true
    onClicked: root.leave()
  }

  PanelBody {
    id: card
    x: Math.round((root.width - width) / 2)
    y: Math.round((root.height - height) / 2)
    bodyWidth: Theme.dialog.width
    title: root.restart ? "Restart" : "Shut down"
    kanji: root.restart ? "再" : "止"
    switchVisible: false
    footerVisible: false

    MouseArea {
      parent: card
      anchors.fill: parent
      z: -1
    }

    Item {
      width: card.contentWidth
      height: Theme.button.height + 2 * (Theme.button.focusGap + Theme.button.border)

      Row {
        anchors.right: parent.right
        anchors.rightMargin: Theme.button.focusGap + Theme.button.border
        anchors.verticalCenter: parent.verticalCenter
        spacing: Theme.button.gap + 2 * (Theme.button.focusGap + Theme.button.border)

        Repeater {
          model: root.buttons

          Button {
            required property var modelData
            required property int index
            text: modelData.label
            variant: modelData.variant
            focused: root.at === index
            onClicked: modelData.act()
          }
        }
      }
    }
  }
}
