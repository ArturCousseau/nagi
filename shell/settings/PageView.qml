import QtQuick
import qs
import qs.components
import "js/nav.js" as Nav

// The right side of the settings window (color.bgAlt): the header (a sub-page: ← and its
// parents' titles; the title, its kanji, and at the right the `nagi` line of the hovered or
// focused row, else the page's), then one of: the search results, a page's own view
// (`view: "bar"`, `"displays"`, `"shortcuts"`), or its sections of rows and
// "Reset to defaults". A view drawn among the rows goes at the end of the first section (a
// page's: `"network"`, `"bluetooth"`) or of its own (a section's: `"wallpaper"`). One column
// (SettingsState.column: centred and a little wider in a large window; the Shortcuts table takes
// SettingsState.wide, its header too). Scrolls when taller than the window.
// Keys: Tab moves through the controls; Esc on a sub-page goes to its parent, else back to
// the sidebar (leave).
FocusScope {
  id: root

  signal leave()

  readonly property var page: SettingsState.current
  readonly property bool searching: SettingsState.search !== ""
  readonly property var box: !searching && page && page.view === "shortcuts" ? SettingsState.wide : SettingsState.column

  onWidthChanged: SettingsState.pageWidth = width
  Component.onCompleted: SettingsState.pageWidth = width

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

  // whatever takes the focus is kept in view (a list's item, a button in a page's view)
  readonly property Item focused: Window.activeFocusItem
  onFocusedChanged: {
    if (!focused || focused === root || !_holds(focused)) return
    root._followed = true
    Qt.callLater(root._follow)
  }
  // a resize moves things up and down: the focus stays in view, unless the user had scrolled it away
  property bool _followed: false
  function _follow() {
    if (root._followed && root.focused && root.focused !== root && root._holds(root.focused)) root.reveal(root.focused)
  }
  function _inView(item) {
    const y = item.mapToItem(flick.contentItem, 0, 0).y
    return y + item.height > flick.contentY && y < flick.contentY + flick.height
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
    contentHeight: table.active ? height : body.height + 2 * Theme.settings.contentPaddingY
    boundsBehavior: Flickable.StopAtBounds
    clip: true
    onMovementEnded: root._followed = !!root.focused && root._holds(root.focused) && root._inView(root.focused)
    onHeightChanged: Qt.callLater(root._follow)
    onContentHeightChanged: Qt.callLater(root._follow)

    Column {
      id: body
      x: root.box.x
      y: Theme.settings.contentPaddingY
      width: root.box.width

      // ---------------------------------------------------------- header
      Item {
        width: parent.width
        height: Math.max(title.implicitHeight, Theme.settings.titleHeight)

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

          // a page with `symbol: true` (About) has the symbol and its name in the middle instead
          Label {
            id: title
            visible: root.searching || !root.page || !root.page.symbol
            anchors.verticalCenter: parent.verticalCenter
            text: root.searching ? "Search" : root.page ? root.page.title : ""
            font.pixelSize: Theme.settings.titleSize
            font.weight: Theme.font.textMediumWeight
            color: Theme.color.fgStrong
          }
        }

        // kanji, as a superscript of the title
        Label {
          x: titleRow.x + titleRow.width + Theme.space.xs
          y: titleRow.y + title.y
          visible: !root.searching && !!root.page && !!root.page.kanji
          text: root.page && root.page.kanji ? root.page.kanji : ""
          font.family: Theme.font.display
          font.pixelSize: Theme.settings.kanjiSize
          color: Theme.color.fgSubtle
        }

        Label {
          anchors.right: parent.right
          anchors.verticalCenter: parent.verticalCenter
          width: Math.min(implicitWidth, parent.width - titleRow.width - Theme.settings.commandGap - Theme.settings.kanjiSize)
          horizontalAlignment: Text.AlignRight
          elide: Text.ElideLeft
          visible: !root.searching && !!root.page
          text: SettingsState.hint || (root.page ? Nav.pageCommand(root.page) : "")
          font.family: Theme.font.monoSmall
          font.pixelSize: Theme.size.monoSmall
          color: Theme.color.offMuted
        }
      }

      Item { width: 1; height: root.page && root.page.symbol && !root.searching ? 0 : Theme.settings.titleGap }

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
        onLoaded: item.reveal.connect(x => root.reveal(x))
      }
      Loader {
        width: parent.width
        active: !root.searching && !!root.page && root.page.view === "displays"
        visible: active
        source: "DisplaysView.qml"
      }

      // the Shortcuts table scrolls itself: it takes the rest of the page's height
      Loader {
        id: table
        width: parent.width
        active: !root.searching && !!root.page && root.page.view === "shortcuts"
        visible: active
        height: active ? Math.max(0, flick.height - y - 2 * Theme.settings.contentPaddingY) : 0
        source: "ShortcutsView.qml"
      }

      // a page file with no rows (none of Nagi's), or with a view this shell doesn't know
      Label {
        visible: !root.searching && root._empty
        width: parent.width
        wrapMode: Text.WordWrap
        text: "This page has nothing to show."
        color: Theme.color.off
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
          extra: root._viewFile(modelData.view || (index === 0 && root.page ? root.page.view : ""))
          onReveal: item => root.reveal(item)
        }
      }

      // ---------------------------------------------------------- reset
      Item {
        visible: !root.searching && SettingsState.canReset(root.page)
        width: parent.width
        height: visible ? Theme.settings.footerGap + Theme.settings.buttonHeight : 0
        SettingsButton {
          id: resetButton
          tab: true
          anchors.right: parent.right
          anchors.bottom: parent.bottom
          text: "Reset to defaults"
          onClicked: SettingsState.askReset()
          onActiveFocusChanged: if (activeFocus) root.reveal(resetButton)
        }
      }
    }
  }

  // a view among the page's rows
  function _viewFile(view) {
    return view === "network" ? "NetworkView.qml"
      : view === "audio" ? "AudioView.qml"
      : view === "battery" ? "BatteryView.qml"
      : view === "layouts" ? "LayoutsView.qml"
      : view === "workspaceMonitors" ? "WorkspaceMonitorsView.qml"
      : view === "pinned" ? "PinnedView.qml"
      : view === "about" ? "AboutView.qml"
      : view === "doctor" ? "DoctorView.qml"
      : view === "bluetooth" ? "BluetoothView.qml"
      : view === "wallpaper" ? "WallpaperView.qml" : ""
  }

  // a page with no rows and no own view (an unknown view too)
  readonly property bool _ownView: !!page && (page.view === "bar" || page.view === "displays" || page.view === "shortcuts")
  readonly property bool _empty: !!page && !_ownView && (!page.sections || page.sections.length === 0)

  // another page starts at its top (the same one read again keeps its scroll)
  readonly property string pageId: page ? page.id : ""
  onPageIdChanged: flick.contentY = 0
}
