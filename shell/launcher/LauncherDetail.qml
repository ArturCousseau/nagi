pragma ComponentBehavior: Bound
import QtQuick
import qs
import qs.components

// An item's detail (the side panel of a command with `detail`, or a detail command's whole
// view): a text (mono when it says so) or a picture in a frame, then "Information" and its
// rows (label at the left, value at the right, a line under each).
Item {
  id: root

  property var detail: null       // items.js detail(): { text, mono, image, metadata }

  readonly property bool hasBox: detail !== null && (detail.text !== "" || detail.image !== "")

  Flickable {
    anchors.fill: parent
    anchors.leftMargin: Theme.launcher.detailPaddingX
    anchors.rightMargin: Theme.launcher.detailPaddingX
    contentHeight: column.height + 2 * Theme.launcher.sectionTop
    clip: true
    boundsBehavior: Flickable.StopAtBounds

    Column {
      id: column
      y: Launcher.px(Theme.launcher.sectionTop)
      width: parent.width
      spacing: Launcher.px(Theme.launcher.sectionTop)

      Rectangle {
        visible: root.hasBox
        width: parent.width
        height: Launcher.px(Theme.launcher.detailPreviewHeight)
        color: Theme.color.bg
        border.width: Launcher.line
        border.color: Theme.color.barLine
        clip: true

        Label {
          anchors.fill: parent
          anchors.margins: Theme.launcher.paddingX
          visible: root.detail !== null && root.detail.image === ""
          text: root.detail ? root.detail.text : ""
          textFormat: Text.PlainText
          wrapMode: Text.Wrap
          elide: Text.ElideRight
          font.family: root.detail && root.detail.mono ? Theme.font.monoSmall : Theme.font.text
          font.pixelSize: Theme.launcher.detailTextSize
          color: Theme.color.fg
        }

        Image {
          anchors.fill: parent
          anchors.margins: Launcher.line
          visible: root.detail !== null && root.detail.image !== ""
          source: root.detail && root.detail.image !== "" ? "file://" + root.detail.image : ""
          fillMode: Image.PreserveAspectFit
          asynchronous: true
          sourceSize.width: Math.round(width * 2)
        }
      }

      Label {
        visible: root.detail !== null && root.detail.metadata.length > 0
        text: "Information"
        font.pixelSize: Theme.launcher.sectionSize
        color: Theme.color.launcherNote
      }

      Column {
        width: parent.width
        Repeater {
          model: root.detail ? root.detail.metadata : []

          Item {
            id: meta
            required property var modelData
            width: column.width
            height: Launcher.px(Theme.launcher.detailRowHeight)

            Label {
              anchors.verticalCenter: parent.verticalCenter
              text: meta.modelData.label
              textFormat: Text.PlainText
              font.pixelSize: Theme.launcher.detailTextSize
              color: Theme.color.launcherNote
            }

            Label {
              anchors.right: parent.right
              anchors.verticalCenter: parent.verticalCenter
              width: Math.min(implicitWidth, parent.width * 0.65)
              horizontalAlignment: Text.AlignRight
              elide: Text.ElideLeft
              text: meta.modelData.value
              textFormat: Text.PlainText
              font.pixelSize: Theme.launcher.detailTextSize
              color: Theme.color.fg
            }

            Rectangle {
              anchors.bottom: parent.bottom
              width: parent.width
              height: Launcher.line
              color: Theme.color.barLine
            }
          }
        }
      }
    }
  }
}
