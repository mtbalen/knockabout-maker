#!/bin/bash
# install-browser.sh <browser>: Playwright's browser and what it needs from Ubuntu, in five minutes or with one more try.
# Ubuntu's package server once stalled for 25 minutes, and the tests then had no time left. What has arrived is kept, so
# the second try goes on from there.
set -u
for try in 1 2; do
  timeout --kill-after=10 300 npx playwright install --with-deps "$1" && exit 0
  echo "::warning::Try $try to install $1 did not succeed in five minutes."
  # apt was started through sudo, and may still hold its lock.
  sudo pkill -x apt-get || true
  sleep 3
  sudo dpkg --configure -a || true
done
exit 1
