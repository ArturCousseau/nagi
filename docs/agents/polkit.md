**Read when** the task touches the polkit agent (`shell/polkit/`, `nagi polkit`,
`nagi-dev nested polkit`), `hyprpolkitagent`, or `ExecStopPost` in `nagi-shell.service`.
Read `safety.md` ("Lock screen and passwords") too.

# Polkit agent

The shell is the session's polkit agent: the password window of `pkexec` and friends.
Task 34a (engine), 34b (look, faillock). **Claude never runs a real
`pkexec`, never answers a real request and never registers an agent by hand**: tests use the
demo, nested.

## Commands

| Command | |
|---|---|
| `nagi polkit status [--json]` | `agent` (`nagi`, `taking`, `fallback`), `registered`, `demo`, `open`, `phase`, `screen`, `actionId`, `identities` (count), `selected`, `details`, `error`, `note`. Never an answer |
| `nagi polkit demo [one\|two\|cancel\|caps\|long]` | the window with the pretend polkit: one identity; two; the program gives up after `polkit.demoCancel`; Caps Lock shown on (the LEDs can't be lit from a test); a message past `polkit.messageLines`. Password `nagitest`; anything else (`nagifail`) is refused. Refused while a real request is open; a real one takes the window from it |
| `nagi polkit takeover` / `release` | the shell's own: hand the session over from / back to `hyprpolkitagent` |
| `dev/bin/nagi-dev nested polkit [one\|two\|cancel\|caps\|long]` | the demo inside; keys: `nested type --on layer:nagi-polkit` (it checks only that the layer is mapped: set aside, the keys go elsewhere) |

`NAGI_POLKIT_DEMO=1` or `NAGI_NESTED=1` in the shell: never a real agent (nested shares the
real logind session).

## One agent, and always one

- `hyprpolkitagent.service` stays installed and enabled: it is the **fallback**.
- At start the shell runs `nagi polkit takeover`. It stops the old agent only when the
  caller is `nagi-shell.service`'s main process **and** the loaded unit has the
  `ExecStopPost` that starts the old one again. Else exit 3: nothing changes (a shell run
  by hand, an older installed unit, nested).
- The unit's `ExecStopPost` runs after every end of the shell (stop, restart, TERM, crash,
  crash loop): `reset-failed` then `start --no-block hyprpolkitagent.service`. The next
  shell stops it again. `reset-failed` first: a crash loop would use up its start limit.
- Not registered `polkit.registerWait` after the takeover: one more try, then
  `nagi polkit release` (the old agent back; the next shell start tries again).
- A TTY or SSH login has `pkttyagent` as before.
- A request open while the shell stops is lost: the program gets a failure; run it again.
- Not covered: a shell that is up and registered but unusable (frozen). `nagi shell restart`.
- Adopting it on an installed machine: the new unit (`./install.sh`, or copy
  `default/systemd/nagi-shell.service` to `~/.config/systemd/user/`, `daemon-reload`), then
  `nagi shell restart`.
- `nagi doctor`: `hyprpolkitagent` stopped while the shell holds the session is ok.

## The window

On the cursor's screen (`hyprctl cursorpos`; after `polkit.cursorWait` the focused one),
overlay layer `nagi-polkit`; that screen darkened as behind the dialogs, the others as they
are (the dialogs' way). The dialogs' body (`PanelBody`, `dialog.width`): "Authentication
required" 鍵; the message (`polkit.messageLines`, then it scrolls); the identities only when
more than one (`user` icon + name, the chosen one with the stamp; polkit's first chosen,
nothing remembered); the lock's field (`components/SecretField`) and the line under it
(`components/FieldLine`): verifying, "Wrong password" (or PAM's own error line when that
answer got one; the field cleared, PAM asking again), "Caps Lock on", PAM / polkit text as
it came; "Details ›" (collapsed; open: the action id); Cancel, Authenticate (primary).
Enter sends, Esc cancels. Three refusals with nothing sent: the request is cancelled, only
Cancel stays.

**Held / set aside** (a click outside never cancels: the user goes to a password manager):
- Held, when it opens and after a click on the card: exclusive keyboard, and the whole
  screen takes the pointer. With `follow_mouse = 1`, an on-demand layer loses the keys as
  soon as the pointer is over a window (tested: a key went to the window under it), so the
  field can only be typed into while held.
- A click outside the card sets it aside: keyboard on demand, only the card takes the
  pointer (the `mask`), the screen stays darkened; that click is spent, the next one reaches
  the window under it. The field shows unfocused (border `border`). The log says
  `polkit: set aside` / `polkit: held`.
- A click on the card (anywhere, buttons too) holds it again, the field with the keys
  (`Window.active` back: the field, too).

## Cancel and faillock

Cancel counts one failure in pam_faillock, and nothing in the agent can avoid it:
- Quickshell's `AuthFlow` starts the polkit session (`polkit_agent_session_initiate`, the
  PAM conversation) as soon as the request arrives, before anything is typed; no API defers
  it. `cancelAuthenticationRequest()` is `polkit_agent_session_cancel`.
- Here the helper is socket-activated (`polkit-agent-helper.socket`): cancel closes the
  socket, the helper's conversation reads EOF and returns `PAM_CONV_ERR`, `pam_unix` fails,
  and `system-auth`'s `[success=1 default=bad]` goes on to `pam_faillock authfail`.
- `hyprpolkitagent` does the same (starts the helper on arrival, closes its fds on Cancel).
- With `deny = 10` that is 10 cancels or wrong answers within `fail_interval` (15 min); a
  success (`authsucc`) clears the count. The journal of 34a's real test shows
  `pam_authenticate failed` after a Cancel. Not yet confirmed with `faillock` (34b report:
  the steps for the user).
- Sources read: quickshell v0.3.2 `src/services/polkit/flow.cpp`, `session.cpp`,
  `agentimpl.cpp`; polkit `polkitagentsession.c`, `polkitagenthelper-pam.c`;
  hyprpolkitagent `PolkitListener.cpp`; `/usr/lib/pam.d/polkit-1`, `/etc/pam.d/system-auth`.

## Code

- `shell/polkit/Polkit.qml` (singleton: state, backend, hand-over), `RealPolkit.qml` /
  `DemoPolkit.qml` (backends: signal `event(event)`, `respond`, `cancel`, `select`),
  `PolkitWindow.qml`, `js/auth.js` (a pure reducer; events at its top), `js/demo.js`.
  Tests: `tests/polkit/`, `tests/system/polkit.test.mjs`.
- An answer goes from the hidden `TextInput` to the backend's `respond` and nowhere else:
  never into the state, a log or an event.

## `Quickshell.Services.Polkit` (0.3.2): the traps

From its source (`src/services/polkit/`, tag v0.3.2):

- `PolkitAgent` registers when created; there is no switch. Only a `Loader` keeps it off.
- Registration is tried once, with no error signal: `isRegistered` just stays false (another
  agent holds the session, among other reasons).
- Destroying it while the registration is still under way looks like a use-after-free:
  only after `polkit.registerWait`.
- After a refusal it starts a new PAM session itself, same flow (`authenticationFailed`,
  then a new prompt). `failed` is never reset.
- `supplementaryMessage` is never cleared, and the same text twice gives no signal.
- Changing `selectedIdentity` cancels the session and starts another; `isResponseRequired`
  can stay true across it (no signal), and a spurious `authenticationFailed` may come:
  `RealPolkit.select` handles both.
- `cancelAuthenticationRequest()` doesn't emit `authenticationRequestCancelled` (that is the
  program's / polkit's cancel). Requests queue; one `flow` at a time.
- It exposes no details of the request (program, pid): only `message`, `actionId`,
  `iconName`.
