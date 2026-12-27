// Every test file imports this first: the session's NAGI_PATH (and the nested run's) must not
// leak into what the tests spawn, or bin/nagi runs from another checkout (the main repo, from a
// worktree). Without it bin/nagi finds the repo it sits in.
delete process.env.NAGI_PATH
// State guard (45d): every process a test spawns inherits this, and shell/launcher/lib/paths.mjs
// then refuses a state, cache or trash folder that resolves inside the REAL home. A test that
// forgets to redirect one (a Math test once wrote to ~/.local/state/nagi/math) fails instead.
process.env.NAGI_TEST_GUARD = "1"
// The clock's format follows the locale (settings.json clock.*, "auto"): one for every machine
delete process.env.LC_ALL
delete process.env.LC_TIME
process.env.LANG = "C.UTF-8"
