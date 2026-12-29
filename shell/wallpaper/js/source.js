// The wallpaper setting (a path, "~/…" too) as a file URL for an Image; "" when there is
// none: empty, or not a full path.
function url(setting, home) {
  var p = String(setting || "")
  if (p.indexOf("~/") === 0) p = home + p.slice(1)
  if (p.charAt(0) !== "/") return ""
  return "file://" + p.split("/").map(encodeURIComponent).join("/")
}

// the setting as a path: a name alone ("nagi-horizon-ocean") is one of Nagi's, in `dir`
function resolve(setting, dir) {
  var s = String(setting || "")
  return s && s.indexOf("/") < 0 ? dir + "/" + s + "/1920x1080.png" : s
}

// the sizes Nagi's wallpapers come in (dev/wallpapers.mjs)
var SIZES = [[1920, 1080], [2560, 1440], [3440, 1440]]

// For a screen of width x height pixels: one of Nagi's wallpapers in the size of the nearest
// ratio, the smallest that covers the screen (else the largest). Any other path as it is.
function sized(path, width, height) {
  var m = /^(.*\/default\/wallpapers\/(?:lock\/|greeter\/)?nagi-[^\/]+\/)\d+x\d+\.png$/.exec(path)
  if (!m || !(width > 0) || !(height > 0)) return path
  var far = function(s) { return Math.abs(Math.log((s[0] / s[1]) / (width / height))) }
  var best = Math.min.apply(null, SIZES.map(far))
  var near = SIZES.filter(function(s) { return far(s) - best < 0.001 })
  var cover = near.filter(function(s) { return s[0] >= width && s[1] >= height })
  var pick = cover[0] || near[near.length - 1]
  return m[1] + pick[0] + "x" + pick[1] + ".png"
}

// The lock screen's picture. theme: the theme's lock.wallpaper as in use ("": it draws none), a
// name of Nagi's in `dir` or a full path; own: that is a picture of the user theme's own folder,
// seen to be there; chosen: the wallpaper the user picked, or null when they picked none. The
// theme's own picture wins over it; one of Nagi's gives way to it
function lockPicture(theme, own, chosen, dir) {
  if (theme === "") return ""
  if (own) return theme
  if (chosen !== null) return chosen
  return theme.charAt(0) === "/" ? theme : resolve(theme, dir)
}

// a file dialog's URL as a path
function path(url) {
  return decodeURIComponent(String(url).replace(/^file:\/\//, ""))
}
