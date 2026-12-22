import QtQuick
import qs
import qs.components

// The outline Button at the settings window's size (settings.button*), its border
// color.border at rest. With `tab` it takes the focus with Tab, and Space / Enter press it.
Button {
  id: root

  property bool tab: false

  fixedHeight: Theme.settings.buttonHeight
  paddingX: Theme.settings.buttonPaddingX
  textSize: Theme.settings.buttonSize
  restColor: Theme.color.border
  activeFocusOnTab: tab
  focused: tab && activeFocus
  Keys.onSpacePressed: root.clicked()
  Keys.onReturnPressed: root.clicked()
  Keys.onEnterPressed: root.clicked()
}
