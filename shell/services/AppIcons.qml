pragma Singleton
import QtQuick
import Quickshell

// An app's icon from the icon theme (the Qt platform theme's, theme.md): one resolver for
// the dock and the launcher. A name, an absolute path or an url → an url; a name the theme
// lacks → the generic app icon, so there is never an empty square.
Singleton {
  function url(name) {
    if (!name) return Quickshell.iconPath("application-x-executable", true)
    if (name.startsWith("/")) return "file://" + name
    if (name.indexOf("://") >= 0) return name
    return Quickshell.iconPath(name, "application-x-executable")
  }
}
