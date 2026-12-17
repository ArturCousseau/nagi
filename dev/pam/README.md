# Test PAM services (nested lock screen only)

`dev/bin/nagi-dev nested pam-test <service>` copies these into the nested state dir (with this
folder's path filled in) and restarts the nested shell with `NAGI_LOCK_PAM_DIR` and
`NAGI_LOCK_PAM_SERVICE`. The shell and `bin/nagi` honour them only with `NAGI_NESTED=1`.
They never touch the real PAM stack or faillock. The test password is `nagitest` (no symbols: wtype and the br layout).

| Service | Conversation |
|---|---|
| `nagi-test-ok` | secret prompt → `nagitest` unlocks, anything else is a wrong password |
| `nagi-test-info` | an info message, then the same secret prompt |
| `nagi-test-hang` | secret prompt, then the check sleeps 30 s (the lock screen gives up at `lock.verifyTimeout`) |
| `nagi-test-deny` | an info message, then failure without a prompt |

`nagi-dev nested pam-test off` goes back to the real service (`login`).
