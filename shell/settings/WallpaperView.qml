import QtQuick
import QtQuick.Dialogs
import Quickshell
import Quickshell.Io
import qs
import qs.components
import "../wallpaper/js/source.js" as Source

// The Appearance page's pictures (`view: "wallpaper"`), under the Wallpaper row: a grid of
// thumbnails from `nagi theme wallpaper --list --json`, the one in use with the stamp in its
// corner, its name under it ("Horizon · Ocean" for Nagi's, which come first; the default has
// a tag); the referenced folders; "Add image…" and "Add folder…" (the portal's pickers).
// A click (or Enter) on a picture runs `nagi theme wallpaper <file>`; the × of an entry of
// the user's list (Delete with the keyboard) runs `--remove`, which never deletes the file.
// A reference whose file is gone keeps its place, dashed and "Missing". The list shows at
// once; missing thumbnails are made by `nagi theme wallpaper thumbs` (ffmpeg, in
// ~/.cache/nagi), then the list is read again. Both are processes: the window never waits.
Column {
  id: root

  property var entries: []
  readonly property var pictures: root.entries.filter(e => !e.folder)
  readonly property var folders: root.entries.filter(e => e.folder)
  property bool loaded: false
  property bool _again: false
  property string _made: ""      // the list thumbnails were last made for

  readonly property string home: Quickshell.env("HOME")

  spacing: Theme.space.md

  function load() {
    if (listProc.running) root._again = true
    else listProc.running = true
  }

  function command(args) {
    SettingsState.hint = "nagi " + args.join(" ")
    SettingsState.run(args, () => root.load())
  }

  function choose(picture) {
    if (!picture.missing) root.command(["theme", "wallpaper", picture.path])
  }

  function remove(entry) {
    if (entry.removable) root.command(["theme", "wallpaper", "--remove", entry.path])
  }

  function add(url) {
    root.command(["theme", "wallpaper", "--add", Source.path(url)])
  }

  function short(path) {
    return path.indexOf(root.home + "/") === 0 ? "~" + path.slice(root.home.length) : path
  }

  Component.onCompleted: root.load()

  // a change made elsewhere (the Plain color button, a terminal)
  Connections {
    target: SettingsState
    function onChangesChanged() { root.load() }
  }
  Connections {
    target: Settings
    function onWallpaperChanged() { root.load() }
  }

  Process {
    id: listProc
    command: [SettingsState.nagi, "theme", "wallpaper", "--list", "--json"]
    stdout: StdioCollector { id: listOut }
    onExited: code => {
      if (code === 0) {
        try {
          const list = JSON.parse(listOut.text)
          // the same entries: the tiles stay (and the keyboard focus on them)
          if (JSON.stringify(list) !== JSON.stringify(root.entries)) root.entries = list
          root.loaded = true
          const missing = list.filter(p => !p.folder && !p.missing && !p.thumb).map(p => p.path).join("\n")
          if (missing && missing !== root._made && !thumbProc.running) {
            root._made = missing
            thumbProc.running = true
          }
        } catch (e) {
          console.warn("settings: wallpaper list: " + e.message)
        }
      }
      if (root._again) {
        root._again = false
        root.load()
      }
    }
  }

  Process {
    id: thumbProc
    command: [SettingsState.nagi, "theme", "wallpaper", "thumbs"]
    onExited: root.load()
  }

  Label {
    visible: root.loaded && root.entries.length === 0
    text: "No pictures yet: add an image or a folder."
    font.pixelSize: Theme.size.textSmall
    color: Theme.color.off
  }

  Flow {
    visible: root.pictures.length > 0
    width: parent.width
    spacing: Theme.settings.thumbGap

    Repeater {
      model: root.pictures
      Item {
        id: tile
        required property var modelData
        width: Theme.settings.thumbWidth
        height: Theme.settings.thumbHeight + Theme.space.xs + caption.implicitHeight
        activeFocusOnTab: true
        Keys.onReturnPressed: root.choose(tile.modelData)
        Keys.onEnterPressed: root.choose(tile.modelData)
        Keys.onSpacePressed: root.choose(tile.modelData)
        Keys.onDeletePressed: root.remove(tile.modelData)
        onActiveFocusChanged: if (activeFocus) SettingsState.hint = "nagi theme wallpaper " + tile.modelData.path

        Item {
          id: face
          width: parent.width
          height: Theme.settings.thumbHeight

          FocusRing { shown: tile.activeFocus || hover.hovered }

          Rectangle {
            anchors.fill: parent
            color: Theme.color.surface
            radius: Theme.radius.chip
          }

          DashedFrame {
            visible: tile.modelData.missing
            anchors.fill: parent
            color: Theme.color.off
            lineWidth: Theme.button.border
            dash: Theme.space.xs
          }

          Image {
            anchors.fill: parent
            source: Source.url(tile.modelData.thumb, "")
            fillMode: Image.PreserveAspectCrop
            asynchronous: true
          }

          // no thumbnail (yet, or the file is gone): its name
          Column {
            anchors.centerIn: parent
            width: parent.width - 2 * Theme.space.sm
            visible: !tile.modelData.thumb
            Label {
              width: parent.width
              horizontalAlignment: Text.AlignHCenter
              elide: Text.ElideMiddle
              text: tile.modelData.name
              font.pixelSize: Theme.size.textSmall
              color: Theme.color.off
            }
            Label {
              visible: tile.modelData.missing
              width: parent.width
              horizontalAlignment: Text.AlignHCenter
              text: "Missing"
              font.pixelSize: Theme.size.textSmall
              color: Theme.color.warning
            }
          }

          StampMark {
            visible: tile.modelData.current
            anchors.right: parent.right
            anchors.top: parent.top
            anchors.margins: Theme.space.sm
          }

          HoverHandler { id: hover }

          MouseArea {
            anchors.fill: parent
            cursorShape: tile.modelData.missing ? Qt.ArrowCursor : Qt.PointingHandCursor
            onClicked: root.choose(tile.modelData)
          }

          // out of the list: on a backing, to be seen over any picture
          Rectangle {
            visible: tile.modelData.removable && (tile.modelData.missing || tile.activeFocus || hover.hovered)
            anchors.left: parent.left
            anchors.top: parent.top
            anchors.margins: Theme.space.xs
            width: Theme.size.icon + 2 * Theme.space.xs
            height: width
            radius: Theme.radius.chip
            color: Theme.color.surfaceAlt

            IconButton {
              anchors.centerIn: parent
              icon: "close"
              onClicked: root.remove(tile.modelData)
            }
          }

          Rectangle {
            visible: tile.modelData.default
            anchors.left: parent.left
            anchors.bottom: parent.bottom
            anchors.margins: Theme.space.xs
            width: tag.implicitWidth + 2 * Theme.space.xs
            height: tag.implicitHeight
            radius: Theme.radius.chip
            color: Theme.color.surfaceAlt

            Label {
              id: tag
              anchors.centerIn: parent
              text: "Default"
              font.pixelSize: Theme.size.textSmall
              color: Theme.color.fgMuted
            }
          }
        }

        Label {
          id: caption
          anchors.top: face.bottom
          anchors.topMargin: Theme.space.xs
          width: parent.width
          horizontalAlignment: Text.AlignHCenter
          elide: Text.ElideMiddle
          text: tile.modelData.name
          font.pixelSize: Theme.size.textSmall
          color: tile.modelData.current ? Theme.color.fg : Theme.color.fgSubtle
        }
      }
    }
  }

  // the referenced folders
  Column {
    visible: root.folders.length > 0
    width: parent.width
    spacing: Theme.space.xs

    Repeater {
      model: root.folders
      Item {
        id: line
        required property var modelData
        width: parent.width
        height: Theme.button.height
        activeFocusOnTab: true
        Keys.onDeletePressed: root.remove(line.modelData)
        onActiveFocusChanged: if (activeFocus) SettingsState.hint = "nagi theme wallpaper --remove " + line.modelData.path

        FocusRing { shown: line.activeFocus }

        Icon {
          id: folderIcon
          anchors.verticalCenter: parent.verticalCenter
          name: "folder"
          color: Theme.color.fgSubtle
        }

        Label {
          anchors.left: folderIcon.right
          anchors.leftMargin: Theme.space.sm
          anchors.right: gone.left
          anchors.rightMargin: Theme.space.sm
          anchors.verticalCenter: parent.verticalCenter
          elide: Text.ElideMiddle
          text: root.short(line.modelData.path)
          font.pixelSize: Theme.size.textSmall
          color: line.modelData.missing ? Theme.color.off : Theme.color.fgMuted
        }

        Label {
          id: gone
          anchors.right: out.left
          anchors.rightMargin: Theme.space.md
          anchors.verticalCenter: parent.verticalCenter
          text: line.modelData.missing ? "Missing" : ""
          font.pixelSize: Theme.size.textSmall
          color: Theme.color.warning
        }

        IconButton {
          id: out
          anchors.right: parent.right
          icon: "close"
          onClicked: root.remove(line.modelData)
        }
      }
    }
  }

  Row {
    spacing: Theme.space.sm

    Button {
      id: addImage
      text: "Add image…"
      focused: addImage.activeFocus
      activeFocusOnTab: true
      onClicked: imageDialog.open()
      Keys.onSpacePressed: imageDialog.open()
      Keys.onReturnPressed: imageDialog.open()
      Keys.onEnterPressed: imageDialog.open()
    }

    Button {
      id: addFolder
      text: "Add folder…"
      focused: addFolder.activeFocus
      activeFocusOnTab: true
      onClicked: folderDialog.open()
      Keys.onSpacePressed: folderDialog.open()
      Keys.onReturnPressed: folderDialog.open()
      Keys.onEnterPressed: folderDialog.open()
    }
  }

  FileDialog {
    id: imageDialog
    title: "Add image"
    nameFilters: ["Images (*.png *.jpg *.jpeg *.webp *.PNG *.JPG *.JPEG *.WEBP)"]
    onAccepted: root.add(selectedFile)
  }

  FolderDialog {
    id: folderDialog
    title: "Add folder"
    onAccepted: root.add(selectedFolder)
  }
}
