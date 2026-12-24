import QtQuick
import qs
import qs.components
import "js/nav.js" as Nav

// A section of a settings page: a divider above (not the first; layout.settings akane: across
// the whole page, `pageWidth`), its label, its rows (SettingsRow), then `extra` when set: a
// view drawn inside the page (NetworkView, BluetoothView, WallpaperView). The rows marked
// `inView` are drawn by that view, which gets them as its `rows`. A section or a row with `when`
// shows only while the row it names has one of its values (Nav.shows).
Column {
  id: root

  property var section: null
  property bool first: false
  property real pageWidth: width
  readonly property bool akane: Theme.layout.settings === "akane"
  readonly property var rows: section ? section.rows.filter(r => !r.inView) : []
  readonly property var viewRows: section ? section.rows.filter(r => r.inView) : []
  property string extra: ""
  signal reveal(Item item)
  visible: Nav.shows(section, SettingsState.values)

  Item {
    visible: !root.first
    width: parent.width
    height: visible ? Theme.settings.sectionGap : 0
    Divider {
      horizontal: true
      layout: root.akane ? "line" : "space"
      bleed: Theme.settings.contentPaddingX
      bleedRight: root.pageWidth - root.width - Theme.settings.contentPaddingX
      tone: Theme.color.barLine
      width: parent.width
      anchors.verticalCenter: parent.verticalCenter
    }
  }

  Label {
    visible: !!root.section && !!root.section.title
    text: root.section && root.section.title ? root.section.title : ""
    font.pixelSize: Theme.settings.sectionTitleSize
    color: root.akane ? Theme.color.off : Theme.color.fgSubtle
    bottomPadding: Theme.settings.sectionTitleGap
  }

  Column {
    width: parent.width
    spacing: Theme.settings.rowSpacing

    Repeater {
      model: root.rows
      SettingsRow {
        required property var modelData
        width: root.width
        visible: Nav.shows(modelData, SettingsState.values)
        row: modelData
        onReveal: item => root.reveal(item)
      }
    }
  }

  Loader {
    width: root.width
    active: root.extra !== ""
    visible: active
    source: root.extra
    onLoaded: {
      if (item.rows !== undefined) item.rows = Qt.binding(() => root.viewRows)
      if (item.pageWidth !== undefined) item.pageWidth = Qt.binding(() => root.pageWidth)
      if (item.reveal !== undefined) item.reveal.connect(x => root.reveal(x))
    }
  }
}
