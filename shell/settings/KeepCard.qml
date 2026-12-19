import QtQuick
import qs
import qs.components
import "../js/monitors.js" as M

// "Keep these settings?" (canvas: "depois de aplicar"), made in the settings window's
// overlay while a monitor change waits (`pending` in `nagi monitor status`). Fills the
// overlay over a scrim as the Nagi dialogs' (color.scrim, dialog.scrimOpacity; the window
// takes no clicks meanwhile); the card is the dialogs' (PanelBody, dialog.width): title and
// kanji 保, "Reverts to the previous settings in N s." (fgMuted, N fg), a BlockMeter for
// the time left (pending.secondsLeft of 15), Revert (outline) and Keep (primary) at the
// right. Enter keeps, Esc reverts.
// Closing the window doesn't stop anything: the daemon reverts at the deadline.
FocusScope {
  id: root

  property int secondsLeft: 0
  signal keep()
  signal revert()

  anchors.fill: parent

  Keys.onReturnPressed: root.keep()
  Keys.onEnterPressed: root.keep()
  Keys.onEscapePressed: root.revert()

  // the window behind, darkened as behind the Nagi dialogs; takes the clicks
  Rectangle {
    anchors.fill: parent
    color: Theme.color.scrim
    opacity: Theme.dialog.scrimOpacity
    MouseArea {
      anchors.fill: parent
      hoverEnabled: true
    }
  }

  PanelBody {
    id: card
    anchors.centerIn: parent
    bodyWidth: Theme.dialog.width
    title: "Keep these settings?"
    kanji: "保"
    switchVisible: false
    footerVisible: false

    CountLine {
      width: card.contentWidth
      before: "Reverts to the previous settings in"
      number: root.secondsLeft
      after: "s."
    }

    BlockMeter {
      value: root.secondsLeft / M.PREVIEW_SECONDS
      targetSize: card.dialogLook ? Theme.dialog.meterSize : 0
    }

    Item {
      width: card.contentWidth
      height: Theme.dialog.buttonHeight + Theme.dialog.buttonsTop
      Row {
        anchors.right: parent.right
        anchors.bottom: parent.bottom
        spacing: Theme.layout.dialog === "akane" ? Theme.dialog.buttonGap : Theme.space.md
        Button {
          text: "Revert"
          textSize: Theme.dialog.buttonSize
          fixedHeight: Theme.dialog.buttonHeight
          paddingX: Theme.dialog.buttonPaddingX
          onClicked: root.revert()
        }
        Button {
          text: "Keep"
          textSize: Theme.dialog.buttonSize
          fixedHeight: Theme.dialog.buttonHeight
          paddingX: Theme.dialog.buttonPaddingX
          variant: "primary"
          focused: root.activeFocus
          onClicked: root.keep()
        }
      }
    }
  }
}
