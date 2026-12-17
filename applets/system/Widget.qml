import QtQuick
import qs.components

// The Nagi symbol (branding/symbol.svg) at the bar's left edge. The bar draws this applet itself ("fixed" in the manifest),
// before the first divider; a click opens the system panel.
AppletWidget {
  id: root

  implicitWidth: mark.implicitWidth
  implicitHeight: mark.implicitHeight

  NagiSymbol {
    id: mark
    size: root.theme.size.symbol
    color: root.theme.color.fg
  }
}
