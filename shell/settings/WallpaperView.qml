import QtQuick
import QtQuick.Dialogs
import Quickshell
import Quickshell.Io
import qs
import qs.components
import "../wallpaper/js/source.js" as Source
import "js/nav.js" as Nav

// The Appearance page's Wallpaper section (`view: "wallpaper"`): its row (the picture in use, its
// name, "Add image…" and "Add folder…", the portal's pickers); under it a grid: Theme default
// (`nagi theme wallpaper default`: the theme's own picture, which follows the theme), Plain
// color (`none`), then the pictures of `nagi theme wallpaper --list --json`. The choice in use
// has the stamp in its corner; names under them ("Horizon · Ocean" for Nagi's, which come
// first; the theme's has a tag). Last, the referenced folders.
// A click (or Enter) on a picture runs `nagi theme wallpaper <file>`; the × of an entry of
// the user's list (Delete with the keyboard) runs `--remove`, which never deletes the file.
// A reference whose file is gone keeps its place, dashed and "Missing". The list shows at
// once; missing thumbnails are made by `nagi theme wallpaper thumbs` (ffmpeg, in
// ~/.cache/nagi), then the list is read again. Both are processes: the window never waits.
Column {
  id: root

  property var entries: []
  readonly property var pictures: root.entries.filter(e => !e.folder)
  // the picture in use, and the theme's own
  readonly property var used: root.pictures.find(p => p.current) || null
  readonly property var standard: root.pictures.find(p => p.default) || null
  readonly property bool chosen: Settings.wallpaperChosen
  readonly property bool plain: root.chosen && Settings.wallpaper === ""
  // the two choices that are no picture of the list (`word`: what the command takes)
  readonly property var tiles: [
    { word: "default", name: "Theme default", thumb: root.standard ? root.standard.thumb : "" },
    { word: "none", name: "Plain color", thumb: "" }
  ].map(t => Object.assign({ path: "", missing: false, removable: false, default: false }, t)).concat(root.pictures)

  // the section's rows drawn here (SettingsSection): the Wallpaper row
  property var rows: []
  signal reveal(Item item)

  // the command's word for a tile, and whether it is the choice in use
  function wordOf(tile) { return tile.word || tile.path }
  function inUse(tile) {
    return tile.word === "default" ? !root.chosen : tile.word === "none" ? root.plain : root.chosen && tile.current
  }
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
    if (!picture.missing) root.command(["theme", "wallpaper", root.wordOf(picture)])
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

  Repeater {
    model: root.rows
    SettingsRow {
      required property var modelData
      width: root.width
      row: modelData
      onReveal: item => root.reveal(item)
      // " ": the line is there before the list is read
      ownDetail: root.plain ? "Plain color"
        : !root.used ? " " : root.used.name + (root.chosen ? "" : " · Theme default") + (root.used.missing ? " · Missing" : "")
      lead: Rectangle {
        implicitWidth: Theme.settings.leadWidth
        implicitHeight: Theme.settings.leadHeight
        color: Theme.color.bg
        border.width: root.plain ? Theme.button.border : 0
        border.color: Theme.color.border
        Image {
          anchors.fill: parent
          visible: !root.plain
          source: root.used ? Source.url(root.used.thumb, "") : ""
          fillMode: Image.PreserveAspectCrop
          asynchronous: true
        }
      }
      own: Row {
        spacing: Theme.settings.leadGap
        SettingsButton {
          text: "Add image…"
          tab: true
          onClicked: imageDialog.open()
        }
        SettingsButton {
          text: "Add folder…"
          tab: true
          onClicked: folderDialog.open()
        }
      }
    }
  }

  Flow {
    id: grid
    visible: root.loaded
    // in a large window the thumbnails grow a little: each row ends where the column does
    readonly property var size: Nav.tileSize(width, Theme.settings.columnWidth, Theme.settings.thumbWidth, Theme.settings.thumbHeight, Theme.settings.thumbGap)
    width: parent.width
    spacing: Theme.settings.thumbGap

    Repeater {
      // by number: another choice or theme changes what a tile shows, not the tiles (nor the focus)
      model: root.tiles.length
      Item {
        id: tile
        required property int index
        readonly property var modelData: root.tiles[index] || root.tiles[0]
        width: grid.size.width + (index % grid.size.perRow < grid.size.rest ? 1 : 0)
        height: grid.size.height + Theme.space.xs + caption.implicitHeight
        activeFocusOnTab: true
        Keys.onReturnPressed: root.choose(tile.modelData)
        Keys.onEnterPressed: root.choose(tile.modelData)
        Keys.onSpacePressed: root.choose(tile.modelData)
        Keys.onDeletePressed: root.remove(tile.modelData)
        readonly property bool here: root.inUse(tile.modelData)
        onActiveFocusChanged: {
          if (!activeFocus) return
          SettingsState.hint = "nagi theme wallpaper " + root.wordOf(tile.modelData)
          root.reveal(tile)
        }

        Item {
          id: face
          width: parent.width
          height: grid.size.height

          FocusRing { shown: tile.activeFocus || hover.hovered }

          Rectangle {
            anchors.fill: parent
            // the plain color is the theme's background, framed to be seen on the page
            color: tile.modelData.word === "none" ? Theme.color.bg : Theme.color.surface
            border.width: tile.modelData.word === "none" ? Theme.button.border : 0
            border.color: Theme.color.border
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
            visible: !tile.modelData.thumb && !tile.modelData.word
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
            visible: tile.here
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
          color: tile.here ? Theme.color.fgStrong : Theme.color.fgMuted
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
        onActiveFocusChanged: {
          if (!activeFocus) return
          SettingsState.hint = "nagi theme wallpaper --remove " + line.modelData.path
          root.reveal(line)
        }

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
