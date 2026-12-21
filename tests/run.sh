#!/usr/bin/env bash
# 業務ノートのテストをまとめて流す。使い方：bash tests/run.sh（先に python3 tools/build.py）
# 必要なもの：Node.js と Playwright（Chromium）
cd "$(dirname "$0")"
mkdir -p gn/shots ag/shots
fail=0
for t in gn/test gn/v2run-test gn/qa-test gn/fill-test gn/v2-test gn/motion-test gn/motion-rm gn/tip2-test \
         gn/find-test gn/color-test gn/link-sync-test gn/photo-test gn/sheet-test gn/gcal-test gn/ai-test \
         ag/ag ag/aw-test ag/mv ag/soft-test ag/pick-test ag/wx-test ag/wx-geo ag/ai2-test ag/ai3-test ag/ai4-test ag/view-test ag/del-check ag/irai-test ag/irai-list-test ag/irai-paste-test ag/dd-time-test ag/ai-pin-test ag/ai-mind-test ag/lv-test ag/lv-tap-test ag/link-test ag/ai-read-test; do
  r=$(timeout 400 node "$t.js" 2>&1)
  ok=$(echo "$r" | grep -c '^OK'); ng=$(echo "$r" | grep -c '^FAIL')
  echo "$t: OK $ok FAIL $ng"
  echo "$r" | grep -E '^FAIL|Error' | head -5
  [ "$ng" -gt 0 ] && fail=1
done
for a in gn/v1-audit gn/v2-audit; do echo "$a:"; timeout 400 node "$a.js" 2>&1 | grep -E 'errors|"o":true' | head -6; done
exit $fail
