// SPDX-FileCopyrightText: 2026 Artur Cousseau | SPDX-License-Identifier: CC-BY-SA-4.0
//
// Nagi Akane Light's wallpaper: the sun of nagi-sun-akane.mjs, the same drawing and grain, at dawn:
// a pale sky, lilac far from the sun and peach round it, and a sun light in the middle, so the
// login form and dark text read on it.
import { draw as sun, scenes, hex } from "./nagi-sun-akane.mjs"

const DAWN = {
  NIGHT: hex("#d8d4db"),    // the sky far from the sun
  DUSK: hex("#f8b896"),     // the haze round it
  WATER: hex("#d3cdd5"),    // no darker: the lock screen's quiet text lies on it (4.5:1)
  CORE: hex("#fcf0de"),
  RIM: hex("#dc4c3c"),
  PEACH: hex("#f0875f"),
  GOLD: hex("#f5ab45"),
  FRINGE: hex("#a274b8"),
  GLINT: hex("#d25546"),
  dither: true
}

export const draw = (width, height, scene = scenes.desktop) => sun(width, height, scene, DAWN)

export const variants = {
  "lock/nagi-sun-dawn": (width, height) => draw(width, height, scenes.lock),
  "greeter/nagi-sun-dawn": (width, height) => draw(width, height, scenes.greeter),
}
