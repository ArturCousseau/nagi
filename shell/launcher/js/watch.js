// What a change on the disk means to the launcher (47b2, LauncherWatch): the folders `nagi launcher
// folders` answered, a changed path → what has to be read again. Plain JS, no Qt globals, no
// imports.

function inside(path, folder) {
  return folder !== "" && (path === folder || path.indexOf(folder + "/") === 0)
}

// `folders`: { extensions: [roots], apps: [roots], tools: [paths of missing tools], state, config }
// → the kinds: extensions | apps | shortcuts | favorites | recents
function kinds(path, folders) {
  const f = folders || {}
  const under = list => (list || []).some(r => inside(path, r))
  const out = []
  if (under(f.extensions) || (f.tools || []).indexOf(path) >= 0) out.push("extensions")
  if (under(f.apps)) out.push("apps")
  if (f.config && path === f.config + "/keys.json") out.push("shortcuts")
  if (f.config && path === f.config + "/launcher.json") out.push("recents")
  if (f.state && path === f.state + "/launcher.json") out.push("favorites")
  if (f.state && path === f.state + "/launcher-recent.json") out.push("recents")
  return out
}

// an answer's `until` (files or folders): does this change end it?
function ends(until, path) {
  return (until || []).some(u => inside(path, u) || inside(u, path))
}
