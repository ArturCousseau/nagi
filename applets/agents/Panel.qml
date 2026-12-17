pragma ComponentBehavior: Bound
import QtQuick
import qs.components
import "js/data.js" as Agents

// Agents panel (36a): only what the local files say (docs/agents/extra-applets.md), no limits.
//   header: "Agents" 機
//   "active": "Claude Code · nagi", the stamp while it works, how long it has been open;
//     under it the session's title · model
//   "today": per agent, tokens (input + output + cache writes) on the right; under it the
//     sessions and the tokens read from the cache
//   no footer
AppletPanel {
  id: root

  readonly property bool known: backendData !== null
  readonly property var sessions: known ? backendData.sessions : []

  title: "Agents"
  kanji: "機"
  switchVisible: false
  footerVisible: false

  PanelNote { text: root.known ? "" : "reading…" }

  PanelList {
    visible: root.known

    PanelSection {
      label: "active"

      PanelNote { text: root.sessions.length === 0 ? "no open sessions" : "" }

      Repeater {
        model: root.sessions

        PanelItem {
          id: item
          required property var modelData

          text: modelData.agent + " · " + modelData.project
          chosen: modelData.busy
          clickable: false
          centered: true
          meta: modelData.startedAt > 0 ? Agents.duration(modelData.startedAt, Date.now()) : ""

          below: Label {
            width: parent.width
            elide: Text.ElideRight
            text: [item.modelData.title, item.modelData.model, item.modelData.busy ? "" : "idle"].filter(s => s).join(" · ")
            visible: text !== ""
            font.pixelSize: root.theme.applet.metaSize
            color: root.theme.color.off
          }
        }
      }
    }

    PanelSection {
      visible: root.known && root.backendData.today.length > 0
      divider: true
      label: "today"

      Repeater {
        model: root.known ? root.backendData.today : []

        PanelItem {
          id: day
          required property var modelData

          text: modelData.agent
          clickable: false
          meta: Agents.count(modelData.tokens) + " tokens"

          below: Label {
            width: parent.width
            text: day.modelData.sessions + (day.modelData.sessions === 1 ? " session" : " sessions")
                  + " · " + Agents.count(day.modelData.cacheRead) + " read from cache"
            font.pixelSize: root.theme.applet.metaSize
            color: root.theme.color.off
          }
        }
      }
    }
  }
}
