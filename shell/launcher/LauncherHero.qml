import QtQuick
import qs
import qs.components

// A hero row (an item's `hero`: Math's answer): the question's value at the left, the answer
// at the right, each big in the display font (LauncherHeroSide: smaller when long, never over the other), an arrow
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
    x: Theme.launcher.heroInset
    width: parent.width - 2 * x
    height: root.boxHeight
    color: Theme.color.bg

    Rectangle {
      visible: root.two
      anchors.horizontalCenter: parent.horizontalCenter
      width: Launcher.line
      height: parent.height
      color: Theme.color.barLine
    }

    Rectangle {
      visible: root.two
      anchors.centerIn: parent
      width: Theme.launcher.heroArrowSize + 2 * Theme.launcher.paddingX
      height: Theme.launcher.heroArrowSize + Theme.launcher.paddingX
      color: Theme.color.bg
    }

    Icon {
      visible: root.two
      anchors.centerIn: parent
      size: Theme.launcher.heroArrowSize
      name: "arrow-right"
      color: Theme.color.fgSubtle
    }

    Repeater {
      model: root.hero ? (root.two ? [root.hero.from, root.hero.to] : [root.hero.to]) : []

      LauncherHeroSide {
        id: half
        required property var modelData
        required property int index
        // clear of the box's edge and of the arrow in the middle
        readonly property real inset: Theme.launcher.paddingX + (root.two ? Theme.launcher.heroArrowSize / 2 : 0)
        x: (root.two ? half.index * box.width / 2 : 0) + inset
        width: (root.two ? box.width / 2 : box.width) - 2 * inset
        anchors.verticalCenter: parent ? parent.verticalCenter : undefined
        room: box.height - 2 * Theme.launcher.sectionTop
        side: half.modelData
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
    color: Theme.color.launcherNote
  }
}
