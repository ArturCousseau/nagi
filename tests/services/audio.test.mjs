// shell/services/js/audio.js
import "../env-guard.mjs"
import { test } from "node:test"
import assert from "node:assert/strict"
import { load } from "../dock/load.mjs"

const A = load("services/js/audio.js")

test("built in: the port, then the codec", () => {
  const node = { name: "alsa_output.pci-0000.analog-stereo", description: "Ryzen HD Audio Controller Analog Stereo", nickname: "ALC256 Analog" }
  assert.equal(A.deviceName(node, "Speakers"), "Speakers · ALC256")
  assert.equal(A.deviceName({ ...node, nickname: "HD-Audio Generic" }, "Speakers"), "Speakers")
  assert.equal(A.deviceName(node, ""), node.description)
})

test("a screen: its name", () => {
  const node = { name: "alsa_output.pci-0000.hdmi-stereo", description: "HDMI Controller Digital Stereo (HDMI) [LG ULTRAWIDE]", nickname: "LG ULTRAWIDE" }
  assert.equal(A.deviceName(node, "HDMI / DisplayPort"), "LG ULTRAWIDE · HDMI")
  assert.equal(A.deviceName({ ...node, nickname: "HDMI 0" }, "HDMI / DisplayPort"), "HDMI / DisplayPort")
})

test("Bluetooth and USB: the device's own name", () => {
  assert.equal(A.deviceName({ name: "bluez_output.AA.1", description: "WH-1000XM4", nickname: "" }, "Headphones"), "WH-1000XM4")
  assert.equal(A.deviceName({ name: "alsa_input.usb-Blue_Yeti-00.analog-stereo", description: "Blue Yeti Analog Stereo" }, "Microphone"), "Blue Yeti")
})
