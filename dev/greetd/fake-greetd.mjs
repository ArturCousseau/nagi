#!/usr/bin/env node
// A pretend greetd on a Unix socket, speaking its IPC (greetd-ipc(7): a native-endian u32
// length, then JSON), to run the greeter's real backend without root or PAM.
//
//   node dev/greetd/fake-greetd.mjs <socket>
//
// The password is "nagitest"; anything else is refused. What arrives is logged on stdout
// without the answers. Like greetd, it refuses a second session while one is open.
// Nothing is authenticated or started.
import { createServer } from "node:net"
import { endianness } from "node:os"
import { rmSync } from "node:fs"

const path = process.argv[2]
if (!path) {
  console.error("usage: fake-greetd.mjs <socket>")
  process.exit(2)
}
const le = endianness() === "LE"
let session = null  // { user, ok }

function reply(request) {
  switch (request.type) {
  case "create_session":
    if (session) return { type: "error", error_type: "error", description: "a session is already being configured" }
    session = { ok: false }
    return { type: "auth_message", auth_message_type: "secret", auth_message: "Password:" }
  case "post_auth_message_response":
    if (!session) return { type: "error", error_type: "error", description: "no session" }
    if (request.response !== "nagitest") return { type: "error", error_type: "auth_error", description: "pam_authenticate: AUTH_ERR" }
    session.ok = true
    return { type: "success" }
  case "start_session":
    if (!session || !session.ok) return { type: "error", error_type: "error", description: "session is not ready" }
    return { type: "success" }
  case "cancel_session":
    session = null
    return { type: "success" }
  }
  return { type: "error", error_type: "error", description: "unknown request" }
}

function describe(request) {
  if (request.type === "post_auth_message_response") return "post_auth_message_response (not logged)"
  if (request.type === "start_session") return "start_session " + JSON.stringify({ cmd: request.cmd, env: request.env })
  return request.type
}

rmSync(path, { force: true })
createServer(socket => {
  let buffer = Buffer.alloc(0)
  socket.on("data", chunk => {
    buffer = Buffer.concat([buffer, chunk])
    while (buffer.length >= 4) {
      const length = le ? buffer.readUInt32LE(0) : buffer.readUInt32BE(0)
      if (buffer.length < 4 + length) break
      const request = JSON.parse(buffer.subarray(4, 4 + length).toString("utf8"))
      buffer = buffer.subarray(4 + length)
      const answer = reply(request)
      console.log(describe(request) + " -> " + answer.type + (answer.error_type ? " " + answer.error_type + ": " + answer.description : ""))
      const body = Buffer.from(JSON.stringify(answer), "utf8")
      const head = Buffer.alloc(4)
      if (le) head.writeUInt32LE(body.length)
      else head.writeUInt32BE(body.length)
      socket.write(Buffer.concat([head, body]))
    }
  })
  socket.on("close", () => { session = null })
  socket.on("error", () => {})
}).listen(path, () => console.log("fake greetd on " + path))
