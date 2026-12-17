import QtQuick
import qs
import qs.components
import "js/nav.js" as Nav

// The right side of the settings window (color.bgAlt): the header (a sub-page: ← and its
// parents' titles; the title, its kanji, and at the right the `nagi` line of the hovered or
// focused row, else the page's), then one of: the search results, a page's own view
// (`view: "bar"`, `"displays"`), the placeholder of a page with nothing yet, or its sections of rows and
// "Reset to defaults". A view drawn among the rows (`"network"`, `"bluetooth"`) goes at the
// end of the first section. Scrolls when taller than the window.
// Keys: Tab moves through the controls; Esc on a sub-page goes to its parent, else back to
// the sidebar (leave).
FocusScope {
  id: root

  signal leave()

  readonly property var page: SettingsState.current
  readonly property bool searching: SettingsState.search !== ""

  // Tab / Enter from the sidebar: the first control of the page
  function enter() {
    root.forceActiveFocus()
    const first = root.nextItemInFocusChain(true)
    if (first && root._holds(first)) first.forceActiveFocus()
  }

  function _holds(item) {
    for (let p = item; p; p = p.parent)
      if (p === root) return true
    return false
  }

  // keep a focused control in view
  function reveal(item) {
    const p = item.mapToItem(flick.contentItem, 0, 0)
    if (p.y < flick.contentY) flick.contentY = Math.max(0, p.y - Theme.settings.rowGap)
    else if (p.y + item.height > flick.contentY + flick.height)
      flick.contentY = Math.min(flick.contentHeight - flick.height, p.y + item.height - flick.height + Theme.settings.rowGap)
  }

  Keys.onEscapePressed: {
    if (root.page && root.page.parent) {
      SettingsState.back()
      Qt.callLater(root.enter)
    } else root.leave()
  }

  Rectangle {
    anchors.fill: parent
    color: Theme.color.bgAlt
  }

  Flickable {
    id: flick
    anchors.fill: parent
    contentWidth: width
    contentHeight: body.height + 2 * Theme.settings.contentPaddingY
    boundsBehavior: Flickable.StopAtBounds
    clip: true

    Column {
      id: body
      x: Theme.settings.contentPaddingX
      y: Theme.settings.contentPaddingY
      width: flick.width - 2 * Theme.settings.contentPaddingX

      // ---------------------------------------------------------- header
      Item {
        width: parent.width
        height: Math.max(title.implicitHeight, Theme.button.height)

        Row {
          id: titleRow
          anchors.verticalCenter: parent.verticalCenter
          spacing: Theme.space.sm

          // ← on a sub-page
          Item {
            visible: !root.searching && SettingsState.path.length > 1
            width: visible ? Theme.size.icon + Theme.space.sm : 0
            height: Theme.settings.titleSize
            anchors.verticalCenter: parent.verticalCenter
            Icon {
              anchors.verticalCenter: parent.verticalCenter
              name: "arrow-left"
              color: backArea.containsMouse ? Theme.color.fg : Theme.color.off
            }
            MouseArea {
              id: backArea
              anchors.fill: parent
              anchors.margins: -Theme.space.xs
              hoverEnabled: true
              cursorShape: Qt.PointingHandCursor
              onClicked: SettingsState.back()
            }
          }

          // the parents: "Appearance ›"
          Repeater {
            model: root.searching ? [] : SettingsState.path.slice(0, -1)
            Label {
              required property var modelData
              anchors.verticalCenter: parent.verticalCenter
              text: modelData.title + "  ›"
              font.pixelSize: Theme.settings.titleSize
              color: parentArea.containsMouse ? Theme.color.fgMuted : Theme.color.off
              MouseArea {
                id: parentArea
                anchors.fill: parent
                hoverEnabled: true
                cursorShape: Qt.PointingHandCursor
                onClicked: SettingsState.go(parent.modelData.id)
              }
            }
          }

          Label {
            id: title
            anchors.verticalCenter: parent.verticalCenter
            text: root.searching ? "Search" : root.page ? root.page.title : ""
            font.pixelSize: Theme.settings.titleSize
            color: Theme.color.fg
          }
        }

        // kanji, as a superscript of the title
        Label {
          x: titleRow.x + titleRow.width + Theme.space.xs
          y: titleRow.y + title.y
          visible: !root.searching && !!root.page && !!root.page.kanji && !root.page.symbol
          text: root.page && root.page.kanji ? root.page.kanji : ""
          font.family: Theme.font.display
          font.pixelSize: Theme.panel.kanjiSize
          color: Theme.color.off
        }

        // a page with `symbol: true` (About) shows the Nagi symbol where the kanji would be
        NagiSymbol {
          x: titleRow.x + titleRow.width + Theme.space.sm
          anchors.verticalCenter: titleRow.verticalCenter
          visible: !root.searching && !!root.page && !!root.page.symbol
        }

        Label {
          anchors.right: parent.right
          anchors.verticalCenter: parent.verticalCenter
          width: Math.min(implicitWidth, parent.width - titleRow.width - Theme.settings.commandGap - Theme.panel.kanjiSize)
          horizontalAlignment: Text.AlignRight
          elide: Text.ElideLeft
          visible: !root.searching && !!root.page
          text: SettingsState.hint || (root.page ? Nav.pageCommand(root.page) : "")
          font.family: Theme.font.monoSmall
          font.pixelSize: Theme.size.monoSmall
          color: Theme.color.off
        }
      }

      Item { width: 1; height: Theme.settings.titleGap }

      // ---------------------------------------------------------- search results
      SearchResults {
        visible: root.searching
        width: parent.width
      }

      // ---------------------------------------------------------- a page's own view
      Loader {
        width: parent.width
        active: !root.searching && !!root.page && root.page.view === "bar"
        visible: active
        source: "BarView.qml"
      }
      Loader {
        width: parent.width
        active: !root.searching && !!root.page && root.page.view === "displays"
        visible: active
        source: "DisplaysView.qml"
      }

      // ---------------------------------------------------------- placeholder
      Column {
        width: parent.width
        spacing: Theme.settings.placeholderGap
        visible: !root.searching && !!root.page && root._empty
        Label {
          text: "Not here yet."
          color: Theme.color.fg
        }
        Label {
          width: parent.width
          wrapMode: Text.WordWrap
          text: root.page && root.page.placeholder ? root.page.placeholder : "This page has nothing to show."
          color: Theme.color.off
        }
      }

      // ---------------------------------------------------------- sections
      Repeater {
        model: !root.searching && root.page && !root._ownView ? root.page.sections : []
        SettingsSection {
          required property var modelData
          required property int index
          width: body.width
          section: modelData
          first: index === 0
          extra: index === 0 ? root._rowsView : ""
          onReveal: item => root.reveal(item)
        }
      }

      // ---------------------------------------------------------- reset
      Item {
        visible: !root.searching && SettingsState.canReset(root.page)
        width: parent.width
        height: visible ? Theme.settings.footerGap + Theme.button.height : 0
        Button {
          id: resetButton
          anchors.right: parent.right
          anchors.bottom: parent.bottom
          text: "Reset to defaults"
          focused: activeFocus
          activeFocusOnTab: true
          onClicked: SettingsState.askReset()
          Keys.onReturnPressed: SettingsState.askReset()
          Keys.onEnterPressed: SettingsState.askReset()
          Keys.onSpacePressed: SettingsState.askReset()
          onActiveFocusChanged: if (activeFocus) root.reveal(resetButton)
        }
      }
    }
  }

  // a view among the page's rows
  readonly property string _rowsView: !page ? ""
    : page.view === "network" ? "NetworkView.qml"
    : page.view === "bluetooth" ? "BluetoothView.qml"
    : page.view === "wallpaper" ? "WallpaperView.qml" : ""

  // a page with no rows and no own view: its placeholder (an unknown view too)
  readonly property bool _ownView: !!page && (page.view === "bar" || page.view === "displays")
  readonly property bool _empty: !!page && !_ownView && (!page.sections || page.sections.length === 0)

  onPageChanged: flick.contentY = 0
}
