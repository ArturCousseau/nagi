import QtQuick
import qs
import qs.components

// The settings' text box: a thin border (color.border; fgSubtle while editing or hovered) with
// the text in settings.controlSize and a `placeholder` while empty. Enter is `accepted`, losing
// the focus `leaving`; Esc goes to `cancel(event)` when set. Used by TextControl and RowButton.
FocusScope {
  id: root

  property alias text: input.text
  property string placeholder: ""
  property int maxLength: 32767
  property var cancel: null
  readonly property bool editing: input.activeFocus
  signal accepted()
  signal leaving()

  implicitWidth: Theme.settings.controlWidth
  implicitHeight: Theme.settings.controlHeight
  activeFocusOnTab: true

  Rectangle {
    anchors.fill: parent
    color: "transparent"
    radius: Theme.radius.chip
    border.width: Theme.button.border
    border.color: input.activeFocus || area.containsMouse ? Theme.color.fgSubtle : Theme.color.border
  }

  MouseArea {
    id: area
    anchors.fill: parent
    hoverEnabled: true
    cursorShape: Qt.IBeamCursor
    onClicked: input.forceActiveFocus()
  }

  Label {
    anchors.fill: input
    verticalAlignment: Text.AlignVCenter
    visible: input.text === ""
    elide: Text.ElideRight
    text: root.placeholder
    font.pixelSize: Theme.settings.controlSize
    color: Theme.color.off
  }

  TextInput {
    id: input
    anchors.fill: parent
    anchors.leftMargin: Theme.settings.controlPaddingX
    anchors.rightMargin: Theme.settings.controlPaddingX
    verticalAlignment: TextInput.AlignVCenter
    focus: true
    clip: true
    maximumLength: root.maxLength
    font.family: Theme.font.text
    font.weight: Theme.font.textWeight
    font.pixelSize: Theme.settings.controlSize
    color: Theme.color.fg
    selectionColor: Theme.color.border
    selectedTextColor: Theme.color.fg
    renderType: Theme.font.renderType
    onAccepted: root.accepted()
    // a long value shows its beginning while it isn't edited
    onTextChanged: if (!activeFocus) cursorPosition = 0
    onActiveFocusChanged: if (!activeFocus) {
      root.leaving()
      cursorPosition = 0
    }
    Keys.onEscapePressed: event => {
      event.accepted = false
      if (root.cancel) root.cancel(event)
    }
  }
}
