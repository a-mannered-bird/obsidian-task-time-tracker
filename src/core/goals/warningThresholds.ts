import { formatGoalMinutes } from 'core/model/goals'

export type WarningUnit = 'minutes' | 'percent'

/** "5m before" the target, or "at 80%" of it. */
export type WarningThreshold = { unit: WarningUnit; value: number }

/** The threshold a new row starts with. */
export const NEW_WARNING: WarningThreshold = { unit: 'minutes', value: 5 }

/** What a share is taken of: a goal's target, or an estimate. */
export type WarningBase = 'target' | 'estimate'

export function warningUnitNames(
	base: WarningBase
): Record<WarningUnit, string> {
	return { minutes: 'min before', percent: `% of ${base}` }
}

const WARNING_STEPS: Record<WarningUnit, number> = {
	minutes: 1,
	percent: 5,
}

const LARGEST_SHARE = 99

/**
 * A step of the stepper: a minute, or 5% onto a multiple of 5 (82% goes to
 * 85% or 80%), never under 1 nor, for a share, over 99%.
 */
export function stepThreshold(
	threshold: WarningThreshold,
	direction: 1 | -1
): WarningThreshold {
	const step = WARNING_STEPS[threshold.unit]
	const onGrid =
		direction === 1
			? Math.floor(threshold.value / step) * step + step
			: Math.ceil(threshold.value / step) * step - step
	const largest = threshold.unit === 'percent' ? LARGEST_SHARE : Infinity
	return { ...threshold, value: Math.min(largest, Math.max(1, onGrid)) }
}

/** The same number in another unit, brought under 100 for a share. */
export function thresholdInUnit(
	threshold: WarningThreshold,
	unit: WarningUnit
): WarningThreshold {
	const largest = unit === 'percent' ? LARGEST_SHARE : Infinity
	return { unit, value: Math.min(largest, threshold.value) }
}

export function isWarningUnit(value: unknown): value is WarningUnit {
	return value === 'minutes' || value === 'percent'
}

/** A whole number above 0; a share also under 100, which would warn on reaching it. */
export function isValidThreshold({ unit, value }: WarningThreshold): boolean {
	return (
		Number.isInteger(value) && value > 0 && (unit === 'minutes' || value < 100)
	)
}

function isThreshold(value: unknown): value is WarningThreshold {
	return (
		typeof value === 'object' &&
		value !== null &&
		'unit' in value &&
		isWarningUnit(value.unit) &&
		'value' in value &&
		typeof value.value === 'number' &&
		isValidThreshold({ unit: value.unit, value: value.value })
	)
}

/**
 * Most time left first. A share and a duration only compare against a
 * target, which the settings do not have: shares come first, as a share
 * worth warning about usually leaves more than a few minutes.
 */
export function sortThresholds(
	thresholds: WarningThreshold[]
): WarningThreshold[] {
	const shares = thresholds
		.filter(({ unit }) => unit === 'percent')
		.sort((a, b) => a.value - b.value)
	const durations = thresholds
		.filter(({ unit }) => unit === 'minutes')
		.sort((a, b) => b.value - a.value)
	return [...shares, ...durations]
}

/** Saved warnings without the unreadable ones, sorted; null for no list. */
export function readThresholds(saved: unknown): WarningThreshold[] | null {
	if (!Array.isArray(saved)) return null
	return sortThresholds(saved.filter(isThreshold))
}

/** `at 80%`, `5m before`, joined; "No warnings" for none. */
export function describeThresholds(thresholds: WarningThreshold[]): string {
	if (thresholds.length === 0) return 'No warnings'
	return sortThresholds(thresholds)
		.map(({ unit, value }) =>
			unit === 'percent' ? `at ${value}%` : `${formatGoalMinutes(value)} before`
		)
		.join(', ')
}

/**
 * The minutes left at which a target of `target` minutes warns, most first.
 * A share is rounded to the minute, and thresholds landing on the same one
 * warn once. One leaving no room (as long as the target, or longer) is
 * skipped: it would warn as soon as the clock starts.
 */
export function warningMinutes(
	thresholds: WarningThreshold[],
	target: number
): number[] {
	const minutes = thresholds
		.filter(isValidThreshold)
		.map(({ unit, value }) =>
			unit === 'minutes' ? value : Math.round((target * (100 - value)) / 100)
		)
		.filter((left) => left > 0 && left < target)
	return [...new Set(minutes)].sort((a, b) => b - a)
}
