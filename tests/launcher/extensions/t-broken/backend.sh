#!/usr/bin/env bash
# fails in every way: a crash, not JSON, too slow
case $(sed -n 's/.*"command":"\([a-z]*\)".*/\1/p' <<<"$1") in
  crash) echo "something broke" >&2; exit 3 ;;
  garbage) echo "this is not json" ;;
  late) sleep 5 ;;
esac
