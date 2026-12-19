import QtQuick
import qs

// A panel's header: title + small superscript kanji, optional PixelSwitch on the right;
// the default property's items (state text such as "searching…") sit left of the switch.
// `dimmed` greys the title. `applet`: applet.titleSize / kanjiSize / switch*, controls
// applet.headerGap apart; else (dialogs) size.text, panel.kanjiSize, panel.switch*.
Item {
  id: root

  property bool applet: false
  // layout.dialog "akane" (PanelBody): dialog.titleSize / kanjiSize
  property bool dialogLook: false
  property string title: ""
  property string kanji: ""
  property bool switchVisible: true
  property bool switchChecked: false
  property bool dimmed: false
  signal switchToggled()

  default property alias content: extra.data

  height: Math.max(titleRow.implicitHeight, toggle.visible ? toggle.implicitHeight : 0)

  Row {
    id: titleRow
    anchors.verticalCenter: parent.verticalCenter
    spacing: 0

    Label {
      text: root.title
      font.pixelSize: root.applet ? Theme.applet.titleSize : root.dialogLook ? Theme.dialog.titleSize : Theme.size.text
      font.weight: Theme.font.textMediumWeight
      color: root.dimmed ? Theme.color.off : Theme.color.fg
    }

    // superscript: its top on the title's top; decoration only
    Label {
      visible: root.kanji !== ""
      leftPadding: Theme.space.xs / 2
      text: root.kanji
      font.family: Theme.font.display
      font.weight: Theme.font.displayWeight
      font.pixelSize: root.applet ? Theme.applet.kanjiSize : root.dialogLook ? Theme.dialog.kanjiSize : Theme.panel.kanjiSize
      color: root.dimmed ? Theme.color.offMuted : Theme.color.fgSubtle
    }
  }

  Row {
    anchors.right: parent.right
    anchors.verticalCenter: parent.verticalCenter
    spacing: root.applet ? Theme.applet.headerGap : Theme.space.md

    // the panel's own header controls (e.g. "searching…", "Do not disturb")
    Row {
      id: extra
      anchors.verticalCenter: parent.verticalCenter
      spacing: root.applet ? Theme.applet.headerGap : Theme.space.md
    }

    PixelSwitch {
      id: toggle
      visible: root.switchVisible
      anchors.verticalCenter: parent.verticalCenter
      applet: root.applet
      checked: root.switchChecked
      onToggled: root.switchToggled()
    }
  }
}
