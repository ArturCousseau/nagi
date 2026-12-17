pragma ComponentBehavior: Bound
import QtQuick
import qs.components
import "js/data.js" as GitHub

// GitHub panel (36a).
//   header: "GitHub" 版
//   "review requested" (age), "my pull requests" ("draft" / "checks ✓"), "notifications"
//     (the stamp on unread ones, "18:42" / "yesterday"); "repo #41" under each name. A
//     click opens the page in the browser
//   footer: "Mark all read" · "Open on GitHub"
AppletPanel {
  id: root

  readonly property bool known: backendData !== null
  readonly property var review: known ? backendData.review : []
  readonly property var mine: known ? backendData.mine : []
  readonly property var notes: known ? backendData.notifications : []
  readonly property int count: review.length + mine.length + notes.length

  title: "GitHub"
  kanji: "版"
  switchVisible: false
  externalLabel: "Open on GitHub"
  onExternalClicked: actions.launch(["open", "https://github.com/notifications"])

  NagiAction { id: actions; name: "github" }

  PanelNote {
    text: actions.text("read") || (!root.known ? "reading…" : root.backendData.error ? root.backendData.error
        : root.count === 0 ? "nothing waiting for you" : "")
    error: actions.failed("read") || (root.known && root.backendData.error !== undefined)
    bottomPadding: visible && root.count > 0 ? root.theme.applet.itemGap : 0
  }

  PanelList {
    visible: root.count > 0

    Group {
      label: "review requested"
      list: root.review.map(p => ({ title: p.title, sub: p.repo + " #" + p.number, url: p.url, meta: GitHub.age(p.updatedAt, Date.now()), unread: false }))
    }
    Group {
      label: "my pull requests"
      divider: root.review.length > 0
      list: root.mine.map(p => ({ title: p.title, sub: p.repo + " #" + p.number, url: p.url, meta: GitHub.prMeta(p), unread: false }))
    }
    Group {
      label: "notifications"
      divider: root.review.length + root.mine.length > 0
      list: root.notes.map(n => ({ title: n.title, sub: n.repo + (n.kind ? " · " + n.kind : ""), url: n.url, meta: GitHub.when(n.updatedAt, Date.now()), unread: n.unread }))
    }
  }

  footerContent: FooterLink {
    visible: root.known && root.backendData.unread > 0
    text: "Mark all read"
    onClicked: actions.run("read", ["github", "read-all"], "marking…")
  }

  component Group: PanelSection {
    id: group

    property var list: []

    visible: list.length > 0

    Repeater {
      model: group.list

      PanelItem {
        id: item
        required property var modelData

        text: modelData.title
        chosen: modelData.unread
        centered: true
        meta: modelData.meta
        onClicked: actions.launch(["open", modelData.url])

        below: Label {
          width: parent.width
          elide: Text.ElideRight
          text: item.modelData.sub
          font.pixelSize: root.theme.applet.metaSize
          color: root.theme.color.off
        }
      }
    }
  }
}
