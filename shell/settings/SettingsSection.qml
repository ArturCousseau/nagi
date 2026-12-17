import QtQuick
import qs
import qs.components

// A section of a settings page: a divider above (not the first), its title (fg, medium),
// then its rows (SettingsRow), then `extra` when set: a page's view drawn inside the page
// (NetworkView, BluetoothView, WallpaperView: PageView puts it at the end of the first section).
Column {
  id: root

  property var section: null
  property bool first: false
  property string extra: ""
  signal reveal(Item item)

  Item {
    visible: !root.first
    width: parent.width
    height: visible ? Theme.settings.sectionGap : 0
    Divider {
      horizontal: true
      width: parent.width
      anchors.verticalCenter: parent.verticalCenter
    }
  }

  Label {
    visible: !!root.section && !!root.section.title
    text: root.section && root.section.title ? root.section.title : ""
    font.weight: Theme.font.textMediumWeight
    color: Theme.color.fg
    bottomPadding: Theme.settings.sectionTitleGap
  }

  Repeater {
    model: root.section ? root.section.rows : []
    SettingsRow {
      required property var modelData
      width: root.width
      row: modelData
      onReveal: item => root.reveal(item)
    }
  }

  Loader {
    width: root.width
    active: root.extra !== ""
    visible: active
    source: root.extra
  }
}
