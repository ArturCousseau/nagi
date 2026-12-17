import QtQuick
import qs.components

// Example panel, part of the `nagi applet new` template. AppletPanel brings the contract's
// five properties, the header (title, kanji, switch) and the footer.
AppletPanel {
  id: root

  title: "Example"
  switchVisible: false
  // a Settings page id here shows the footer link to it
  footerVisible: false

  Label {
    text: root.backendData && root.backendData.cpu !== undefined ? "cpu " + root.backendData.cpu + "%" : "–"
    color: root.theme.color.fgSubtle
  }
}
