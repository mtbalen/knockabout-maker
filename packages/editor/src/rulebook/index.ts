// The Rulebook: spec 04 section 4. The shell shows <Rulebook> inside <BenchProvider> and hands RULEBOOK_COMMANDS to
// createBench as `rulebook`. What it can use from the shell is in RulebookProps, and all of it is optional.
export { RULEBOOK_COMMANDS } from './commands.ts'
export type { RulebookProps, SpeechPreview, StageQuestion } from './context.ts'
export { touchOf } from './overview.ts'
export { createMarks, type PlayMarks, type PlayPhase, type RuleMark, whyWords } from './play.ts'
export { Rulebook } from './Rulebook.tsx'
export { type WholeRule, wholeRule } from './whole.ts'
