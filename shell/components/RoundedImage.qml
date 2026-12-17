import QtQuick
import QtQuick.Effects
import qs

// An image cut to rounded corners (`radius`, logical px): the dock's minimized tiles and
// their preview. A plain Image with clip keeps square corners, so the image is drawn
// through a MultiEffect mask (a rounded rectangle). `ready`: the image has loaded.
Item {
  id: root

  property url source: ""
  property real radius: 0
  property int fillMode: Image.PreserveAspectCrop
  property int verticalAlignment: Image.AlignVCenter
  readonly property bool ready: image.status === Image.Ready

  Image {
    id: image
    anchors.fill: parent
    visible: false
    source: root.source
    fillMode: root.fillMode
    verticalAlignment: root.verticalAlignment
    asynchronous: true
    cache: false
  }

  Item {
    id: mask
    anchors.fill: parent
    visible: false
    layer.enabled: true

    Rectangle {
      anchors.fill: parent
      radius: root.radius
      color: Theme.color.fg   // only its alpha counts
    }
  }

  MultiEffect {
    anchors.fill: parent
    visible: root.ready
    source: image
    maskEnabled: true
    maskSource: mask
    // smooth edges on the curve
    maskThresholdMin: 0.5
    maskSpreadAtMin: 1.0
  }
}
