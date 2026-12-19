pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import Quickshell.Wayland
import qs
import qs.components

// The password window of a polkit request (state in Polkit): the system dialogs' body
// (PanelBody at dialog.width, no border), on the cursor's screen, the screen behind it
// darkened (color.scrim at dialog.scrimOpacity; other screens as they are, as the dialogs
// do). Overlay layer.
//   header "Authentication required" + 鍵; the request's message (polkit.messageLines
//   lines, then it scrolls)
//   the identities, only when there is more than one: user icon + name, the chosen one fg
//   with the stamp after it, the others fgSubtle
//   the lock's field (components/SecretField) and the line under it (components/FieldLine):
//   empty, typing, verifying (the dots kept in off, "verifying…"), wrong (active, "Wrong
//   password", the field cleared), Caps Lock (warning)
//   "Details ›" (collapsed); open: the action's id, small
//   Cancel, Authenticate (primary)
// Held (when it opens, and after a click on the card): exclusive keyboard, the whole screen
// takes the pointer, so the keys can't follow the pointer (follow_mouse) to a window under
// it. A click outside the card doesn't cancel: it sets the window aside (keyboard on
// demand, only the card takes the pointer, the screen stays darkened), so the next click
// reaches the window under it (a password manager). A click on the card holds it again,
// the field with the keys.
// Keys: Enter sends; Tab / Shift+Tab: field → identities → details → Cancel → Authenticate;
// Enter or Space presses; Esc cancels.
LazyLoader {
  active: Polkit.state.open && Polkit.screenName !== ""

  PanelWindow {
    id: win

    screen: Quickshell.screens.find(s => s.name === Polkit.screenName) || Quickshell.screens[0] || null

    anchors { top: true; bottom: true; left: true; right: true }
    exclusionMode: ExclusionMode.Ignore
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.namespace: "nagi-polkit"
    // set aside: the keys can go to another window while this one waits
    WlrLayershell.keyboardFocus: held ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.OnDemand
    color: "transparent"
    // set aside: only the card takes the pointer, a click outside reaches the window under it
    mask: Region { item: win.held ? root : card }

    // false after a click outside the card, until a click on it
    property bool held: true

    readonly property real dpr: devicePixelRatio > 0 ? devicePixelRatio : 1
    function px(v) { return Math.round(v * dpr) / dpr }

    readonly property var auth: Polkit.state
    readonly property bool several: auth.identities.length > 1
    readonly property bool verifying: auth.phase === "verifying"
    readonly property bool stopped: auth.phase === "stopped"
    readonly property bool refused: auth.phase === "wrong" && field.length === 0
    readonly property bool capsOn: caps.on || Polkit.demoCaps
    // how many dots to keep while the answer is away
    property int sent: 0

    // 0 = the field; then the identities, details, Cancel, Authenticate
    property int focusIndex: 0
    readonly property int people: several ? auth.identities.length : 0
    readonly property int stops: people + 4

    function move(step) {
      win.focusIndex = (win.focusIndex + step + win.stops) % win.stops
      if (win.focusIndex === 0) field.takeFocus()
      else keys.forceActiveFocus()
    }

    function toField() {
      win.focusIndex = 0
      field.takeFocus()
    }

    function hold() {
      if (!win.held) console.info("polkit: held")
      win.held = true
      win.toField()
    }

    // the Authenticate button: the same signal as Enter in the field
    function send() {
      if (Polkit.canSubmit && field.length > 0) field.submitNow()
    }

    function press() {
      const i = win.focusIndex - 1
      if (i < win.people) {
        Polkit.choose(i)
        win.toField()
      }
      else if (i === win.people) Polkit.toggleDetails()
      else if (i === win.people + 1) Polkit.dismiss()
      else win.send()
    }

    Rectangle {
      anchors.fill: parent
      color: Theme.color.scrim
      opacity: Theme.dialog.scrimOpacity
    }

    // held: a click outside sets the window aside (it never cancels)
    MouseArea {
      anchors.fill: parent
      enabled: win.held
      onPressed: {
        win.held = false
        console.info("polkit: set aside")
      }
    }

    CapsLeds { id: caps; active: true }

    Connections {
      target: Polkit
      function onClearField() {
        field.clear()
        win.toField()
      }
    }

    // keys the field leaves, and all of them while a button has the focus
    FocusScope {
      id: root
      anchors.fill: parent
      focus: true

      // the keyboard is back in this window: to the field
      Window.onActiveChanged: if (Window.active) win.toField()

      Keys.onPressed: event => {
        if (event.key === Qt.Key_Escape) Polkit.dismiss()
        else if (event.key === Qt.Key_Backtab || (event.key === Qt.Key_Tab && (event.modifiers & Qt.ShiftModifier))) win.move(-1)
        else if (event.key === Qt.Key_Tab) win.move(1)
        else if (win.focusIndex > 0 && (event.key === Qt.Key_Return || event.key === Qt.Key_Enter || event.key === Qt.Key_Space)) win.press()
        else return
        event.accepted = true
      }

      Item { id: keys }

      PanelBody {
        id: card
        x: win.px((win.width - width) / 2)
        y: win.px((win.height - height) / 2)
        bodyWidth: Theme.dialog.width
        title: "Authentication required"
        kanji: "鍵"
        switchVisible: false
        footerVisible: false

        // swallow clicks on the card's empty parts (else the area outside takes them)
        MouseArea {
          parent: card
          anchors.fill: parent
          z: -1
        }

        // a click anywhere on the card holds the window again, the keys to the field;
        // the click goes on to what is under it (a button)
        MouseArea {
          parent: card
          anchors.fill: parent
          z: 1
          propagateComposedEvents: true
          onPressed: mouse => {
            win.hold()
            mouse.accepted = false
          }
        }

        // ------------------------------------------------------ the message
        Flickable {
          id: scroller
          readonly property real lineHeight: message.lineCount > 0 ? message.implicitHeight / message.lineCount : 0
          width: card.contentWidth
          height: Math.min(message.implicitHeight, Theme.polkit.messageLines * lineHeight)
          contentWidth: width
          contentHeight: message.implicitHeight
          clip: contentHeight > height
          interactive: contentHeight > height
          boundsBehavior: Flickable.StopAtBounds

          Label {
            id: message
            width: scroller.width
            wrapMode: Text.Wrap
            textFormat: Text.PlainText
            font.pixelSize: Theme.dialog.bodySize
            color: Theme.color.fgMuted
            text: win.auth.message
          }
        }

        // ------------------------------------------------------ who
        Flow {
          visible: win.several
          width: card.contentWidth
          spacing: Theme.polkit.identityGap

          Repeater {
            model: win.several ? win.auth.identities : []

            Item {
              id: person
              required property var modelData
              required property int index
              readonly property bool chosen: win.auth.selected === index
              readonly property color tint: chosen || pick.containsMouse ? Theme.color.fg : Theme.color.fgSubtle

              width: entry.implicitWidth
              height: Theme.button.height

              FocusRing { visible: win.focusIndex === person.index + 1 }

              Row {
                id: entry
                anchors.verticalCenter: parent.verticalCenter
                spacing: Theme.space.xs

                Icon {
                  anchors.verticalCenter: parent.verticalCenter
                  name: "user"
                  color: person.tint
                }

                Label {
                  anchors.verticalCenter: parent.verticalCenter
                  color: person.tint
                  text: person.modelData.label
                }

                Item { visible: person.chosen; width: Theme.polkit.stampGap - Theme.space.xs; height: 1 }

                Rectangle {
                  visible: person.chosen
                  anchors.verticalCenter: parent.verticalCenter
                  width: Theme.polkit.stampSize
                  height: width
                  color: Theme.color.active
                }
              }

              MouseArea {
                id: pick
                anchors.fill: parent
                hoverEnabled: true
                enabled: !win.verifying && !win.stopped
                cursorShape: Qt.PointingHandCursor
                onClicked: {
                  Polkit.choose(person.index)
                  win.toField()
                }
              }
            }
          }
        }

        // ------------------------------------------------------ the answer
        SecretField {
          id: field
          width: card.contentWidth
          height: Theme.lock.fieldHeight
          focus: true
          readOnly: win.verifying || win.stopped
          echo: win.auth.echo
          dots: win.verifying ? win.sent : length
          dotColor: win.verifying ? Theme.color.off : Theme.color.fg
          cursorShown: !readOnly && !win.refused && activeFocus
          placeholderShown: dots === 0 && !win.verifying
          accent: win.verifying || win.stopped ? Theme.color.border
                : win.refused ? Theme.color.active
                : win.capsOn ? Theme.color.warning
                : activeFocus ? Theme.color.fg : Theme.color.border
          onSubmitted: text => {
            if (Polkit.canSubmit) win.sent = text.length
            Polkit.submit(text)
          }
          onEscaped: Polkit.dismiss()
          onActiveFocusChanged: if (activeFocus) win.focusIndex = 0
          Component.onCompleted: takeFocus()
        }

        // "Wrong password" (or PAM's own error), Caps Lock, PAM's / polkit's words as they came
        FieldLine {
          readonly property bool failed: win.refused || win.stopped
          readonly property string said: failed ? (win.auth.error || win.auth.note) : ""
          width: card.contentWidth
          verifying: win.verifying
          text: win.verifying ? ""
              : said !== "" ? said
              : win.capsOn ? "Caps Lock on"
              : win.auth.note
          color: said !== "" ? (win.auth.error !== "" || win.auth.noteError ? Theme.color.active : Theme.color.off)
               : win.capsOn ? Theme.color.warning
               : win.auth.noteError ? Theme.color.active : Theme.color.off
        }

        // ------------------------------------------------------ details (open)
        Label {
          visible: win.auth.details
          width: card.contentWidth
          wrapMode: Text.WrapAnywhere
          textFormat: Text.PlainText
          font.pixelSize: Theme.size.textSmall
          color: Theme.color.off
          text: win.auth.actionId
        }

        // ------------------------------------------------------ buttons
        Item {
          width: card.contentWidth
          // room for the focus ring around the buttons
          height: Theme.dialog.buttonHeight + Theme.dialog.buttonsTop + 2 * (Theme.button.focusGap + Theme.button.border)

          // "Details ›", › turned down while open
          Item {
            anchors.left: parent.left
            anchors.bottom: parent.bottom
            anchors.bottomMargin: Theme.button.focusGap + Theme.button.border + (Theme.dialog.buttonHeight - Theme.button.height) / 2
            width: toggle.implicitWidth
            height: Theme.button.height

            FocusRing { visible: win.focusIndex === win.people + 1 }

            Row {
              id: toggle
              anchors.verticalCenter: parent.verticalCenter
              spacing: Theme.space.xs

              Label {
                anchors.verticalCenter: parent.verticalCenter
                font.pixelSize: Theme.size.textSmall
                color: more.containsMouse ? Theme.color.fg : Theme.color.off
                text: "Details"
              }

              Label {
                anchors.verticalCenter: parent.verticalCenter
                font.pixelSize: Theme.size.textSmall
                color: more.containsMouse ? Theme.color.fg : Theme.color.off
                rotation: win.auth.details ? 90 : 0
                text: "›"
              }
            }

            MouseArea {
              id: more
              anchors.fill: parent
              hoverEnabled: true
              cursorShape: Qt.PointingHandCursor
              onClicked: {
                Polkit.toggleDetails()
                win.toField()
              }
            }
          }

          Row {
            anchors.right: parent.right
            anchors.rightMargin: Theme.button.focusGap + Theme.button.border
            anchors.bottom: parent.bottom
            anchors.bottomMargin: Theme.button.focusGap + Theme.button.border
            spacing: Theme.dialog.buttonGap + 2 * (Theme.button.focusGap + Theme.button.border)

            Button {
              text: "Cancel"
              textSize: Theme.dialog.buttonSize
              fixedHeight: Theme.dialog.buttonHeight
              paddingX: Theme.dialog.buttonPaddingX
              focused: win.focusIndex === win.people + 2
              onClicked: Polkit.dismiss()
            }

            Button {
              text: "Authenticate"
              textSize: Theme.dialog.buttonSize
              fixedHeight: Theme.dialog.buttonHeight
              paddingX: Theme.dialog.buttonPaddingX
              variant: "primary"
              enabled: Polkit.canSubmit && field.length > 0
              focused: win.focusIndex === win.people + 3
              onClicked: win.send()
            }
          }
        }
      }
    }
  }
}
