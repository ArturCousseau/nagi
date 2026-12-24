import QtQuick
import qs
import qs.components

// The head of a list inside a settings page ("Known", "Paired", "Profiles"): as a section of
// the page (SettingsSection): the line above (layout.settings akane: across the page,
// `pageWidth`), the title, and at its right "↻ <busyText>" while `busy`.
Column {
  id: root

  property string title: ""
  property bool first: false      // the first thing on its page: no line above
  property bool busy: false
  property string busyText: ""
  property real pageWidth: width
  readonly property bool akane: Theme.layout.settings === "akane"

  Item {
    visible: !root.first
    width: parent.width
    height: Theme.settings.sectionGap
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

  Item {
    width: parent.width
    height: label.implicitHeight + Theme.settings.sectionTitleGap

    Label {
      id: label
      text: root.title
      font.pixelSize: Theme.settings.sectionTitleSize
      color: root.akane ? Theme.color.off : Theme.color.fgSubtle
    }

    Spinner {
      anchors.right: parent.right
      anchors.verticalCenter: label.verticalCenter
      visible: root.busy
      text: root.busyText
    }
  }
}
