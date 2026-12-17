import QtQuick
import qs

// The only text item in the shell: every piece of text is a Label, never a bare Text.
// Defaults come from the Theme (font.text, size.text, color.fg); renderType follows
// the font.renderType token ("native" / "qt"), so all text changes live with it.
Text {
  renderType: Theme.font.renderType
  font.family: Theme.font.text
  font.weight: Theme.font.textWeight
  font.pixelSize: Theme.size.text
  color: Theme.color.fg
}
