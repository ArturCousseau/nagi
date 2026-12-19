// One OSD per action (44d2), for the OSD's real changes (shell/osd/Osd.qml). Airplane mode
// changes Wi-Fi and Bluetooth too, and those changes reach the shell before the airplane
// state does (rfkill settles first): a Wi-Fi or Bluetooth change is held for `delay` ms, and
// an airplane change in that time drops it and shows alone. For `window` ms after an airplane
// change, Wi-Fi and Bluetooth changes are part of it (the radios come back late) and dropped.
// Any other type shows at once and drops a held radio change (the newer one wins).
// `nagi osd` never comes through here: it shows what it is asked.
// 44e: every radio blocked is not always airplane mode. Turning off the last radio by hand (Bluetooth
// with Wi-Fi already off) blocks them all too: that change is "airplane-radio", dropped, and the
// radio's own change shows ("Bluetooth off"). `airplaneAction` tells the two apart.

var SHOW = "show"
var HOLD = "hold"
var DROP = "drop"
var WAIT = "wait"

var RADIOS = ["wifi", "bluetooth"]

function initial() {
  return { pending: "", absorbUntil: 0 }
}

// a real change of `source` at `now` (ms): SHOW it now, HOLD it (the timer shows it), DROP it
function onEvent(st, source, now, o) {
  if (source === "airplane-radio") return DROP
  if (source === "airplane") {
    st.pending = ""
    st.absorbUntil = now + o.window
    return SHOW
  }
  if (RADIOS.indexOf(source) >= 0) {
    if (now < st.absorbUntil) return DROP
    st.pending = source
    return HOLD
  }
  st.pending = ""
  return SHOW
}

// the hold timer fired: the source to show ("" for none), or WAIT while the airplane state
// is still being read (`busy`: an rfkill event came, its read hasn't finished)
function onTimer(st, busy) {
  if (st.pending === "") return ""
  if (busy) return WAIT
  var s = st.pending
  st.pending = ""
  return s
}

// an OSD was shown (`nagi osd` included): a held radio change is older, it is dropped
function drop(st) {
  st.pending = ""
}

// was this change of the airplane state (`on`: all radios blocked now) airplane mode turned on or
// off, or one radio changed by hand? Airplane mode: `nagi airplane` wrote its intent (`intent`:
// the file's text, "<on|off> <epoch ms>") for this state less than `window` ms ago, or the rfkill
// events of this change touched two kinds of radio or more (`kinds`: their number; `rfkill
// block all`, a hardware airplane key). One kind and no intent: a radio by hand.
function airplaneAction(on, kinds, intent, now, window) {
  var m = /^(on|off) ([0-9]+)/.exec(String(intent || "").trim())
  if (m && (m[1] === "on") === on && now - Number(m[2]) >= 0 && now - Number(m[2]) <= window) return true
  return kinds >= 2
}

// the kind of radio an `rfkill event` line changed ("" for any other line): "… idx 1 type 2 op 2
// soft 1 hard 0"; op 2 is a change (0 add, 1 delete, 3 change all)
function rfkillChange(line) {
  var m = /idx\s+[0-9]+\s+type\s+([0-9]+)\s+op\s+([0-9]+)/.exec(String(line))
  return m && (m[2] === "2" || m[2] === "3") ? m[1] : ""
}
