pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Wayland
import Quickshell.Widgets
import qs
import qs.components

// The confirmation dialog (state in Dialogs): the panels' body (PanelBody) at
// dialog.width, centred on the focused monitor, the screen behind it darkened
// (color.scrim at dialog.scrimOpacity). Overlay layer, exclusive keyboard focus.
//   header:   title + superscript kanji (止 再 出)
//   countdown "Shuts down by itself in 7 seconds." + a BlockMeter emptying over
//             dialog.countdown
//   apps:     (Log out with apps open) "Two apps are still open." + one row per app
//   detail:   Dialogs.detail, when set (Empty trash: "3 items will be deleted for good.")
//   buttons:  right-aligned: Cancel, then the action (destructive: red border and text; else the filled main one)
// Keys: focus starts on Cancel (destructive action; else on the action); Tab / Shift+Tab (and ←/→) move it,
// Enter or Space activates the focused button, Esc cancels. A click outside the card cancels.
LazyLoader {
  active: Dialogs.action !== ""

  PanelWindow {
    id: win

    screen: {
      const m = Hyprland.focusedMonitor
      return Quickshell.screens.find(s => m && s.name === m.name) || Quickshell.screens[0] || null
    }

    anchors { top: true; bottom: true; left: true; right: true }
    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.namespace: "nagi-dialog"
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.Exclusive
    color: "transparent"

    readonly property real dpr: devicePixelRatio > 0 ? devicePixelRatio : 1
    function px(v) { return Math.round(v * dpr) / dpr }

    // buttons, left to right
    readonly property var buttons: [
      { label: "Cancel", variant: "normal", act: () => Dialogs.cancel() },
      { label: Dialogs.buttonLabel, variant: Dialogs.destructive ? "destructive" : "primary",
        act: () => Dialogs.accept() }
    ]
    property int focusIndex: Dialogs.destructive ? 0 : 1

    readonly property int seconds: Math.ceil(Dialogs.remaining / 1000)
    readonly property var numberWords: ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"]

    Rectangle {
      anchors.fill: parent
      color: Theme.color.scrim
      opacity: Theme.dialog.scrimOpacity
    }

    MouseArea {
      anchors.fill: parent
      onClicked: Dialogs.cancel()
    }

    Item {
      id: keys
      anchors.fill: parent
      focus: true

      Keys.onPressed: event => {
        const n = win.buttons.length
        if (event.key === Qt.Key_Escape) {
          Dialogs.cancel()
        } else if (event.key === Qt.Key_Backtab || event.key === Qt.Key_Left
                   || (event.key === Qt.Key_Tab && (event.modifiers & Qt.ShiftModifier))) {
          win.focusIndex = (win.focusIndex + n - 1) % n
        } else if (event.key === Qt.Key_Tab || event.key === Qt.Key_Right) {
          win.focusIndex = (win.focusIndex + 1) % n
        } else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter || event.key === Qt.Key_Space) {
          console.info("dialogs: key activates " + win.buttons[win.focusIndex].label)
          win.buttons[win.focusIndex].act()
        } else {
          return
        }
        event.accepted = true
      }
    }

    PanelBody {
      id: card
      x: win.px((win.width - width) / 2)
      y: win.px((win.height - height) / 2)
      bodyWidth: Theme.dialog.width
      title: Dialogs.spec ? Dialogs.spec.title : ""
      kanji: Dialogs.spec ? Dialogs.spec.kanji : ""
      switchVisible: false
      footerVisible: false

      // swallow clicks on the card (outside it cancels)
      MouseArea {
        parent: card
        anchors.fill: parent
        z: -1
      }

      // -------------------------------------------------------- countdown
      CountLine {
        visible: Dialogs.counting
        width: card.contentWidth
        before: (Dialogs.spec ? Dialogs.spec.verb : "") + " by itself in"
        number: win.seconds
        after: win.seconds === 1 ? "second." : "seconds."
      }

      BlockMeter {
        visible: Dialogs.counting
        value: Theme.dialog.countdown > 0 ? Dialogs.remaining / Theme.dialog.countdown : 0
        maxWidth: card.contentWidth
        targetSize: card.dialogLook ? Theme.dialog.meterSize : 0
      }

      // -------------------------------------------------------- detail
      Label {
        visible: Dialogs.detail !== ""
        width: card.contentWidth
        wrapMode: Text.Wrap
        font.pixelSize: Theme.dialog.bodySize
        color: Theme.color.fgMuted
        text: Dialogs.detail
      }

      // -------------------------------------------------------- apps open
      Label {
        visible: !Dialogs.counting && Dialogs.action === "logout"
        width: card.contentWidth
        wrapMode: Text.Wrap
        font.pixelSize: Theme.dialog.bodySize
        color: Theme.color.fgMuted
        text: {
          const n = Dialogs.apps.length
          const word = n < win.numberWords.length ? win.numberWords[n] : String(n)
          return word + (n === 1 ? " app is" : " apps are") + " still open."
        }
      }

      Column {
        visible: !Dialogs.counting && Dialogs.apps.length > 0
        width: card.contentWidth

        Repeater {
          model: Dialogs.apps

          Item {
            id: app
            required property var modelData
            width: parent.width
            height: Theme.dialog.itemHeight

            Item {
              id: appIcon
              anchors.verticalCenter: parent.verticalCenter
              width: Theme.dialog.appIconSize
              height: width

              IconImage {
                anchors.fill: parent
                visible: app.modelData.icon !== ""
                source: app.modelData.icon
                implicitSize: Theme.dialog.appIconSize
              }

              // no icon: an empty square, like an empty block
              Rectangle {
                anchors.fill: parent
                visible: app.modelData.icon === ""
                color: Theme.color.surfaceAlt
                radius: Theme.dialog.appRadius
              }
            }

            Label {
              anchors.left: appIcon.right
              anchors.leftMargin: Theme.space.md
              anchors.right: parent.right
              anchors.verticalCenter: parent.verticalCenter
              elide: Text.ElideRight
              font.pixelSize: Theme.dialog.bodySize
              color: Theme.color.fgStrong
              text: app.modelData.name
            }
          }
        }
      }

      // -------------------------------------------------------- buttons
      Item {
        width: card.contentWidth
        // room for the focus ring around the buttons
        height: Theme.dialog.buttonHeight + Theme.dialog.buttonsTop + 2 * (Theme.button.focusGap + Theme.button.border)

        Row {
          anchors.right: parent.right
          anchors.rightMargin: Theme.button.focusGap + Theme.button.border
          anchors.bottom: parent.bottom
          anchors.bottomMargin: Theme.button.focusGap + Theme.button.border
          spacing: Theme.dialog.buttonGap + 2 * (Theme.button.focusGap + Theme.button.border)

          Repeater {
            model: win.buttons

            Button {
              required property var modelData
              required property int index
              text: modelData.label
              textSize: Theme.dialog.buttonSize
              fixedHeight: Theme.dialog.buttonHeight
              paddingX: Theme.dialog.buttonPaddingX
              variant: modelData.variant
              focused: win.focusIndex === index
              onClicked: modelData.act()
            }
          }
        }
      }
    }
  }
}
