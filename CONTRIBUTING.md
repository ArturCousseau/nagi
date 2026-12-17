# Contributing

Nagi is a personal project, in daily use on one laptop. It comes without any promise of
support, so please read this before opening anything.

- **Ideas and bugs go to [Discussions](../../discussions).** Describe what you saw or what
  you would like, and what machine you run it on. Nothing else is needed at first.
- **Issues are only for the maintainer.** They are the work list; an issue opened by someone
  else may be closed or converted into a Discussion.
- **Pull requests need a Discussion first.** Agree on the idea there, then open the PR and
  link it. A PR without a Discussion may be closed without a review.

If a PR is welcome: keep it small, follow the rules in [AGENTS.md](AGENTS.md) (tokens only
in `themes/`, text through `Label`, UI text in English), and run `node --test tests/` and
`dev/bin/nagi-dev check` before pushing. Tests never touch your real session: use the fakes
described in `docs/agents/safety.md`.

Contributions are under the repo's licenses (see [README.md](README.md#license)).
