pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Hyprland
import qs
import "js/senders.js" as S

// Where a click on a notification goes (Notifications.activate; 58b). The app is the one the
// notification names (js/senders.js: whole names only; no certainty, nothing happens here).
//   senderOf(entry)  { app, webs } or null. app: its DesktopEntry; webs: the web apps of the site a
//                    browser's notification is about
//   go(sender)       no action to invoke: its last used window, or the app is opened
//   expect(sender)   right before its `default` action is invoked: for motion.notificationWait the window
//                    the app opens or asks attention for gets the focus (Hyprland only marks it urgent:
//                    misc.focus_on_activate stays off, so only a click brings a window to the front);
//                    none: the last used one. Another window or workspace taken meanwhile ends it
// Both take `pointer`, true for a click of the mouse: a pointer that isn't over the window goes to it,
// or follow_mouse would give the focus to what is under the pointer at its next motion (js/windows.js
// followLua). For an app the click opens and for the command, it stays.
// In front already: it stays where it is. Log lines start with "notification click:".
Singleton {
  id: root

  readonly property bool ready: true
  readonly property var own: ["nagi-settings"]

  // address → when it asked for attention (a counter); gone once it has the focus
  property var _asked: ({})
  property int _tick: 0
  // while waiting for the app: { sender, front (the window in front at the click), start (the one in
  // front since: another means the person moved on), workspace }
  property var _wait: null
  property bool _pointer: false

  function senderOf(entry) {
    const list = DesktopEntries.applications.values.map(d => ({ id: d.id, startupClass: d.startupClass, name: d.name,
      exec: d.execString, terminal: d.runInTerminal, categories: d.categories }))
    const app = S.appOf(list, entry.desktopEntry, entry.appName, root.own)
    if (!app) return null
    return { app: DesktopEntries.byId(app.id), webs: S.webAppsOf(list, app, entry.body).map(w => DesktopEntries.byId(w.id)) }
  }

  function _windows(sender) {
    const webs = [].concat(...sender.webs.map(d => AppWindows.of(d)))
    return (webs.length > 0 ? webs : AppWindows.of(sender.app)).map(w => ({ address: w.address, focusedAt: w.focusedAt, asked: root._asked[w.address] || 0 }))
  }

  // the window in front. A panel open over it may leave none active
  function _front() {
    const last = Windows.mru[0]
    return Windows.activeAddress || (last && last.workspaceId === Windows.currentId ? last.address : "")
  }

  function go(sender, pointer) {
    root._end()
    root._pointer = pointer === true
    root._settleUntil = Date.now() + root.settle
    root._goTo(sender, root._front(), true)
  }

  function _goTo(sender, front, mayOpen) {
    const t = S.target(root._windows(sender), front)
    console.info("notification click: " + sender.app.id + ": " + t.action + (t.address ? " " + t.address : ""))
    if (t.action === "open") {
      root._pointer = false
      if (mayOpen) AppWindows.open(sender.webs.length === 1 ? sender.webs[0] : sender.app)
      return
    }
    root._goal = t.address || front
    // in front already: given back if the card's going took the focus from it, and the pointer's turn
    root._focus(root._goal)
  }

  function _focus(address) {
    const e = AppWindows.focus(address, root._pointer)
    if (e) console.info("notification click: " + e)
  }

  // ------------------------------------------------------------ the card or the panel going away

  // Hyprland then gives the focus to the window under the pointer: until then (this long after the
  // click, and again a moment when ClickGuard goes) a change of window is that, not the person
  readonly property int settle: 150
  readonly property int settleGuard: 40
  property double _settleUntil: 0
  // where the focus has to be when that is over
  property string _goal: ""

  // ------------------------------------------------------------ after the app's own action

  function expect(sender, pointer) {
    root._pointer = pointer === true
    root._goal = ""
    root._settleUntil = Date.now() + root.settle
    root._wait = { sender: sender, front: root._front(), start: root._front(), workspace: Windows.currentId }
    waitTimer.restart()
  }

  function _end() {
    root._wait = null
    root._goal = ""
    waitTimer.stop()
  }

  Timer {
    id: waitTimer
    interval: Theme.motion.notificationWait
    onTriggered: {
      const w = root._wait
      root._end()
      if (!w) return
      root._goTo(w.sender, w.front, false)
    }
  }

  // a window of the class `cls` was opened or asks for attention
  function _heard(address, cls, what) {
    const w = root._wait
    if (!w || ![w.sender.app].concat(w.sender.webs).some(d => AppWindows.owns(d, cls))) return
    console.info("notification click: " + w.sender.app.id + ": " + what + " " + address)
    root._end()
    root._goal = address
    // Quickshell's list may not have a new window yet
    Qt.callLater(() => {
      HyprlandState.sync()
      if (root._pointer || Windows.activeAddress !== address) root._focus(address)
    })
  }

  Connections {
    target: Hyprland
    function onRawEvent(event) {
      if (event.name === "urgent") {
        const w = Windows.windows.find(x => x.address === Windows.addressOf(event.data))
        if (!w) return
        root._asked = Object.assign({}, root._asked, { [w.address]: ++root._tick })
        root._heard(w.address, w.appId, "asks for attention:")
      } else if (event.name === "openwindow") {
        const o = S.openedEvent(event.data)
        if (!o) return
        if (Date.now() < root._settleUntil) root._goal = Windows.addressOf(o.address)
        root._heard(Windows.addressOf(o.address), o.cls, "opened")
      } else if (event.name === "closelayer" && event.data === "nagi-click-guard") {
        root._settleUntil = Date.now() + root.settleGuard
      } else if (event.name === "closewindow") {
        root._forget(Windows.addressOf(event.data))
      }
    }
  }

  function _forget(address) {
    if (!(address in root._asked)) return
    const next = Object.assign({}, root._asked)
    delete next[address]
    root._asked = next
  }

  // the person went somewhere else (or the app's window took the focus by itself): nothing left to do
  Connections {
    target: Windows
    function onActiveAddressChanged() {
      const a = Windows.activeAddress
      if (!a) return
      root._forget(a)
      if (Date.now() < root._settleUntil) {
        if (root._wait) root._wait.start = a
        else if (root._goal !== "" && a !== root._goal) root._focus(root._goal)
        return
      }
      if (root._wait && a !== root._wait.start) root._end()
      root._goal = a
    }
    function onCurrentIdChanged() {
      if (root._wait && Windows.currentId !== root._wait.workspace) root._end()
    }
  }
}
