import QtQuick
import qs
import qs.components

// A network's signal, as the bar's Wi-Fi panel draws it: the whole wifi icon in
// color.border, the arcs of its strength (`level`: "wifi", "wifi-2", "wifi-1"; "": out of
// range: none, the empty icon alone, so the column is never a hole, 47a) on top in `color`.
Item {
  id: root

  property string level: ""
  property color color: Theme.color.fgSubtle

  implicitWidth: Theme.size.icon
  implicitHeight: Theme.size.icon

  Icon {
    name: "wifi"
    color: Theme.color.border
  }

  Icon {
    visible: root.level !== ""
    name: root.level || "wifi"
    color: root.color
  }
}
