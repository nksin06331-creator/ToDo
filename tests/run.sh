#!/usr/bin/env bash
# 業務ノートのテストをまとめて流す。使い方：bash tests/run.sh（先に python3 tools/build.py）
# 必要なもの：Node.js と Playwright（Chromium）
# テストは互いに独立しているので、同時に JOBS 本（既定 3）ずつ流す。1 本ずつにしたいときは JOBS=1 bash tests/run.sh
cd "$(dirname "$0")"
mkdir -p gn/shots ag/shots
JOBS=${JOBS:-3}
OUT=$(mktemp -d)
TESTS="gn/test gn/v2run-test gn/qa-test gn/fill-test gn/v2-test gn/motion-test gn/motion-rm gn/tip2-test
  gn/find-test gn/color-test gn/link-sync-test gn/sheet-test gn/gcal-test
  ag/ag ag/aw-test ag/mv ag/soft-test ag/pick-test ag/wx-geo ag/ai2-test ag/ai3-test ag/ai4-test ag/view-test ag/del-check
  ag/irai-test ag/irai-list-test ag/irai-paste-test ag/dd-time-test ag/ai-pin-test ag/ai-mind-test ag/lv-test ag/lv-tap-test ag/link-test ag/ai-read-test ag/fix1221-test ag/ask-test ag/cal-phone-test ag/done-test ag/ai-live-test ag/shift-test ag/work-test ag/nav-test ag/sc-test"
# 時間の待ち合わせに敏感な 2 本は、ほかと同時に流すと落ちることがあるので、最後に 1 本ずつ流す
SERIAL="gn/photo-test gn/ai-test ag/wx-test"
one() { timeout 400 node "$1.js" > "$2/$(echo "$1" | tr / _).txt" 2>&1; }
export -f one
printf '%s\n' $TESTS | xargs -P "$JOBS" -I{} bash -c 'one "$1" "$2"' _ {} "$OUT"
for t in $SERIAL; do one "$t" "$OUT"; done
TESTS="$TESTS $SERIAL"
fail=0
for t in $TESTS; do
  r=$(cat "$OUT/$(echo "$t" | tr / _).txt")
  ok=$(echo "$r" | grep -c '^OK'); ng=$(echo "$r" | grep -c '^FAIL')
  echo "$t: OK $ok FAIL $ng"
  echo "$r" | grep -E '^FAIL|Error' | head -5
  [ "$ng" -gt 0 ] && fail=1
  [ "$ok" -eq 0 ] && [ "$ng" -eq 0 ] && { echo "  （結果なし）"; fail=1; }
done
rm -rf "$OUT"
for a in gn/v1-audit gn/v2-audit; do echo "$a:"; timeout 400 node "$a.js" 2>&1 | grep -E 'errors|"o":true' | head -6; done
exit $fail
