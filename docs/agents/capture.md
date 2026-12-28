**Read when** the task touches screenshots or screen recording (`nagi capture`, `nagi record`).

# Capture and recording

Commands (task 26a), the selection layer with its mode bar (task 26b), the recording chip and
panel, the countdown, the preview toast and the OSD (task 26c).

## Privacy (hard rule)

- Test captures and recordings only in nested, into test folders, deleted at the end, **never
  committed**. Nothing of the real session.
- **gpu-screen-recorder reads the real monitors (KMS) whatever `WAYLAND_DISPLAY` says**: inside
  nested it lists `eDP-1`. Never run gpu-screen-recorder by hand "in nested".
- With `NAGI_NESTED=1`, `nagi record` **always refuses**, unless `NAGI_ALLOW_NESTED_RECORD=1`;
  even then only wf-recorder (the nested output), never gpu-screen-recorder. Don't set it
  without being asked: recording tests use the fake recorder (below). The hidden
  `record _run` refuses an installed (`/usr`) recorder in nested.
- `nested start` / `nested run` set `NAGI_CAPTURES_DIR` and `NAGI_RECORDINGS_DIR` to
  `$XDG_RUNTIME_DIR/nagi-dev/nested/captures` (gone with `nested stop`).

## Code

- Pure part: `shell/services/js/capture.js` (arguments, geometry, targets, file names, the
  recorder's command line, the state file, the selection layer's rectangles and commands), tests in `tests/services/capture.test.mjs`.
  `bin/nagi` calls it through `bin/nagi-capture.mjs`; the shell may import it too.
- The rest is bash in `bin/nagi` (the "capture and recording" block).
- A missing tool: an error naming the package (`PACKAGES` in capture.js). Without a terminal
  (the menu) it is also a "Capture failed" notification.

## Selection layer (`shell/capture/`)

- `Capture.qml` (state, singleton), `CaptureWindow.qml` (one layer per monitor, namespace
  `nagi-capture`, exclusive keyboard), `ModeBar` / `ModeChip` / `BarDivider` / `CaptureHint`.
  Look: `capture.*` tokens. Reference: the canvas "Captura — seleção de região".
- `nagi capture ui [region|window|screen] [--record] [--audio] [--mic] [--delay <s>]
  [--no-copy] [--no-save] [--edit]` (IPC `captureUi`, JSON). A named mode without `--record`
  means screenshot; no mode: the remembered choices. `nagi capture region` and `nagi record
  region` without `--geometry` open it too; slurp is only for when no shell runs.
- **Live by default; frozen** with `capture.freeze` (the default, Settings > Capture),
  `--freeze` or F / the "freeze" chip, which are **for this selection only** (38b: they no
  longer write the setting). Frozen: before the layer maps, `nagi capture _freeze` takes `grim -t ppm`
  of every monitor into `$XDG_RUNTIME_DIR/nagi/capture/freeze-XXXXXX` (0700) with the monitors
  and windows of that moment; the layer draws each frame under the dim, and confirming runs the
  command with `--frozen <dir>`, which cuts the file out of the frames (`nagi-capture.mjs crop`;
  nothing is shot) and removes the folder. Cancel, record or a delay remove or ignore it: both
  are of the live screen (`freezes()`). Turned on while open: the layer leaves, frames, returns.
  A cut at a fractional pixel, or across monitors of different scales, is nearest-neighbour and
  differs from grim's resampling in under 1 % of the pixels.
- Confirm: the layer runs the normal command at once (`--geometry` / `--address` + `--geometry` /
  `--output`, `--delay`, `--confirmed <monitor>:<ws>@<epoch ms>`), turns invisible and closes; the
  command waits for it to be gone (`cap_wait_layers`). **Nothing of the layer may reach the image.**
  It closes when the compositor **took** the empty frame: `CaptureWindow` follows that frame
  (`emptied`) and waits for a second one's swap. Closed one step earlier, Hyprland fades the last
  frame it had and the border was in 1 of 60 to 180 images: after a change here, check
  hundreds, on a plain colour (`magick … -format %k` says 1).
- **The image is of the moment it was confirmed (52b).** `cap_shoot_early` starts grim before
  anything slow (node, settings, names): into a private `shot-*` folder, named and copied after.
  Confirm → image: ~35 ms in nested (it was ~550). A switch, a closed window or a moved pointer
  after that changes nothing; a window is shot as the rectangle that was highlighted. Keep it so:
  no node, no settings read, nothing optional before `cap_shoot`.
  In the first ~50 ms there is no image yet: a switch then counts as one already running, and the shot
  is of where it went, still (`cap_shot_moved` takes it again if a switch got into it; the log says
  "taken again"). `tests/nested/capture-switch.test.mjs` proves it by colour (opt-in).
- Private folders in `$XDG_RUNTIME_DIR/nagi/capture`: `freeze-*`, `shot-*`, each with an `owner`
  (`<pid> <start>`: the shell while the selection is open, then the command). A command removes its
  own; `cap_sweep` only those whose owner died. Never `rm` them by pattern (it lost the first of two
  frozen captures in a row).
- `record` has no window mode: a window is recorded as its rectangle (it isn't followed).
- Window mode: the windows are read from Hyprland when the layer opens and again after a
  workspace or window change under it (frozen: those of the frame); stacking is guessed
  (`windowsOnScreen`: special, fullscreen, floating, tiled, then recency).
- Region: drag draws, corners resize, a drag inside moves; Enter or a double click inside
  confirms. The last confirmed region opens selected again (Enter repeats it) **only when it
  lies wholly on the focused monitor** (`rememberedRegion`): restored on another one, Enter
  captured a screen nobody was looking at (38a). Arrows 1 px
  (Shift 10), Ctrl + arrows resize. Window / screen: a click or Enter.
- Keys: R W S (mode), Space (next mode), C V (capture / record), A (audio: the system's sound,
  record only), M (mic, record only: beside audio or without it; no microphone: the chip says "no mic"),
  B (camera window, record only; this recording only, like F),
  D (delay 0 / 3 / 5 / 10 s), F (freeze), Esc.
- Mode bar: centred `capture.barMargin` over the bottom edge, plus an autohide dock that shows
  (`ScreenInsets`). A selection (or window) within `capture.barAvoidGap` of it puts it just over
  the selection; one too tall for that leaves it at the bottom (`barPlacement`). The change is
  logged (`capture: mode bar over the selection` / `at the bottom`).
- Remembered: `$NAGI_STATE_DIR/capture.json` `{mode, record, audio, mic, delay, region}`. Sizes shown are
  logical px (as `--geometry`); the file has them times the monitor's scale.
- `NAGI_DRY_RUN=1` in the shell: confirming only logs `capture: would run: …`.
- Testing in nested: `nested pointer` in click mode (`dblclick` for the double click); wait for a `scale: capture … mapped
  again` after a `nested shot` before clicking (≈1 s).

## Countdown (`--delay`)

- `nagi capture|record … --delay <s>` with the shell running: `captureCountdown(s, pid, kind)`,
  then `sleep & wait` with a TERM trap. `CaptureCountdown.qml` (namespace
  `nagi-capture-countdown`, OSD sizes and place, exclusive keyboard) shows 3, 2, 1.
- Cancel: Esc on it, a click on it, or `nagi capture cancel` (IPC `captureCancel`): the shell
  sends TERM to that `nagi` process, which prints "capture cancelled" and takes nothing.
- Its last `motion.captureHide` ms it is drawn invisible; `cap_wait_layers` waits for it too.
- Without the shell: a plain sleep, as before.
- Testing: `wtype` does not reach this layer in nested (the selection layer it does reach; not
  understood, see 26c). Esc is a manual test; use `nagi capture cancel` or a pointer click.

## Configuration, the settle and the log

- `nagi capture config get [<key>] [--json]` / `set <key> <value|default>`: `folder`,
  `recordings-folder`, `copy`, `copy-recordings`, `freeze` (`settings.json capture.*`, written
  through `nagi settings`; folders: full path or `~/…`). `get` of a folder prints the one in use.
- A workspace slides in for 350 ms: a shot then shows two workspaces. At each switch the shell
  writes when it is over (`motion.captureSettle`) and when it began to `$XDG_RUNTIME_DIR/nagi/settle-<instance>`;
  `cap_settle` waits for it before shooting, freezing or recording.
- **Debug log** `$NAGI_STATE_DIR/capture.log` (`~/.local/state/nagi/`), one line per capture
  (`logLine`): time, shot / record, mode, region, the monitors under it with their workspace and
  scale, the focused monitor, `source fresh | frozen (frame of …)`, then (38b) `file <path> sha
  <12 hex>`, `frame <sha of the frozen frames> <folder>` (frozen only), `preview <sha>` (what the
  notice shows: the file). A second line a moment later, `clipboard | file … | copied <sha> |
  read back <sha> | match | DIFFERENT` (`wl-paste` after `wl-copy`: a manager that puts an older
  selection back shows as DIFFERENT; a capture that comes sooner has the pending ones read first,
  `cap_clip_flush`, and one it still beat says `newer capture`). 43a adds, for an image: `opened <monitor> ws <id> at <time>`
  (the layer's opening; the shell passes `--opened <monitor>:<ws>@<time>`), `image <start>-<end>`
  (grim, fresh only; frozen: `frame of`) and `switch over <time>` (the settle file: when the last
  workspace switch ended; `(AFTER the image)` when grim ran before that, `(it began after the image)` when it changed nothing). 52b:
  `confirmed <monitor> ws <id> at <time> (<n> ms later)`, n to the image; without the layer `asked
  at …` (the command's start, or the countdown's zero). An image of the wrong workspace is `confirmed`
  and `on` naming different ones. Nothing of the image. A
  frozen window capture is logged as its region. The shell's `capture:` lines (journal) say on
  which monitor the layer opened and whether the remembered region came back.

- 43a, "an image of another workspace": it was the time between confirming and grim (52b, above): a
  switch in that half second got into the image.
  `dev/nested/capture-ws-loop.sh setup|run` repeats it: solid terminals per workspace, switch, wait,
  capture, check the pixel of file and clipboard. Known: Hyprland's screencopy hands back the
  **last presented frame**; a nested output that draws nothing (hidden outer window, no
  `render_unfocused`) gives an old picture while `hyprctl` names the new workspace.

## Screenshots

- `nagi capture region|window|screen [options]` (`nagi --help`), grim. `region` takes
  `--geometry "X,Y WxH"`; without it the selection layer, or slurp with no shell. slurp's layer
  (`selection`) has `no_anim` in `default/hypr/animations.lua`, else its border is in the shot.
- `window`: the active one or `--address`; only a window that is on screen. grim takes the
  rectangle, so whatever covers it is in the shot.
- `nagi capture edit <picture>`: satty on a saved picture, saving `…-edited.png`, then `…-edited-2.png`… (`cap_edited`: satty writes
  over a file without asking, and saves late, so a name given once isn't given again until logout) (the notification's
  Edit; the launcher's Screenshots uses it).
- Folder: `$NAGI_CAPTURES_DIR` (tests), else `capture.folder`, else `<xdg PICTURES>/Screenshots`
  (`~/Pictures` when xdg answers `$HOME`). Name: `capture-YYYY-MM-DD_HH-MM-SS.png` (`-2`, `-3`… when taken).
- Default: saved and copied (`capture.copy`; `--copy` / `--no-copy` over it). `--edit`: satty, saving to `…-edited.png`. `--no-save`: the file
  lives in `$XDG_RUNTIME_DIR/nagi/capture` only as long as needed (with `--edit`: until logout).
- Before shooting, the command waits (≤ 1 s) for the Nagi menu's and the selection's layers
  to be gone.
- The path is printed on stdout.

## Recording

- `nagi record region|screen [--geometry …] [--output …] [--audio] [--mic] [--delay <s>]`,
  `stop`, `status [--json]`, `folder`. gpu-screen-recorder, else wf-recorder; `NAGI_RECORDER` forces one.
  wf-recorder takes one audio source (`--audio` or `--mic`).
- A region over two monitors is refused (`recordRegionError`): both recorders take one monitor's
  picture. wf-recorder's odd sizes are cut to even ones (`-F crop`): yuv420p has no odd ones.
- While one runs the idle stages don't (`lock-idle.md`).
- The preview picture, the copy and the camera's place are optional: none of them may end the script
  (`set -e`) before the notice "Recording saved" / "Screenshot saved".
- Folder: `$NAGI_RECORDINGS_DIR`, else `capture.recordingsFolder`, else `<xdg VIDEOS>/Recordings`.
- `capture.recordingCopy` (default off): the finished file goes to the clipboard as
  `text/uri-list` (`wl-copy`); the notice says "Recording copied". Name:
  `recording-YYYY-MM-DD_HH-MM-SS.mp4`.
- One at a time (`record.lock`). A detached supervisor (`nagi record _run`) owns the recorder:
  it writes the state, and when the recorder ends (stop, or on its own) removes it and notifies.
- `stop` sends INT and waits ≤ 10 s; it never KILLs (the file would be lost). Not recording:
  says so, exit 0.
- `discard`: `record.discard` beside the state, then as `stop`; the supervisor deletes the file,
  writes `discarded` and notifies nothing. `confirm-discard` opens the shell's dialog first
  (IPC `recordConfirmDiscard`, `Dialogs.ask`); the panel's Discard uses it.
- `pause` / `resume`: gpu-screen-recorder only (SIGUSR2 toggles it); `record.json` keeps
  `paused`, `pausedAt`, `pausedTotal`, so the clock stops (`recordElapsed`). wf-recorder: refused.
- State: `$NAGI_STATE_DIR` (default `${XDG_STATE_HOME:-~/.local/state}/nagi`) `record.json`,
  there only while recording: `{pid, pidStart, started (epoch s), file, mode, recorder, audio,
  mic, geometry, output, paused, pausedAt, pausedTotal}`. A reader must not trust the file alone (a killed supervisor leaves it): ask
  `nagi record status --json` (`{recording, …, elapsed}`). Beside it: `record.log` (the
  recorder's output), `record.result`.

## Camera window (38c; replaces 38b's embedded camera)

- The camera is **a window of its own**: mpv, app id and title `nagi-camera`, over the other
  windows, draggable, in the recording because it is part of the screen. The recorder gets no
  camera (`recorderArgv` has none; wf-recorder takes the window too).
- Hyprland rule `nagi-camera` in `default/hypr/windows.lua`: float, pin (every workspace), no
  initial focus, no border, no shadow, no animation. The shell hides it from alt-tab, overview and
  dock (`Windows.qml` skips `isAuxiliary(appId)`, `services/js/windows.js`).
  **No `keep_aspect_ratio` rule**: it locked mpv's first 16:9 frame; mpv itself keeps the
  camera's aspect (`--keepaspect-window`, and `--force-window` left out so the window maps with the
  first frame, not before).
- mpv (`cameraMpvArgv`): `--profile=low-latency --untimed --no-cache --no-audio --no-border
  --no-osc --autofit=<width> --wayland-app-id=nagi-camera --vf=hflip` (mirror) on `av://v4l2:/dev/videoN`;
  `--input-conf` (`cameraInputConf`): left press left to mpv's own window dragging, Esc / q close.
  Width = 15 % (small) / 25 % (medium) of the focused monitor's logical width; height follows the camera.
  Resize: Hyprland's `SUPER` + right drag (or the edge, `resize_on_border`); mpv letterboxes, never stretches.
- Lifecycle (bin/nagi, `cam_*`): `cam_open` starts a detached supervisor (`nagi capture camera _run`):
  mpv, then waits for its window, places it (`cameraPlace`), `alter_zorder top`, writes `camera.ready`,
  then every 0.4 s reads the window and saves its position once it stops moving and at the end.
  `cam_close` TERMs the supervisor (which saves, ends mpv). State in `$NAGI_STATE_DIR`: `camera.run`
  (`<pid> <start>`), `camera.ready`, `camera.json` (`{"<monitor>": {x, y}}`: offsets from the monitor's
  corner, logical px; the monitor holding the window's centre), `camera.log` (mpv's output).
- Position: remembered per monitor; none yet: the setting's corner of the monitor, or of the **region**
  being recorded; always clamped into the monitor. Recording a region, a remembered place outside it
  gives the region's corner this time only (the remembered place is kept; the supervisor saves only
  what you drag), so the camera is always in the video.
- `nagi record … --camera` (and the bar's chip, key B) opens it after the countdown, before the
  recorder starts, and `record _run` closes it when the recorder ends (stop, discard, failure):
  never open without a recording, except a preview. `nagi capture camera preview` opens it alone (again,
  or Esc on it: closes); `camera close` closes it.
- Settings > Capture > Recordings: `camera` (default for each recording; requires mpv), `cameraDevice`,
  `cameraCorner` (first corner), `cameraSize`, `cameraMirror`. Config keys as before.
- `nagi capture camera list [--json]` (read from `/sys/class/video4linux`, `NAGI_V4L_DIR` for tests;
  nothing opens a device), `on | off`, `options`, `preview`, `close`.
- Nested: **never a real camera**. `NAGI_NESTED=1` without `NAGI_CAMERA_SOURCE` refuses; test with
  `NAGI_CAMERA_SOURCE='av://lavfi:testsrc2=size=640x480:rate=15'` (mpv with a test pattern). `record start`
  refuses in nested, so the recording lifecycle is tested with `record _run` and a fake recorder
  (`NAGI_RECORD_CAMERA=true`), and in `tests/system/capture-cli.test.mjs` with mpv and hyprctl shims.
- Icon: `webcam` (`shell/icons/icons.json`), the mode bar's camera chip. `camera` stays the photo camera.
- Tests: `tests/services/capture.test.mjs` (mpv's line, placement, remembering), `capture-cli.test.mjs`.

## Recording chip and panel

- `applets/recording`, a "fixed" applet (like 凪) the bar draws first in its right section;
  hidden unless recording. Its state is `services/Recording.qml`: `record.json` read every
  `recording.poll` ms, the recorder's pid checked against `pidStart` (`/proc/<pid>/stat`,
  `procStartTime`) and the file's size read. A dead recorder with the file left behind (its
  supervisor killed too): the service removes the file and the chip goes.
- Panel (canvas "clique no chip"): "Recording" 録 ("Paused"), time + size, the summary line
  (`recordSummary`), Stop and save · Pause / Resume (gpu-screen-recorder) · Discard (asks).
- Testing without recording anything: run the real supervisor with a fake recorder, a script
  named `gpu-screen-recorder` that writes an ffmpeg test pattern (`nested run sh -c 'setsid -f
  nagi record _run <file> region true false "X,Y WxH" "" <fake> -o <file>'`). Test the
  countdown with `capture`.

## Notifications and the OSD

- A saved file notifies through `notify-send`: app "Capture" / "Recording", title
  "Screenshot copied" (saved and copied) / "Screenshot saved" / "Recording saved", the path with
  `~` (`doneNotice`). Hint `x-nagi-preview` (the image; a video: its first frame from ffmpeg in
  `$XDG_RUNTIME_DIR/nagi/capture`, else no preview): the Nagi toast shows it big
  (`notification.previewHeight`). Actions: `default` (a click on the card: `nagi open <file>`),
  `edit` (images; satty), `folder` (`nagi open --folder`). A detached `nagi capture _notify`
  waits for the click. Another notification server (Omarchy's) shows the file as the icon.
- Copied without a file (`--no-save`): the OSD "Screenshot copied  W × H" (IPC `captureOsd`,
  `Osd.capture`); no shell: a plain notification.
