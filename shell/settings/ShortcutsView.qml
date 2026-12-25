import QtQuick
import qs
import qs.components
import "js/shortcuts.js" as Table

// The Shortcuts page (`view: "shortcuts"`): search and the category filter, the table's
// head, then every shortcut (Nagi's binds, the launcher's commands, user.lua's), scrolled
// under the head, "Reset to defaults" at the end. One Tab stop for the list: ↑↓ the rows,
// ← → the cells (alias, ↺, key, on / off), Enter / Space use the cell, Backspace removes the
// key. It fills the page's height (PageView gives it).
FocusScope {
  id: root

  property string query: ""
  property string category: ""
  property int current: 0
  property string cell: "keys"
  property string editing: ""          // the row whose alias is being written

  readonly property bool akane: Theme.layout.settings === "akane"
  readonly property bool narrow: width < Theme.settings.tableStackBelow
  readonly property var shown: Table.filter(Shortcuts.rows, query, category)
  readonly property var row: shown[current] || null

  readonly property int aliasWidth: narrow ? Theme.settings.aliasNarrowWidth : Theme.settings.aliasWidth
  readonly property int keysWidth: narrow ? Theme.settings.hotkeyNarrowWidth : Theme.settings.hotkeyWidth
  readonly property int nameX: Theme.settings.tileSize + Theme.settings.itemIconGap
  readonly property int aliasX: width - Theme.settings.checkSize - Theme.settings.tableGap - keysWidth - Theme.settings.tableGap - aliasWidth
  readonly property int keysX: width - Theme.settings.checkSize - Theme.settings.tableGap - keysWidth

  // a cell that went away (↺ after a reset) hands the cursor to the key
  onRowChanged: {
    if (!row) return
    cell = Table.cellFor(row, cell)
    if (list.activeFocus) showHint()
  }

  onShownChanged: {
    if (current >= shown.length) current = Math.max(0, shown.length - 1)
    list.positionViewAtIndex(current, ListView.Contain)
  }

  Component.onCompleted: Shortcuts.load()

  function move(d) {
    if (shown.length === 0) return
    Shortcuts.stop()
    current = Math.max(0, Math.min(shown.length - 1, current + d))
    cell = Table.cellFor(row, cell)
    list.positionViewAtIndex(current, ListView.Contain)
    showHint()
  }
  function step(d) {
    cell = Table.stepCell(row, cell, d)
    showHint()
  }
  function showHint() {
    SettingsState.hint = row ? Table.hint(row, cell) : ""
  }
  function use() {
    if (!row) return
    if (cell === "alias" && row.origin === "launcher") editing = row.id
    else if (cell === "keys") Shortcuts.record(row.id)
    else if (cell === "revert") Shortcuts.reset(row.id)
    else if (cell === "check") Shortcuts.toggle(row)
  }
  function pickRow(i, c) {
    list.forceActiveFocus()
    current = i
    cell = c
  }
  function endAlias() {
    editing = ""
    list.forceActiveFocus()
  }

  // ------------------------------------------------------------ search, filter
  Item {
    id: tools
    width: parent.width
    height: Theme.settings.searchHeight

    Rectangle {
      id: searchBox
      width: parent.width - filter.width - Theme.settings.tableGap
      height: parent.height
      color: root.akane ? "transparent" : Theme.color.surfaceAlt
      radius: Theme.radius.chip

      Rectangle {
        visible: root.akane
        anchors.bottom: parent.bottom
        width: parent.width
        height: Theme.size.dividerWidth
        color: input.activeFocus ? Theme.color.fgSubtle : Theme.color.barLine
      }

      Icon {
        id: glass
        x: root.akane ? 0 : Theme.settings.searchPaddingX
        anchors.verticalCenter: parent.verticalCenter
        name: "magnify"
        size: Theme.settings.searchIcon
        color: Theme.color.off
      }

      Label {
        anchors.left: input.left
        anchors.verticalCenter: parent.verticalCenter
        visible: input.text === ""
        text: "Search commands…"
        font.pixelSize: Theme.settings.itemSize
        color: Theme.color.off
      }

      TextInput {
        id: input
        anchors.left: glass.right
        anchors.leftMargin: Theme.settings.searchGap
        anchors.right: parent.right
        height: parent.height
        verticalAlignment: TextInput.AlignVCenter
        clip: true
        activeFocusOnTab: true
        focus: true
        font.family: Theme.font.text
        font.weight: Theme.font.textWeight
        font.pixelSize: Theme.settings.itemSize
        color: Theme.color.fgStrong
        selectionColor: Theme.color.border
        selectedTextColor: Theme.color.fgStrong
        renderType: Theme.font.renderType
        onTextEdited: {
          root.query = text
          root.current = 0
        }
        Keys.onDownPressed: list.forceActiveFocus()
        Keys.onEscapePressed: event => {
          if (text === "") event.accepted = false
          else {
            text = ""
            root.query = ""
          }
        }
      }
    }

    SelectBox {
      id: filter
      anchors.right: parent.right
      anchors.verticalCenter: parent.verticalCenter
      width: implicitWidth
      row: ({ options: Table.categories(Shortcuts.rows) })
      value: root.category
      pick: v => {
        root.category = v
        root.current = 0
      }
    }
  }

  // ------------------------------------------------------------ head
  Item {
    id: head
    anchors.top: tools.bottom
    anchors.topMargin: Theme.settings.sectionTitleGap
    width: parent.width
    height: Theme.settings.tableHeadHeight

    component HeadLabel: Label {
      anchors.verticalCenter: parent.verticalCenter
      font.pixelSize: Theme.settings.sectionTitleSize
      color: root.akane ? Theme.color.off : Theme.color.fgSubtle
    }

    HeadLabel { x: root.nameX; text: "Name" }
    HeadLabel { x: root.aliasX; text: "Alias" }
    HeadLabel { x: root.keysX; text: "Hotkey" }

    Rectangle {
      visible: root.akane
      anchors.bottom: parent.bottom
      width: parent.width
      height: Theme.size.dividerWidth
      color: Theme.color.barLine
    }
  }

  // ------------------------------------------------------------ rows
  ListView {
    id: list
    anchors.top: head.bottom
    anchors.bottom: parent.bottom
    x: -Theme.space.md
    width: parent.width + 2 * Theme.space.md
    clip: true
    activeFocusOnTab: true
    boundsBehavior: Flickable.StopAtBounds
    model: root.shown.length
    cacheBuffer: Theme.settings.tableRowHeight * 4

    onActiveFocusChanged: {
      if (activeFocus) {
        root.cell = Table.cellFor(root.row, root.cell)
        root.showHint()
      } else if (root.editing === "") Shortcuts.stop()
    }

    Keys.onShortcutOverride: event => { if (Shortcuts.recordingId !== "") event.accepted = true }
    Keys.onPressed: event => {
      if (Shortcuts.recordingId !== "") return Shortcuts.key(event)
      const page = Math.max(1, Math.floor(list.height / Theme.settings.tableRowHeight) - 1)
      if (event.key === Qt.Key_Up) root.move(-1)
      else if (event.key === Qt.Key_Down) root.move(1)
      else if (event.key === Qt.Key_PageUp) root.move(-page)
      else if (event.key === Qt.Key_PageDown) root.move(page)
      else if (event.key === Qt.Key_Home) root.move(-root.shown.length)
      else if (event.key === Qt.Key_End) root.move(root.shown.length)
      else if (event.key === Qt.Key_Left) root.step(-1)
      else if (event.key === Qt.Key_Right) root.step(1)
      else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter || event.key === Qt.Key_Space) root.use()
      else if ((event.key === Qt.Key_Backspace || event.key === Qt.Key_Delete) && root.row) Shortcuts.remove(root.row.id)
      else return
      event.accepted = true
    }

    delegate: Item {
      id: line
      required property int index
      readonly property var data_: root.shown[index] || null
      readonly property bool cursor: list.activeFocus && index === root.current
      readonly property string note: !data_ ? "" : Shortcuts.messages[data_.id] || data_.reason
      readonly property bool warn: !!data_ && (!!Shortcuts.messages[data_.id] || data_.state === "conflict")
      width: list.width
      height: Math.max(Theme.settings.tableRowHeight, names.implicitHeight + Theme.settings.rowGap * 2)

      Rectangle {
        anchors.fill: parent
        visible: line.cursor && !root.akane
        color: Theme.color.surfaceAlt
        radius: Theme.radius.chip
      }
      Rectangle {
        visible: root.akane
        anchors.bottom: parent.bottom
        x: Theme.space.md
        width: root.width
        height: Theme.size.dividerWidth
        color: Theme.color.barLine
      }

      HoverHandler {
        onHoveredChanged: if (hovered && line.data_) SettingsState.hint = Table.hint(line.data_, "keys")
      }
      MouseArea {
        anchors.fill: parent
        onClicked: root.pickRow(line.index, Table.cellFor(line.data_, "keys"))
      }

      // the row's cells, as wide as the table's head
      Item {
        x: Theme.space.md
        width: root.width
        height: parent.height

        TileIcon {
          anchors.verticalCenter: parent.verticalCenter
          icon: line.data_ ? Table.icon(line.data_) : "apps"
          tint: line.data_ ? Table.tint(line.data_) : "neutral"
        }

        Column {
          id: names
          x: root.nameX
          width: root.aliasX - x - Theme.settings.tableGap
          anchors.verticalCenter: parent.verticalCenter
          spacing: Theme.settings.detailGap

          Row {
            width: parent.width
            spacing: Theme.settings.tableGap
            Label {
              id: name
              width: Math.min(implicitWidth, parent.width)
              elide: Text.ElideRight
              text: line.data_ ? line.data_.name : ""
              font.pixelSize: Theme.settings.controlSize
              color: line.data_ && line.data_.editable ? Theme.color.label : Theme.color.fgMuted
            }
            Label {
              anchors.baseline: name.baseline
              visible: !root.narrow && width > Theme.settings.tableGap * 2
              width: Math.max(0, parent.width - name.width - parent.spacing)
              elide: Text.ElideRight
              text: line.data_ ? line.data_.category : ""
              font.pixelSize: Theme.settings.detailSize
              color: Theme.color.off
            }
          }
          Label {
            width: parent.width
            visible: text !== ""
            wrapMode: Text.WordWrap
            text: line.note !== "" ? line.note : root.narrow && line.data_ ? line.data_.category : ""
            font.pixelSize: Theme.settings.detailSize
            color: line.warn ? Theme.color.warning : Theme.color.off
          }
        }

        // the alias: launcher commands only
        Item {
          x: root.aliasX
          width: root.aliasWidth
          height: Theme.settings.controlHeight
          anchors.verticalCenter: parent.verticalCenter
          visible: !!line.data_ && line.data_.origin === "launcher"
          readonly property bool editing: !!line.data_ && root.editing === line.data_.id

          Label {
            anchors.fill: parent
            verticalAlignment: Text.AlignVCenter
            visible: !parent.editing
            elide: Text.ElideRight
            text: line.data_ && line.data_.alias !== "" ? line.data_.alias : "Add alias"
            font.pixelSize: Theme.settings.controlSize
            color: line.data_ && line.data_.alias !== "" ? Theme.color.fgMuted : Theme.color.off
          }
          MouseArea {
            anchors.fill: parent
            enabled: !parent.editing
            cursorShape: Qt.PointingHandCursor
            onClicked: {
              root.pickRow(line.index, "alias")
              root.use()
            }
          }
          FocusRing { shown: line.cursor && root.cell === "alias" && !parent.editing }

          Loader {
            anchors.fill: parent
            active: parent.editing
            sourceComponent: Component {
              TextInput {
                verticalAlignment: TextInput.AlignVCenter
                clip: true
                maximumLength: 16
                font.family: Theme.font.text
                font.weight: Theme.font.textWeight
                font.pixelSize: Theme.settings.controlSize
                color: Theme.color.fgStrong
                selectionColor: Theme.color.border
                selectedTextColor: Theme.color.fgStrong
                renderType: Theme.font.renderType
                text: line.data_ ? line.data_.alias : ""
                Component.onCompleted: {
                  forceActiveFocus()
                  selectAll()
                }
                function save() {
                  if (root.editing === "" || !line.data_) return
                  Shortcuts.alias(line.data_.id, text)
                }
                onAccepted: {
                  save()
                  root.endAlias()
                }
                onActiveFocusChanged: if (!activeFocus && root.editing !== "") {
                  save()
                  root.editing = ""
                }
                Keys.onEscapePressed: root.endAlias()
                Rectangle {
                  anchors.bottom: parent.bottom
                  width: parent.width
                  height: Theme.size.dividerWidth
                  color: Theme.color.fgSubtle
                }
              }
            }
          }
        }

        HotkeyControl {
          x: root.keysX
          width: root.keysWidth
          anchors.verticalCenter: parent.verticalCenter
          clip: false
          tab: false
          visible: !!line.data_ && line.data_.editable
          bindId: line.data_ ? line.data_.id : ""
          ring: line.cursor && root.cell === "keys"
          revertRing: line.cursor && root.cell === "revert"
          onPicked: root.pickRow(line.index, "keys")
        }
        // read only: the caps alone
        KeyCaps {
          x: root.keysX
          anchors.verticalCenter: parent.verticalCenter
          visible: !!line.data_ && !line.data_.editable
          keys: line.data_ ? line.data_.caps : []
          opacity: Theme.settings.offOpacity
        }

        Label {
          x: root.keysX
          anchors.verticalCenter: parent.verticalCenter
          visible: !!line.data_ && !line.data_.editable && line.data_.caps.length === 0
          text: "Not bound"
          font.pixelSize: Theme.settings.controlSize
          color: Theme.color.off
        }

        CheckSquare {
          anchors.right: parent.right
          anchors.verticalCenter: parent.verticalCenter
          checked: !!line.data_ && line.data_.enabled
          dim: !line.data_ || !line.data_.editable || line.data_.keys === ""
          ring: line.cursor && root.cell === "check"
          onToggled: {
            root.pickRow(line.index, "check")
            Shortcuts.toggle(line.data_)
          }
        }
      }
    }

    footer: Item {
      width: list.width
      height: Theme.settings.footerGap + Theme.settings.buttonHeight
      SettingsButton {
        tab: true
        anchors.right: parent.right
        anchors.rightMargin: Theme.space.md
        anchors.bottom: parent.bottom
        text: "Reset to defaults"
        onClicked: Shortcuts.askReset()
        onActiveFocusChanged: if (activeFocus) list.positionViewAtEnd()
      }
    }
  }

  Label {
    anchors.top: head.bottom
    anchors.topMargin: Theme.settings.rowGap * 4
    x: root.nameX
    visible: Shortcuts.loaded && root.shown.length === 0
    text: "Nothing matches"
    color: Theme.color.off
  }
}
