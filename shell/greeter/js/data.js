// What the greeter shows, from the system's files (docs/agents/greeter.md). Pure: the
// callers read the files.

// /etc/shells → the shells that mean "this account logs in"
function validShells(text) {
  return String(text || "").split("\n").map(function (l) { return l.trim() })
    .filter(function (l) { return l.charAt(0) === "/" && !/\/(nologin|false|git-shell|systemd-home-fallback-shell)$/.test(l) })
}

// people of /etc/passwd: 1000 ≤ uid < 60000 with a valid shell, by uid.
// {login, name (the GECOS full name, else the login), uid}
function users(passwd, shells) {
  var ok = validShells(shells)
  var list = []
  String(passwd || "").split("\n").forEach(function (line) {
    if (line.charAt(0) === "#") return
    var f = line.split(":")
    if (f.length !== 7 || !f[0] || !/^\d+$/.test(f[2])) return
    var uid = Number(f[2])
    if (uid < 1000 || uid >= 60000 || ok.indexOf(f[6].trim()) < 0) return
    var name = f[4].split(",")[0].trim()
    list.push({ login: f[0], name: name || f[0], uid: uid })
  })
  return list.sort(function (a, b) { return a.uid - b.uid })
}

// the [Desktop Entry] group of a .desktop file
function desktopEntry(text) {
  var entry = {}
  var inside = false
  String(text || "").split("\n").forEach(function (line) {
    var l = line.trim()
    if (l.charAt(0) === "[") { inside = l === "[Desktop Entry]"; return }
    var at = l.indexOf("=")
    if (!inside || at < 1 || l.charAt(0) === "#") return
    entry[l.slice(0, at).trim()] = l.slice(at + 1).trim()
  })
  return entry
}

// Exec= as an argument list: double quotes and backslashes as the Desktop Entry spec
// says, field codes (%f, %U…) dropped
function execArgs(exec) {
  var args = [], word = "", has = false, quoted = false
  var s = String(exec || "")
  for (var i = 0; i < s.length; i++) {
    var c = s.charAt(i)
    if (quoted) {
      if (c === "\\" && i + 1 < s.length) word += s.charAt(++i)
      else if (c === "\"") quoted = false
      else word += c
    } else if (c === "\"") {
      quoted = true
      has = true
    } else if (c === " " || c === "\t") {
      if (has) args.push(word)
      word = ""
      has = false
    } else if (c === "%" && i + 1 < s.length) {
      if (s.charAt(++i) === "%") { word += "%"; has = true }
    } else {
      word += c
      has = true
    }
  }
  if (has) args.push(word)
  return args
}

// sessions.sh's output (each file after a record separator and its path) → the sessions,
// by name: {id, name, command: [argv], desktops: [names]}
function sessions(dump) {
  var list = []
  String(dump || "").split("\x1e").forEach(function (part) {
    var nl = part.indexOf("\n")
    if (nl < 0) return
    var id = part.slice(0, nl).replace(/^.*\//, "").replace(/\.desktop$/, "")
    var e = desktopEntry(part.slice(nl + 1))
    if (e.Hidden === "true" || e.NoDisplay === "true") return
    var command = execArgs(e.Exec)
    if (!id || !command.length) return
    list.push({ id: id, name: e.Name || id, command: command,
      desktops: String(e.DesktopNames || "").split(";").filter(function (d) { return d !== "" }) })
  })
  return list.sort(function (a, b) { return a.name.localeCompare(b.name) })
}

// what greetd is asked to run: the session's command through bin/nagi-session, which
// keeps the console blank
function launchCommand(wrapper, session) { return [wrapper].concat(session.command) }

// the environment greetd starts the session with
function sessionEnv(session) {
  var env = ["XDG_SESSION_TYPE=wayland"]
  if (session.desktops.length) {
    env.push("XDG_SESSION_DESKTOP=" + session.desktops[0])
    env.push("XDG_CURRENT_DESKTOP=" + session.desktops.join(":"))
  }
  return env
}

// Nagi's session when nothing is remembered: Hyprland under uwsm
var DEFAULT_SESSION = "hyprland-uwsm"

// index of the first of `wanted` found in list by key, else 0
function pick(list, key, wanted) {
  for (var w = 0; w < wanted.length; w++)
    for (var i = 0; i < list.length; i++)
      if (wanted[w] && list[i][key] === wanted[w]) return i
  return 0
}

// the remembered {user, sessions: {login: session id}, session}; anything broken: empty
function parseMemory(text) {
  var m = {}
  try { m = JSON.parse(text) || {} } catch (e) {}
  var per = {}
  if (m.sessions && typeof m.sessions === "object")
    for (var k in m.sessions) if (typeof m.sessions[k] === "string") per[k] = m.sessions[k]
  return { user: typeof m.user === "string" ? m.user : "", session: typeof m.session === "string" ? m.session : "", sessions: per }
}

function remember(memory, user, session) {
  var per = {}
  for (var k in memory.sessions) per[k] = memory.sessions[k]
  per[user] = session
  return { user: user, session: session, sessions: per }
}

// the sessions to try for a user, best first
function sessionWishes(memory, user) { return [memory.sessions[user], memory.session, DEFAULT_SESSION] }

// Caps Lock: the keyboard's LEDs, or in the demo NAGI_GREETER_CAPS=1
function capsOn(demo, simulated, led) { return !!led || (!!demo && simulated === "1") }

// The lid from /proc/acpi/button/lid/*/state (or the demo's file): "closed", "open" or ""
// (unknown, no lid)
function lidState(text) {
  var t = String(text || "")
  if (/\bclosed\b/.test(t)) return "closed"
  if (/\bopen\b/.test(t)) return "open"
  return ""
}

// a built-in panel, by its port; `also`: more ports that count as one (the demo's)
function isInternalPort(name, also) {
  return /^(eDP|LVDS|DSI)-/.test(String(name || "")) || (also || []).indexOf(name) !== -1
}

// screens.sh's answer: the lid, then `hyprctl cursorpos -j`, then `hyprctl monitors -j`,
// apart by lines of "---". { lid, cursor (null), monitors ([]) }
function parseProbe(text) {
  var parts = String(text || "").split("\n---\n")
  function json(t, empty) { try { return JSON.parse(t) } catch (e) { return empty } }
  var monitors = json(parts[2] || "", [])
  return { lid: lidState(parts[0]), cursor: json(parts[1] || "", null),
           monitors: Array.isArray(monitors) ? monitors : [] }
}

// Where the form goes (task 41b). screens: [{ name, x, y, width, height }], logical (the
// greeter's windows); cursor: {x, y} or null; lid: lidState(); primary: the name of the main
// display's screen ("" none, or not on); builtIn: more ports that count as built-in panels (the
// demo's). { forms: [names], key: name }: the screens with the form, and the one with the
// keyboard among them.
//   lid closed: the built-in panels are out while another screen is left
//   the main display, when it is in; else the cursor's screen, when it is in (the old rule)
//   doubt: all of them, the keyboard on the cursor's or the first. Doubt is the lid unknown
//   with a built-in panel beside another screen, or the cursor on a panel left out while
//   several screens are in
function formScreens(screens, cursor, lid, primary, builtIn) {
  if (!screens.length) return { forms: [], key: "" }
  function isInternal(n) { return isInternalPort(n, builtIn) }
  var names = screens.map(function (s) { return s.name })
  var inside = names.filter(function (n) { return !(lid === "closed" && isInternal(n)) })
  if (!inside.length) inside = names
  if (primary && inside.indexOf(primary) !== -1) return { forms: [primary], key: primary }
  var under = cursor ? screenAt(cursor, screens) : ""
  var hit = cursor && screens.some(function (s) {
    return s.name === under && cursor.x >= s.x && cursor.x < s.x + s.width && cursor.y >= s.y && cursor.y < s.y + s.height
  })
  var doubt = (lid === "" && names.some(isInternal) && names.some(function (n) { return !isInternal(n) }))
    || (inside.length > 1 && hit && inside.indexOf(under) === -1)
  if (doubt) return { forms: inside, key: inside.indexOf(under) !== -1 ? under : inside[0] }
  var one = hit && inside.indexOf(under) !== -1 ? under : inside[0]
  return { forms: [one], key: one }
}

// the name of the screen ({name, x, y, width, height}, logical) under the cursor
// ({x, y}, or `hyprctl cursorpos -j`'s text); the first when that can't be told
function screenAt(cursor, screens) {
  var p = cursor
  if (typeof p === "string") {
    try { p = JSON.parse(p) } catch (e) { p = null }
  }
  if (!screens.length) return ""
  for (var i = 0; p && i < screens.length; i++) {
    var s = screens[i]
    if (p.x >= s.x && p.x < s.x + s.width && p.y >= s.y && p.y < s.y + s.height) return s.name
  }
  return screens[0].name
}
