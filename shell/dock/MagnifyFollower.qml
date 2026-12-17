import QtQuick
import qs
import "js/magnify.js" as Magnify

// Adapted from the magnification follower of a third-party dock (MIT License,
// Copyright (c) 2026 thepathless): the pointer cushioned per event with a time-based decay,
// plus a rest timer and a presence ease. License text in THIRD_PARTY.md.

// The magnification wave's pointer, damped, and how much of the wave shows. Not drawn.
//   value     the pointer the wave reads (row coordinates): it follows `target` with a time
//             constant `tau` ms (Magnify.follow), one step per pointer event (no frame
//             loop: nothing runs while the pointer rests); once the pointer pauses a short
//             ease takes it the rest of the way
//   presence  0..1: grows in over `duration` ms when tracking starts (the pointer came
//             onto the dock), shrinks back when it stops, from the last place
//   hold      a menu or folder popover is open: the wave stays where it is (the popup
//             stays anchored over the item) until it closes
// tau 0 / duration 0 (motion.enabled false): on the pointer, in and out at once.
Item {
  id: f

  visible: false
  width: 0
  height: 0

  property bool tracking: false
  property bool hold: false
  property real target: 0
  property int tau: 0
  property int duration: 0

  property real value: 0
  property real presence: 0

  property double _last: 0

  onTargetChanged: f._step()

  function _step() {
    if (!f.tracking) return
    settle.stop()
    const now = Date.now()
    f.value = f._last === 0 ? f.target : Magnify.follow(f.value, f.target, now - f._last, f.tau)
    f._last = now
    if (f.tau > 0) rest.restart()
  }

  onTrackingChanged: {
    if (f.tracking) {
      rest.stop()
      settle.stop()
      // on the pointer from the first moment: only the size grows in
      f.value = f.target
      f._last = Date.now()
      f._ease(1)
    } else {
      rest.stop()
      settle.stop()
      f._last = 0
      if (!f.hold) f._ease(0)
    }
  }
  onHoldChanged: if (!f.hold && !f.tracking) f._ease(0)

  // back to rest at once (the dock hid, magnify went off)
  function reset() {
    rest.stop()
    settle.stop()
    grow.stop()
    f._last = 0
    f.presence = 0
  }

  function _ease(to) {
    grow.stop()
    if (f.duration <= 0 || f.presence === to) {
      f.presence = to
      return
    }
    grow.from = f.presence
    grow.to = to
    // a part of the way takes that part of the time
    grow.duration = Math.max(1, Math.round(f.duration * Math.abs(to - f.presence)))
    grow.start()
  }

  NumberAnimation {
    id: grow
    target: f
    property: "presence"
    easing.type: Easing.OutCubic
  }

  // the pointer paused: ease the lag out
  Timer {
    id: rest
    interval: Math.max(16, f.tau)
    onTriggered: {
      if (!f.tracking || Math.abs(f.value - f.target) < 0.05) return
      settle.from = f.value
      settle.to = f.target
      settle.start()
    }
  }

  NumberAnimation {
    id: settle
    target: f
    property: "value"
    duration: 3 * f.tau
    easing.type: Easing.OutCubic
  }
}
