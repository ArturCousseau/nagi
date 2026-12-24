import QtQuick
import qs
import qs.components

// The outline Button at the settings window's size (settings.button*), its border
// color.border at rest. With `tab` it takes the focus with Tab, and Space / Enter press it.
// `line`: its `nagi` line in the header while hovered or focused.
Button {
  id: root

  property bool tab: false
  property string line: ""

  fixedHeight: Theme.settings.buttonHeight
  paddingX: Theme.settings.buttonPaddingX
  textSize: Theme.settings.buttonSize
  restColor: Theme.color.border
  activeFocusOnTab: tab
  focused: tab && activeFocus
  function hint(on) {
    if (root.line === "") return
    if (on) SettingsState.hint = root.line
    else if (SettingsState.hint === root.line) SettingsState.hint = ""
  }
  onActiveFocusChanged: root.hint(activeFocus)
  HoverHandler { onHoveredChanged: root.hint(hovered) }
  Keys.onSpacePressed: root.clicked()
  Keys.onReturnPressed: root.clicked()
  Keys.onEnterPressed: root.clicked()
}
