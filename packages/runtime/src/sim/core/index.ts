// What the simulation folders may use. Import from here, not from the files beside it.
export {
  BUDGET_NAMES,
  BUDGETS,
  type BudgetName,
  COPIES_A_STEP,
  COPIES_ALIVE,
  JUICE_A_STEP,
  SPEECH_LINES,
  TEXT_LENGTH,
} from './budget.ts'
export * from './change.ts'
export { createCopy, settleNew } from './create.ts'
export * from './geometry.ts'
export type { InputFrame, InputState, PointerFrame, SpeechReply } from './input.ts'
export * from './kmath.ts'
export * from './numbers.ts'
export * from './text.ts'
export * from './world.ts'
