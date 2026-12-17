pragma Singleton
import QtQuick
import Quickshell

// Still frames of windows, in memory, by address: the dock's minimized tiles and their
// preview. A window parked on special:minimized isn't drawn, so services/Windows.qml asks for
// its frame here BEFORE moving it (capture), and drops it on restore and close. A window with
// no frame (minimized another way, or before a shell restart) has none: its tile stays plain.
// The capture itself needs a window to render in: a FrameCapturer (in the dock's window)
// registers itself as `capturer`. None yet: capture() just goes on.
//   capture(address, toplevel, monitor, done)   done() once, always (frame or not, or after
//                                               the capturer's timeout)
//   url(address)                                the frame's url, "" for none
//   drop(address)
Singleton {
  id: root

  property Item capturer: null
  // address → { url, width, height } (px); the grab results are kept in _results, as an url
  // only shows while its result lives
  property var frames: ({})
  property var _results: ({})

  function capture(address, toplevel, monitor, done) {
    if (!root.capturer || !toplevel) {
      done()
      return
    }
    root.capturer.capture(address, toplevel, monitor || "", done)
  }

  function put(address, result, width, height) {
    root._results[address] = result
    const f = Object.assign({}, root.frames)
    f[address] = { url: String(result.url), width: width, height: height }
    root.frames = f
  }

  function url(address) {
    const f = root.frames[address]
    return f ? f.url : ""
  }

  function drop(address) {
    if (!(address in root.frames)) return
    const f = Object.assign({}, root.frames)
    delete f[address]
    root.frames = f
    delete root._results[address]
  }
}
