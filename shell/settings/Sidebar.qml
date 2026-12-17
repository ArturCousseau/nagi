import QtQuick
import qs
import qs.components
import "js/nav.js" as Nav

// The settings sidebar: Search at the top, then one item per top-level page (a sub-page
// keeps its parent marked). ↑↓ change the page, Tab / Enter / → go into it (enterPage), Esc
// closes the window (closeRequested). Search: a click or Ctrl+F turns the first item into a
// field; the page shows the results (↑↓ pick, Enter opens, Esc clears).
FocusScope {
  id: root

  signal enterPage()
  signal closeRequested()

  function startSearch() {
    root.forceActiveFocus()
    field.forceActiveFocus()
    field.selectAll()
  }

  function step(dir) {
    const ids = SettingsState.topLevel.map(p => p.id)
    SettingsState.go(Nav.moveIn(ids, SettingsState.section, dir))
  }

  activeFocusOnTab: true
  Keys.onUpPressed: root.step(-1)
  Keys.onDownPressed: root.step(1)
  Keys.onRightPressed: root.enterPage()
  Keys.onReturnPressed: root.enterPage()
  Keys.onEnterPressed: root.enterPage()
  Keys.onEscapePressed: root.closeRequested()

  Column {
    x: Theme.settings.sidebarPadding
    y: Theme.settings.contentPaddingY
    width: parent.width - x

    // Search
    Item {
      width: parent.width
      height: Theme.settings.itemHeight + Theme.space.sm

      Rectangle {
        width: parent.width
        height: Theme.settings.itemHeight
        visible: field.activeFocus || SettingsState.search !== ""
        color: Theme.color.surface
        radius: Theme.radius.chip
      }

      Icon {
        id: searchIcon
        x: Theme.settings.itemPaddingX
        y: (Theme.settings.itemHeight - height) / 2
        name: "magnify"
        color: Theme.color.off
      }

      Label {
        anchors.fill: field
        verticalAlignment: Text.AlignVCenter
        visible: field.text === ""
        text: "Search"
        color: searchArea.containsMouse ? Theme.color.fg : Theme.color.fgMuted
      }

      TextInput {
        id: field
        anchors.left: searchIcon.right
        anchors.leftMargin: Theme.settings.itemIconGap
        anchors.right: parent.right
        anchors.rightMargin: Theme.settings.itemPaddingX
        height: Theme.settings.itemHeight
        verticalAlignment: TextInput.AlignVCenter
        clip: true
        font.family: Theme.font.text
        font.weight: Theme.font.textWeight
        font.pixelSize: Theme.size.text
        color: Theme.color.fg
        selectionColor: Theme.color.surfaceAlt
        selectedTextColor: Theme.color.fg
        renderType: Theme.font.renderType
        text: SettingsState.search
        onTextEdited: {
          SettingsState.search = text
          SettingsState.picked = 0
        }
        Keys.onUpPressed: SettingsState.picked = Math.max(0, SettingsState.picked - 1)
        Keys.onDownPressed: SettingsState.picked = Math.min(SettingsState.results.length - 1, SettingsState.picked + 1)
        Keys.onReturnPressed: root._open()
        Keys.onEnterPressed: root._open()
        Keys.onEscapePressed: {
          SettingsState.search = ""
          root.leaveField()
        }
      }

      MouseArea {
        id: searchArea
        width: parent.width
        height: Theme.settings.itemHeight
        hoverEnabled: true
        cursorShape: Qt.IBeamCursor
        onClicked: root.startSearch()
      }
    }

    Repeater {
      model: SettingsState.topLevel
      SidebarItem {
        required property var modelData
        width: parent.width
        icon: modelData.icon || ""
        text: modelData.title
        current: SettingsState.search === "" && SettingsState.section === modelData.id
        onClicked: {
          SettingsState.go(modelData.id)
          root.leaveField()
        }
      }
    }
  }

  function _open() {
    const r = SettingsState.results[SettingsState.picked]
    if (!r) return
    SettingsState.reach(r)
    root.leaveField()
  }

  // the focus back on the list (Esc closes again)
  function leaveField() {
    field.focus = false
    root.forceActiveFocus()
  }
}
