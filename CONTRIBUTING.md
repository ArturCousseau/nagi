# Contributing

Nagi is a personal project, developed with AI (Claude Code) and tested only on my own laptop. It
comes without any promise of support, so please read this before opening anything.

- **Ideas, questions and bugs go to [Discussions](../../discussions).** Describe what you saw or what
  you would like, and what machine you run it on. Nothing else is needed at first.
- **Issues are only for the maintainer.** They are the work list; an issue opened by someone
  else may be closed or converted into a Discussion.
- **Pull requests need a Discussion first.** Agree on the idea there, then open the PR and
  link it. A PR without a Discussion may be closed without a review.

## Setting up

Installed from a release? It leaves out the tests and the development tools. `nagi dev setup` clones
the full repository (to `~/nagi`, or the folder you name) and says what is missing: the packages
of [packages-dev.txt](packages-dev.txt), and `./install.sh` of the clone if your session should run
from it. If you cloned Nagi, you have everything already.

`dev/bin/nagi-dev nested start` opens a separate Nagi session in a window, to try changes without touching
yours; `dev/bin/nagi-dev help` lists the rest. A new file is either part of Nagi (list it in
`dev/release/files.txt`) or goes to `dev/` or `tests/`, which releases leave out.

## Pull requests

If a PR is welcome: keep it small, follow the rules in [AGENTS.md](AGENTS.md) (tokens only
in `themes/`, text through `Label`, UI text in English), and run `node --test tests/` and
`dev/bin/nagi-dev check` before pushing. Tests never touch your real session: use the fakes
described in `docs/agents/safety.md`.

Contributions are under the repo's licenses (see [README.md](README.md#license)).
