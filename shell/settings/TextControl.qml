import QtQuick
import qs

// A text row's control: a box (EntryBox) with the saved value. Enter or leaving the field writes
// it (refused: the row shows why, the field keeps the text); Esc puts the saved value back.
EntryBox {
  id: root

  property var row: null
  property var value: null
  property var entry: undefined

  readonly property string saved: value === null ? "" : String(value)

  // the saved value comes into the field unless it is being edited
  onSavedChanged: if (!root.editing) root.text = root.saved

  function commit() {
    if (root.text !== root.saved) SettingsState.set(root.row, root.text)
  }

  maxLength: row && typeof row.maxLength === "number" ? row.maxLength : 32767
  onAccepted: root.commit()
  onLeaving: root.commit()
  cancel: event => {
    if (root.text === root.saved) return
    root.text = root.saved
    event.accepted = true
  }
}
