// The rules: spec 02, and 03 sections 2, 8, 10 and 12. One function for each phase that belongs here; sim/core calls
// them. Rulebooks are compiled once for each document (compile.ts), then run from engine.ts:
//   match.ts, conditions.ts   which Copies a condition picks
//   act.ts, actions.ts        how often an action runs, and what it does
//   tables.ts                 what a rule has picked so far
//   formula.ts, reads.ts      sums, and what they read from Copies
export { runRules } from './engine.ts'
export { rulesReplaced } from './replaced.ts'
export { commitSpeech, takeSpeechInput } from './speech.ts'
export { refreshTexts } from './texts.ts'
export { advanceTimers } from './timers.ts'
export type { WhyNot } from './trace.ts'
