// Light and dark by the clock (63a, docs/agents/theme.md): when the theme is due to switch.
// `nagi theme auto` decides with this; the shell only asks it (services/ThemeAuto.qml).
// Nothing counts time: a time is due when it has gone by since the last one handled (`mark`), so
// a computer that slept, was off or had its clock changed comes out right.
// Pure: no Qt globals, no imports. Times are "HH:MM", instants epoch ms, days the local ones.

// a clock put back by no more than this is a correction: what was handled stays handled
var CORRECTION = 60 * 60 * 1000

function isTime(v) {
  return typeof v === "string" && /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(v)
}

// why two times can't be used, or ""
function timesError(light, dark) {
  for (const t of [light, dark])
    if (!isTime(t)) return (typeof t === "string" ? "\"" + t + "\"" : JSON.stringify(t)) + " is not a time: write HH:MM, from 00:00 to 23:59"
  return light === dark ? "light and dark can't start at the same time" : ""
}

// the instants around `now`, in order: [{ mode, at }]
function moments(times, now) {
  const day = new Date(now), out = []
  for (let d = -2; d <= 2; d++)
    for (const mode of ["light", "dark"]) {
      const [h, m] = times[mode].split(":").map(Number)
      out.push({ mode: mode, at: new Date(day.getFullYear(), day.getMonth(), day.getDate() + d, h, m).getTime() })
    }
  return out.sort((a, b) => a.at - b.at)
}

// the last one that came
function last(times, now) {
  return moments(times, now).filter(e => e.at <= now).pop()
}

// the next one to come
function next(times, now) {
  return moments(times, now).find(e => e.at > now)
}

// the mark of a time handled: { at, mode, times, zone }
function markOf(times, event, zone) {
  return { at: event.at, mode: event.mode, times: times.light + " " + times.dark, zone: zone }
}

function isMark(m) {
  return m !== null && typeof m === "object" && typeof m.at === "number" && typeof m.mode === "string"
}

// → { due, mode, mark }: whether the theme of `mode` (now's) is to be applied, and the mark to keep.
// No mark (just turned on), or one made for other times: due
function decide(times, mark, now, zone) {
  const event = last(times, now)
  const fresh = markOf(times, event, zone)
  if (!isMark(mark) || mark.times !== fresh.times) return { due: true, mode: event.mode, mark: fresh }
  const moved = mark.zone !== zone
  if (mark.at > now) {
    // the clock went back past the time handled
    if (!moved && mark.at - now <= CORRECTION) return { due: false, mode: event.mode, mark: mark }
    return { due: event.mode !== mark.mode, mode: event.mode, mark: fresh }
  }
  // another time zone: only what it makes of now counts, not where its times fell
  const due = event.at > mark.at || (moved && event.mode !== mark.mode)
  fresh.at = Math.max(event.at, mark.at)
  return { due: due, mode: event.mode, mark: fresh }
}
