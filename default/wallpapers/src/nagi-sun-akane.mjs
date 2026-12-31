// SPDX-FileCopyrightText: 2026 Artur Cousseau | SPDX-License-Identifier: CC-BY-SA-4.0
//
// Nagi Akane's wallpaper: a grainy sun half sunk in the horizon, right of centre, its light
// broken into dots on the water. Drawn by code, not SVG: the grain is thousands of single
// pixels, which an SVG filter can't place the same way in every renderer. Deterministic (a
// fixed seed), so `nagi-dev wallpapers` makes the same PNGs every time.
// Scene in units of the 1080 height; the canvas is as wide as the ratio asks (nothing is
// stretched) and the sun keeps its fraction of the width, as the SVG wallpapers' anchors.
//   draw(width, height) → Buffer of width × height × 3 bytes (RGB)
// The same drawing in another light: nagi-sun-dawn.mjs (`scenes`, and `draw`'s last argument).

const SEED = 44
// the desktop's sun; the lock screen's (44d) is bigger, lower and further right; the greeter's
// (44f) bigger still, centred; all as the canvas has them
const DESKTOP = { horizon: 0.615, sunX: 0.665, sunR: 330 }   // horizon of the height, sunX of the width, radius in units
const LOCK = { horizon: 0.67, sunX: 0.736, sunR: 444 }
// the greeter's (44f): the sun in the middle, the login form inside it, as the canvas has it
const GREETER = { horizon: 0.67, sunX: 0.5, sunR: 490 }

// mulberry32: a small seeded PRNG, the same numbers on every machine
function prng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const NIGHT = hex("#0a0a10")      // the sky far from the sun (the theme's bg is #0b0b11)
const DUSK = hex("#2a1846")       // the violet haze round the sun
const WATER = hex("#0b0a12")
const CORE = hex("#22183c")       // inside the disc, away from the rim
const RIM = hex("#ef6a5c")        // coral
const PEACH = hex("#ffa585")
const GOLD = hex("#ffc779")
const FRINGE = hex("#b9a8ff")     // the cold edge on the upper left
const GLINT = hex("#e0645a")

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t) }
const mix = (c, d, t) => [c[0] + (d[0] - c[0]) * t, c[1] + (d[1] - c[1]) * t, c[2] + (d[2] - c[2]) * t]

// where the sun is, and the colors of its light
export const scenes = { desktop: DESKTOP, lock: LOCK, greeter: GREETER }
const NIGHTFALL = { NIGHT, DUSK, WATER, CORE, RIM, PEACH, GOLD, FRINGE, GLINT, dither: false }

// `light.dither`: a wide, pale gradient changes by one level at a time and its steps show as arcs.
// A fixed 4x4 pattern (Bayer's), shifted for each channel, decides which pixels round up: one
// level at most, no noise, and it repeats, so the PNG still compresses
const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]
const SHIFT = [[0, 0], [2, 1], [1, 2]]
const step = (x, y, channel) => (BAYER[(y + SHIFT[channel][1]) % 4][(x + SHIFT[channel][0]) % 4] + 0.5) / 16

export function draw(width, height, scene = DESKTOP, light = NIGHTFALL) {
  const { NIGHT, DUSK, WATER, CORE, RIM, PEACH, GOLD, FRINGE, GLINT } = light
  const HORIZON = scene.horizon, SUN_X = scene.sunX, SUN_R = scene.sunR
  const out = Buffer.alloc(width * height * 3)
  const rand = prng(SEED)
  const k = 1080 / height                 // px → units
  const W = width * k                     // canvas width in units
  const cx = SUN_X * W
  const hy = HORIZON * 1080
  // the reflection's bands: each its own length and offset, from the seed
  const bands = Array.from({ length: 12 }, () => ({ len: 0.55 + 0.5 * rand(), shift: (rand() - 0.5) * 0.25 }))

  for (let py = 0; py < height; py++) {
    const y = (py + 0.5) * k
    for (let px = 0; px < width; px++) {
      const x = (px + 0.5) * k
      const dx = x - cx, dy = y - hy
      let c, dot = 0, dotColor = RIM

      if (y < hy) {
        // sky: night, a violet haze round the sun
        const d = Math.hypot(dx, dy) / SUN_R
        c = mix(NIGHT, DUSK, 0.55 * Math.exp(-Math.pow(d / 2.1, 2)))
        if (d < 1.0) {
          // the disc: a smooth glow from the dark middle out to the rim; grains only near it
          const rim = Math.pow(smooth(0.3, 1.0, d), 1.5)
          c = mix(c, CORE, 0.7 * (1 - rim))
          c = mix(c, RIM, 0.62 * rim)
          dot = 0.9 * smooth(0.82, 1.0, d)
        } else if (d < 1.12) {
          // the rim dissolving outwards into loose grains
          dot = 0.9 * Math.pow(1 - (d - 1) / 0.12, 2.6)
          c = mix(c, RIM, 0.18 * dot)
        }
        if (dot > 0) {
          // colour by where on the rim: a cold thread up left, gold low right, coral between
          const a = Math.atan2(-dy, dx)                    // 0 right, π/2 top
          const cold = smooth(0.7, 0.0, Math.abs(a - 1.95)) * smooth(0.965, 0.99, d) * smooth(1.05, 1.0, d)
          const warm = smooth(0.45, 0.0, a) * smooth(0.85, 1.0, d)
          dotColor = mix(mix(RIM, PEACH, rand()), GOLD, warm)
          dotColor = mix(dotColor, FRINGE, 0.8 * cold)
        }
      } else {
        // water: dark, the sun's light as bands of grains that thin out with depth
        const t = dy / (1080 - hy)
        c = mix(WATER, DUSK, 0.18 * Math.exp(-Math.pow(dx / (SUN_R * 2.4), 2)) * (1 - t))
        const f = 6.5 * Math.pow(t, 0.7)
        const band = bands[Math.min(bands.length - 1, Math.floor(f))]
        const across = 0.5 - 0.5 * Math.cos(2 * Math.PI * f)          // 0 between bands
        const half = SUN_R * (1.05 - 0.6 * t) * band.len
        const along = Math.exp(-Math.pow((dx / SUN_R - band.shift) * SUN_R / half, 4))
        const near = smooth(0.13, 0.0, t) * Math.exp(-Math.pow(dx / (SUN_R * 1.25), 6))
        const lit = smooth(0.5, 1.0, across) * along * (1 - 0.6 * t)
        // a soft haze under each band, the grains over it
        c = mix(c, GLINT, 0.14 * lit + 0.1 * near)
        dot = 0.8 * lit + 0.7 * near
        dotColor = mix(GLINT, PEACH, 0.35 * rand())
      }

      if (dot > 0 && rand() < dot) c = mix(c, dotColor, 0.55 + 0.45 * rand())
      const i = (py * width + px) * 3
      for (let n = 0; n < 3; n++)
        out[i + n] = clamp(light.dither ? Math.floor(c[n] + step(px, py, n)) : Math.round(c[n]), 0, 255)
    }
  }
  return out
}

// other pictures of the same sun, written next to the wallpaper by `nagi-dev wallpapers`:
// default/wallpapers/<path>/<width>x<height>.png (not offered as a wallpaper to choose)
export const variants = {
  "lock/nagi-sun-akane": (width, height) => draw(width, height, LOCK),
  "greeter/nagi-sun-akane": (width, height) => draw(width, height, GREETER),
}
