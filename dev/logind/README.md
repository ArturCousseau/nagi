# Fake login1 (nested idle tests only)

`fake-login1` owns `org.freedesktop.login1` on the nested session's **private** bus (it
refuses to run without `NAGI_NESTED=1` or on the real user bus). It answers only what
`bin/nagi-logind` asks (`Manager.GetSession`, `GetSessionByPID`, the
`InhibitDelayMaxUSec` property: 5 s) and emits signals on request:

| `emit` | Signal |
|---|---|
| `lock` | `Session.Lock` on `/org/freedesktop/login1/session/nagi_test` |
| `unlock` | `Session.Unlock` on the same session |
| `sleep` | `Manager.PrepareForSleep(true)` |
| `resume` | `Manager.PrepareForSleep(false)` |

```
dev/bin/nagi-dev nested logind-test on            # start it, restart the shell on it
dev/bin/nagi-dev nested logind-test emit lock     # lock | unlock | sleep | resume
dev/bin/nagi-dev nested logind-test off           # stop it, the shell reads the real login1
```

`on` restarts the nested shell with `NAGI_LOGIND_BUS=session` (honoured only with
`NAGI_NESTED=1`): its `nagi-logind` reads login1 from the session bus. The sleep inhibitor it
holds is still the real one (`systemd-inhibit --list` shows it, and `sleep` releases it).
Why: the real Lock signal can't be sent in tests. The nested session shares the real login
session, so `loginctl lock-session` would lock the real session too.

Needs Python 3 and PyGObject (`python-gobject`); dev only, the product doesn't use them.
