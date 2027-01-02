pragma ComponentBehavior: Bound
import QtQuick
import Quickshell
import qs.components
import qs.dialogs
import "js/data.js" as GitHub

// GitHub panel (36a, 67a).
//   header: "GitHub" 版, "3 unread · 1 review"
//   "review requested" (age), "unread" ("repo · reason", "18:42" / "yesterday", ✓ marks it
//     read), "my pull requests" ("draft" / "checks ✓"), "assigned issues" (age). Five rows
//     each, then "N more on GitHub"; a query that failed says so in its own section. A click
//     opens the page in the browser, and marks a notification read
//   footer: "Mark all read" (asks first) · "Open on GitHub"
AppletPanel {
  id: root

  readonly property bool known: backendData !== null
  readonly property bool down: known && backendData.error !== undefined
  // the queries without an answer; none of them answered: the note on top says it once
  readonly property var errors: known && !down ? backendData.errors : ({})
  readonly property var review: known ? backendData.review : []
  readonly property var notes: known ? backendData.notifications : []
  readonly property var mine: known ? backendData.mine : []
  readonly property var issues: known ? backendData.issues : []
  readonly property bool empty: review.length + notes.length + mine.length + issues.length === 0
                                && Object.keys(errors).length === 0

  title: "GitHub"
  kanji: "版"
  switchVisible: false
  externalLabel: "Open on GitHub"
  onExternalClicked: actions.launch(["open", "https://github.com/notifications"])

  function readAll() {
    // only what this reading reached; the dialog may outlive the panel, so its answer runs
    // the command on its own
    const cmd = [actions.nagi, "github", "read-all", "--before", root.backendData.until]
    const err = Dialogs.ask({
      title: "Mark all as read?",
      button: "Mark all read",
      destructive: false,
      detail: "Every unread notification of your account, also the ones not in this list. It can't be undone."
    }, () => {
      console.info("github: nagi " + cmd.slice(1).join(" "))
      Quickshell.execDetached(cmd)
    })
    if (err) console.warn("github: " + err)
  }

  NagiAction { id: actions; name: "github" }

  headerContent: Label {
    text: GitHub.summary(root.notes.length, root.review.length)
    font.pixelSize: root.theme.applet.metaSize
    color: root.theme.color.fgSubtle
  }

  PanelNote {
    text: !root.known ? "reading…" : root.down ? root.backendData.error : root.empty ? "nothing waiting for you" : ""
    error: root.down
  }

  PanelList {
    visible: !root.empty

    Group {
      id: reviewGroup
      kind: "review"
      label: "review requested"
      list: root.review.map(p => root.numbered(p, GitHub.age(p.updatedAt, Date.now())))
    }
    Group {
      id: notesGroup
      kind: "notifications"
      label: "unread"
      divider: reviewGroup.visible
      list: root.notes.map(n => ({ key: n.id, thread: n.id, title: n.title, url: n.url,
        sub: [n.repo, GitHub.reasonText(n.reason)].filter(s => s).join(" · "), meta: GitHub.when(n.updatedAt, Date.now()) }))
    }
    Group {
      id: mineGroup
      kind: "mine"
      label: "my pull requests"
      divider: reviewGroup.visible || notesGroup.visible
      list: root.mine.map(p => Object.assign(root.numbered(p, GitHub.prMeta(p)), { failed: !p.draft && p.checks === "fail" }))
    }
    Group {
      kind: "issues"
      label: "assigned issues"
      divider: reviewGroup.visible || notesGroup.visible || mineGroup.visible
      list: root.issues.map(p => root.numbered(p, GitHub.age(p.updatedAt, Date.now())))
    }
  }

  // a pull request or an issue as a row
  function numbered(p, meta) {
    return { key: p.url, title: p.title, sub: p.repo + " #" + p.number, url: p.url, meta: meta }
  }

  footerContent: FooterLink {
    visible: root.known && root.backendData.until !== ""
    text: "Mark all read"
    onClicked: root.readAll()
  }

  component Group: PanelSection {
    id: group

    property string kind: ""
    property var list: []
    readonly property string error: root.errors[kind] || ""

    visible: list.length > 0 || error !== ""

    PanelNote {
      text: group.error
      error: true
      maximumLineCount: 2
      elide: Text.ElideRight
    }

    Repeater {
      model: ScriptModel { values: group.list.slice(0, GitHub.ROWS); objectProp: "key" }

      PanelItem {
        id: item
        required property var modelData
        readonly property bool notification: modelData.thread !== undefined
        readonly property bool marking: mark.working("read")
        // marked, and the next reading has yet to say so
        property bool marked: false

        onMarkingChanged: if (!marking) marked = !mark.failed("read")

        text: modelData.title
        centered: true
        meta: modelData.meta
        metaColor: modelData.failed ? root.theme.color.dangerText : root.theme.color.off
        onClicked: {
          actions.launch(["open", modelData.url])
          // on its own too: the panel may close, and another row may be marking
          if (notification) actions.launch(["github", "read", modelData.thread])
        }

        below: Label {
          width: parent.width
          elide: Text.ElideRight
          text: item.marked ? "marking…" : mark.text("read") || item.modelData.sub
          font.pixelSize: root.theme.applet.metaSize
          color: mark.failed("read") ? root.theme.color.warning : root.theme.color.off
        }

        Connections {
          target: root
          function onBackendDataChanged() { item.marked = false }
        }

        // one for each row: two ✓ in a row both count
        NagiAction { id: mark; name: "github" }

        IconButton {
          visible: item.notification
          icon: "check"
          onClicked: if (!item.marked) mark.run("read", ["github", "read", item.modelData.thread], "marking…")
        }
      }
    }

    FooterLink {
      visible: text !== ""
      text: GitHub.more(group.list.length)
      onClicked: actions.launch(["open", GitHub.PAGES[group.kind]])
    }
  }
}
