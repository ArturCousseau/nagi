import QtQuick
import qs
import qs.components

// A toggle row's control: the panels' pixel switch. Click, Space or Enter flips it and
// writes at once. Not loaded yet / no value: off.
Item {
  id: root

  property var row: null
  property var value: null
  property var entry: undefined

  readonly property bool on: value === "on"

  function flip() {
    SettingsState.set(root.row, root.on ? "off" : "on")
  }

  implicitWidth: sw.implicitWidth
  implicitHeight: sw.implicitHeight
  activeFocusOnTab: true
  Keys.onSpacePressed: root.flip()
  Keys.onReturnPressed: root.flip()
  Keys.onEnterPressed: root.flip()

  PixelSwitch {
    id: sw
    applet: true
    wide: Theme.settings.switchWidth
    tall: Theme.settings.switchHeight
    checked: root.on
    opacity: root.entry && root.entry.error ? 0.5 : 1
    // the focus ring only comes with the keyboard (Tab): a click doesn't take focus
    onToggled: root.flip()
  }

  FocusRing { shown: root.activeFocus }
}
