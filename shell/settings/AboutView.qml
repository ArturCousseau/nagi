import QtQuick
import qs
import qs.components

// The top of the About page (`view: "about"`): the Nagi symbol, the name, then its section's rows
// (version, commit, license) in a line, centred (layout.settings akane: across the whole page).
Column {
  id: root

  property var rows: []
  readonly property bool akane: Theme.layout.settings === "akane"

  function textOf(id) {
    const row = root.rows.find(r => r.id === id)
    const v = row ? SettingsState.valueOf(row) : null
    return v === null ? "" : (id === "version" ? "v" : "") + v
  }

  topPadding: Theme.settings.heroTop
  bottomPadding: Theme.settings.heroBottom

  Column {
    x: root.akane ? Theme.settings.contentPaddingX - SettingsState.column.x : 0
    width: root.akane ? SettingsState.pageWidth - 2 * Theme.settings.contentPaddingX : parent.width
    spacing: Theme.settings.heroGap

    NagiSymbol {
      anchors.horizontalCenter: parent.horizontalCenter
      size: Theme.settings.heroSymbol
      color: Theme.color.fgStrong
    }

    ValueText {
      anchors.horizontalCenter: parent.horizontalCenter
      text: "Nagi"
      pixelSize: Theme.settings.heroSize
    }

    Label {
      anchors.horizontalCenter: parent.horizontalCenter
      // its place is kept while the values are read
      text: ["version", "commit", "license"].map(root.textOf).filter(s => s !== "").join(root.akane ? ", " : " · ") || " "
      font.pixelSize: Theme.settings.controlSize
      color: root.akane ? Theme.color.off : Theme.color.fgSubtle
    }
  }
}
