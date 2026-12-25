import QtQuick
import qs
import qs.components
import "js/nav.js" as Nav

// The settings sidebar: Search, always in view; under it, scrolling when the window is short,
// the user's and the machine's name (read when the window opens), then the pages by group
// (SettingsState.groups: "System", "Shell", and after a line those without a label). A
// sub-page keeps its parent marked; the current page is always scrolled into view.
// ↑↓ change the page, Tab / Enter / → go into it (enterPage), Esc closes the window
// (closeRequested). Search: a click or Ctrl+F goes to the field; the page shows the results
// (↑↓ pick, Enter opens, Esc clears).
FocusScope {
  id: root

  signal enterPage()
  signal closeRequested()

  readonly property bool akane: Theme.layout.settings === "akane"

  function startSearch() {
    root.forceActiveFocus()
    field.forceActiveFocus()
    field.selectAll()
  }

  function step(dir) {
    const ids = SettingsState.topLevel.map(p => p.id)
    SettingsState.go(Nav.moveIn(ids, SettingsState.section, dir))
  }

  // the current page's item in view; the first one shows what is above it too
  function reveal() {
    if (list.height <= 0) return
    const first = SettingsState.topLevel.length > 0 && SettingsState.topLevel[0].id === SettingsState.section
    for (let g = 0; g < groups.count; g++) {
      const group = groups.itemAt(g)
      const item = group ? group.currentItem() : null
      if (!item) continue
      const y = item.mapToItem(list.contentItem, 0, 0).y
      const max = Math.max(0, list.contentHeight - list.height)
      // clear of the fades at the two ends
      const above = Theme.settings.fadeHeight, below = 2 * Theme.settings.fadeHeight
      if (first) list.contentY = 0
      else if (y - above < list.contentY) list.contentY = Math.max(0, y - above)
      else if (y + item.height + below > list.contentY + list.height)
        list.contentY = Math.min(max, y + item.height - list.height + below)
      return
    }
  }

  // the window or the list took another size (opening too): from the top when the item fits there
  function settle() {
    list.contentY = 0
    root.reveal()
  }

  activeFocusOnTab: true
  Keys.onUpPressed: root.step(-1)
  Keys.onDownPressed: root.step(1)
  Keys.onRightPressed: root.enterPage()
  Keys.onReturnPressed: root.enterPage()
  Keys.onEnterPressed: root.enterPage()
  Keys.onEscapePressed: root.closeRequested()

  Connections {
    target: SettingsState
    function onSectionChanged() { Qt.callLater(root.reveal) }
    function onGroupsChanged() { Qt.callLater(root.reveal) }
  }

  // ------------------------------------------------------------ search
  Item {
    id: search
    x: Theme.settings.sidebarPaddingX
    y: Theme.settings.sidebarPaddingY
    width: parent.width - 2 * x
    height: Theme.settings.searchHeight

    Rectangle {
      anchors.fill: parent
      visible: !root.akane
      color: field.activeFocus ? Theme.color.surface : Theme.color.surfaceAlt
      radius: Theme.radius.chip
    }

    Rectangle {
      visible: root.akane
      anchors.bottom: parent.bottom
      width: parent.width
      height: Theme.button.border
      color: field.activeFocus ? Theme.color.fieldLine : Theme.color.border
    }

    Icon {
      id: searchIcon
      x: Theme.settings.searchPaddingX
      anchors.verticalCenter: parent.verticalCenter
      name: "magnify"
      size: Theme.settings.searchIcon
      color: Theme.color.off
    }

    Label {
      anchors.fill: field
      verticalAlignment: Text.AlignVCenter
      visible: field.text === ""
      text: "Search settings…"
      elide: Text.ElideRight
      font.pixelSize: Theme.settings.itemSize
      color: searchArea.containsMouse ? Theme.color.fgMuted : Theme.color.off
    }

    TextInput {
      id: field
      anchors.left: searchIcon.right
      anchors.leftMargin: Theme.settings.searchGap
      anchors.right: parent.right
      anchors.rightMargin: Theme.settings.searchPaddingX
      height: parent.height
      verticalAlignment: TextInput.AlignVCenter
      clip: true
      font.family: Theme.font.text
      font.weight: Theme.font.textWeight
      font.pixelSize: Theme.settings.itemSize
      color: Theme.color.fgStrong
      selectionColor: Theme.color.border
      selectedTextColor: Theme.color.fgStrong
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
      anchors.fill: parent
      hoverEnabled: true
      cursorShape: Qt.IBeamCursor
      onClicked: root.startSearch()
    }
  }

  // ------------------------------------------------------------ user, pages
  Flickable {
    id: list
    anchors.top: search.bottom
    anchors.bottom: parent.bottom
    width: parent.width
    contentWidth: width
    contentHeight: body.height + Theme.settings.sidebarPaddingY
    boundsBehavior: Flickable.StopAtBounds
    clip: true
    onHeightChanged: Qt.callLater(root.settle)
    onContentHeightChanged: Qt.callLater(root.settle)

    Column {
      id: body
      x: Theme.settings.sidebarPaddingX
      width: list.width - 2 * x

      Item { width: 1; height: Theme.settings.userTop }

      // who and where: plain a square with the initial, the names in two lines; akane the
      // name big in the display font, the machine after it
      Item {
        id: who
        width: parent.width
        height: root.akane ? bigName.implicitHeight : Theme.settings.avatarSize

        Rectangle {
          id: avatar
          visible: !root.akane
          x: Theme.settings.itemPaddingX
          width: Theme.settings.avatarSize
          height: width
          color: Theme.color.surfaceAlt
          radius: Theme.radius.chip
          Label {
            anchors.centerIn: parent
            text: SettingsState.user.charAt(0).toUpperCase()
            font.family: Theme.font.display
            font.weight: Theme.font.displayWeight
            font.pixelSize: Theme.settings.avatarGlyph
          }
        }

        Column {
          visible: !root.akane
          anchors.left: avatar.right
          anchors.leftMargin: Theme.settings.userGap
          anchors.right: parent.right
          anchors.rightMargin: Theme.settings.itemPaddingX
          anchors.verticalCenter: parent.verticalCenter
          Label {
            width: parent.width
            elide: Text.ElideRight
            text: SettingsState.user
            font.pixelSize: Theme.settings.itemSize
          }
          Label {
            width: parent.width
            elide: Text.ElideRight
            text: SettingsState.host
            font.pixelSize: Theme.settings.hostSize
            color: Theme.color.fgSubtle
          }
        }

        Label {
          id: bigName
          visible: root.akane
          width: Math.min(implicitWidth, who.width)
          elide: Text.ElideRight
          text: SettingsState.user
          font.family: Theme.font.display
          font.weight: Theme.font.displayBoldWeight
          font.pixelSize: Theme.settings.userSize
          color: Theme.color.fgStrong
        }
        Label {
          anchors.left: bigName.right
          anchors.leftMargin: Theme.settings.userGap
          anchors.right: parent.right
          anchors.baseline: bigName.baseline
          // no room beside a long name
          visible: root.akane && who.width - bigName.width > 3 * Theme.settings.userGap
          elide: Text.ElideRight
          text: SettingsState.host
          font.pixelSize: Theme.settings.hostSize
          color: Theme.color.off
        }
      }

      Item { width: 1; height: Theme.settings.userBottom }

      Repeater {
        id: groups
        model: SettingsState.groups
        Column {
          id: group
          required property var modelData
          required property int index
          width: body.width
          spacing: Theme.settings.itemGap

          function currentItem() {
            for (let i = 0; i < items.count; i++)
              if (items.itemAt(i) && items.itemAt(i).here) return items.itemAt(i)
            return null
          }

          Label {
            visible: group.modelData.title !== ""
            x: Theme.settings.itemPaddingX
            topPadding: Theme.settings.groupTop
            bottomPadding: Theme.settings.groupBottom
            text: group.modelData.title
            font.pixelSize: Theme.settings.groupSize
            color: root.akane ? Theme.color.off : Theme.color.fgSubtle
          }

          // a group without a label: a line above it
          Item {
            visible: group.modelData.title === "" && group.index > 0
            x: Theme.settings.itemPaddingX
            width: parent.width - 2 * x
            height: 2 * Theme.settings.dividerGap + Theme.size.dividerWidth
            Divider {
              horizontal: true
              layout: root.akane ? "line" : "space"
              bleed: Theme.settings.sidebarPaddingX
              tone: Theme.color.barLine
              width: parent.width
              anchors.verticalCenter: parent.verticalCenter
            }
          }

          Repeater {
            id: items
            model: group.modelData.pages
            SidebarItem {
              required property var modelData
              readonly property bool here: SettingsState.section === modelData.id
              width: group.width
              icon: modelData.icon || ""
              tint: modelData.tint || "neutral"
              text: modelData.title
              current: here && SettingsState.search === ""
              onClicked: {
                SettingsState.go(modelData.id)
                root.leaveField()
              }
            }
          }
        }
      }
    }
  }

  // more above or below: the list fades out there, so nothing looks cut (under the search) and
  // a short window says that it goes on
  Rectangle {
    anchors.top: list.top
    width: list.width
    height: Theme.settings.fadeHeight
    visible: list.contentY > 0
    gradient: Gradient {
      GradientStop { position: 0; color: Theme.color.bg }
      GradientStop { position: 1; color: Qt.alpha(Theme.color.bg, 0) }
    }
  }
  Rectangle {
    anchors.bottom: list.bottom
    width: list.width
    height: 2 * Theme.settings.fadeHeight
    visible: list.contentY < list.contentHeight - list.height - 1
    gradient: Gradient {
      GradientStop { position: 0; color: Qt.alpha(Theme.color.bg, 0) }
      GradientStop { position: 1; color: Theme.color.bg }
    }
  }

  // the page's edge
  Rectangle {
    visible: root.akane
    anchors.right: parent.right
    width: Theme.size.dividerWidth
    height: parent.height
    color: Theme.color.line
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
