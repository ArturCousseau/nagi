import QtQuick
import qs

// The face of an icon's tile (the launcher's icons, Settings' sidebar in layout akane): a
// vertical gradient tileTop → tileBottom, `radius` corners and a light top edge (sheen).
Rectangle {
  id: root

  gradient: Gradient {
    GradientStop { position: 0; color: Theme.color.tileTop }
    GradientStop { position: 1; color: Theme.color.tileBottom }
  }

  Rectangle {
    x: root.radius
    width: parent.width - 2 * root.radius
    height: Theme.launcher.border
    color: Theme.color.sheen
  }
}
