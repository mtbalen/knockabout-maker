#!/bin/sh
# Runs a command under Xvfb with four screens, one for each worker of Playwright: see tests/screen.ts.
size=1280x1024x24
export TEST_SCREENS=4
exec xvfb-run -a --server-args="-screen 0 $size -screen 1 $size -screen 2 $size -screen 3 $size" "$@"
