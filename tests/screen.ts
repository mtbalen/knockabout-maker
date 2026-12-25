// Several Firefoxes on one screen starve each other of frames, for seconds at a time: docs/decisions/shell.md. So under
// scripts/screens.sh, as on GitHub, each worker of Playwright gives its browsers a screen of their own. A configuration
// imports this for what it does; the number is only there once Playwright has started the worker.
const { TEST_SCREENS, DISPLAY, TEST_PARALLEL_INDEX } = process.env
if (TEST_SCREENS && DISPLAY && TEST_PARALLEL_INDEX)
  process.env.DISPLAY = `${DISPLAY.replace(/\.\d+$/, '')}.${Number(TEST_PARALLEL_INDEX) % Number(TEST_SCREENS)}`
