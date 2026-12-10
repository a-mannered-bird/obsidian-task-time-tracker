import type { PeriodNotes, PeriodRules } from 'core/goals/goalCards'
import { defaultAggregationRuleOf } from 'core/model/goals'

/** Weeks starting on Monday, metrics combining by their default rule. */
export const MONDAY_WEEKS: PeriodRules = {
	weekStart: 'monday',
	ruleOf: defaultAggregationRuleOf,
}

/** A note judged on its own: no other note of its periods. */
export const NO_OTHER_NOTES: PeriodNotes = { ...MONDAY_WEEKS, notes: [] }
