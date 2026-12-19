import QtQuick
import qs
import qs.components

// A hero row (an item's `hero`: Math's answer): the question's value at the left, the answer
// at the right, each big in the display font with its small label under it, an arrow
// between and a line down the middle; the note ("Updated 1 min ago") under both. One value
// alone (no `from`) is centred. The row is selected like any other (↵ runs its first action).
Item {
  id: root

  property var hero: null          // items.js hero(): { from, to, note }
  readonly property bool two: hero !== null && hero.from !== null

  readonly property real boxHeight: Theme.launcher.heroHeight
  height: boxHeight + (note.visible ? note.implicitHeight + Theme.launcher.sectionTop + Theme.launcher.sectionBottom : 0)

  Rectangle {
    id: box
    width: parent.width
    height: root.boxHeight
    color: Theme.color.bg

    Rectangle {
      visible: root.two
      anchors.horizontalCenter: parent.horizontalCenter
      width: Theme.launcher.border
      height: parent.height
      color: Theme.color.line
    }

    Rectangle {
      visible: root.two
      anchors.centerIn: parent
      width: Theme.launcher.heroArrowSize + 2 * Theme.launcher.paddingX
      height: Theme.launcher.heroArrowSize + Theme.launcher.paddingX
      color: Theme.color.bg
    }

    LauncherIcon {
      visible: root.two
      anchors.centerIn: parent
      size: Theme.launcher.heroArrowSize
      glyph: Theme.launcher.heroArrowSize
      icon: ({ kind: "glyph", name: "arrow-right" })
    }

    Repeater {
      model: root.hero ? (root.two ? [root.hero.from, root.hero.to] : [root.hero.to]) : []

      Column {
        id: side
        required property var modelData
        required property int index
        x: root.two ? side.index * box.width / 2 : 0
        width: root.two ? box.width / 2 : box.width
        anchors.verticalCenter: parent.verticalCenter
        spacing: Theme.launcher.titleGap

        Row {
          anchors.horizontalCenter: parent.horizontalCenter
          spacing: Theme.launcher.iconGap
          // a currency in front of its value ("R$ 114,04") when the answer says so
          layoutDirection: side.modelData.unitFirst ? Qt.RightToLeft : Qt.LeftToRight

          Label {
            text: side.modelData.value
            textFormat: Text.PlainText
            elide: Text.ElideRight
            width: Math.min(implicitWidth, side.width - 2 * Theme.launcher.paddingX - (unit.visible ? unit.implicitWidth + Theme.launcher.iconGap : 0))
            font.family: Theme.font.display
            font.weight: Theme.font.displayWeight
            font.pixelSize: Theme.launcher.heroSize
            color: Theme.color.fgStrong
          }

          Label {
            id: unit
            visible: side.modelData.unit !== ""
            text: side.modelData.unit
            textFormat: Text.PlainText
            font.family: Theme.font.display
            font.weight: Theme.font.displayWeight
            font.pixelSize: Theme.launcher.heroSize
            color: Theme.color.fgMuted
          }
        }

        Label {
          anchors.horizontalCenter: parent.horizontalCenter
          visible: side.modelData.label !== ""
          text: side.modelData.label
          textFormat: Text.PlainText
          font.pixelSize: Theme.launcher.heroLabelSize
          color: Theme.color.off
        }
      }
    }
  }

  Label {
    id: note
    visible: root.hero !== null && root.hero.note !== ""
    x: Theme.launcher.paddingX
    y: box.height + Theme.launcher.sectionTop
    width: parent.width - 2 * Theme.launcher.paddingX
    text: root.hero ? root.hero.note : ""
    textFormat: Text.PlainText
    elide: Text.ElideRight
    font.pixelSize: Theme.launcher.heroNoteSize
    color: Theme.color.off
  }
}
