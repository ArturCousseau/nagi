// One OSD per action (44d2), for the OSD's real changes (shell/osd/Osd.qml). Airplane mode
// changes Wi-Fi and Bluetooth too, and those changes reach the shell before the airplane
// state does (rfkill settles first): a Wi-Fi or Bluetooth change is held for `delay` ms, and
// an airplane change in that time drops it and shows alone. For `window` ms after an airplane
// change, Wi-Fi and Bluetooth changes are part of it (the radios come back late) and dropped.
// Any other type shows at once and drops a held radio change (the newer one wins).
// `nagi osd` never comes through here: it shows what it is asked.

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
