import QtQuick
import qs
import qs.components

// A text row's control: a box like SelectBox (settings.controlWidth × controlHeight, border
// color.border, fgSubtle while editing or hovered) with the text in size.textSmall. Enter or
// leaving the field writes it (refused: the row shows why, the field keeps the text); Esc
// puts the saved value back.
FocusScope {
  id: root

  property var row: null
  property var value: null
  property var entry: undefined

  implicitWidth: Theme.settings.controlWidth
  implicitHeight: Theme.settings.controlHeight
  activeFocusOnTab: true

  // the saved value comes into the field unless it is being edited
  onValueChanged: if (!input.activeFocus) input.text = root.value === null ? "" : String(root.value)

  function commit() {
    const saved = root.value === null ? "" : String(root.value)
    if (input.text !== saved) SettingsState.set(root.row, input.text)
  }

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

  TextInput {
    id: input
    anchors.fill: parent
    anchors.leftMargin: Theme.settings.controlPaddingX
    anchors.rightMargin: Theme.settings.controlPaddingX
    verticalAlignment: TextInput.AlignVCenter
    focus: true
    clip: true
    maximumLength: root.row && typeof root.row.maxLength === "number" ? root.row.maxLength : 32767
    font.family: Theme.font.text
    font.weight: Theme.font.textWeight
    font.pixelSize: Theme.settings.controlSize
    color: Theme.color.fg
    selectionColor: Theme.color.surfaceAlt
    selectedTextColor: Theme.color.fg
    renderType: Theme.font.renderType
    onAccepted: root.commit()
    onActiveFocusChanged: if (!activeFocus) root.commit()
    Keys.onEscapePressed: event => {
      const saved = root.value === null ? "" : String(root.value)
      if (text !== saved) text = saved
      else event.accepted = false
    }
  }
}
