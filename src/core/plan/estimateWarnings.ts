import { formatGoalMinutes } from 'core/model/goals'
import { NOTICE_ICON, noticeTask } from 'core/model/noticeText'
import type { Task } from 'core/model/types/tasks'
import type { Countdown } from 'core/goals/countdownWatch'
import {
	ownTaskSound,
	soundChain,
	type SoundChain,
	type TaskOwnSound,
	type TypeSounds,
} from 'core/goals/goalSounds'
import {
	readThresholds,
	warningMinutes,
	type WarningThreshold,
} from 'core/goals/warningThresholds'
import { planTasks } from './planTasks'

/**
 * A share rather than minutes: estimates run from a few minutes to half a
 * day, and an estimate is a guess to revise, not a limit to stop at. The
 * last fifth leaves time to wrap up a long task or raise its estimate, and
 * keeps a short one from warning as soon as it starts.
 */
export const DEFAULT_ESTIMATE_WARNINGS: WarningThreshold[] = [
	{ unit: 'percent', value: 80 },
]

/** The general setting, and the title of its dialog. */
export const ESTIMATE_WARNINGS_NAME = 'Warnings before an estimate runs out'

/** The saved warnings before every estimate, the default when unreadable. */
export function readEstimateWarnings(saved: unknown): WarningThreshold[] {
	return readThresholds(saved) ?? DEFAULT_ESTIMATE_WARNINGS
}

/** A task's own warnings, replacing the general ones; empty: no warnings. */
export type TaskOwnWarnings = { name: string; thresholds: WarningThreshold[] }

export function readTaskWarnings(saved: unknown): TaskOwnWarnings[] {
	if (!Array.isArray(saved)) return []
	return saved.flatMap((value: unknown) => {
		if (typeof value !== 'object' || value === null) return []
		if (!('name' in value) || typeof value.name !== 'string') return []
		const thresholds = readThresholds(
			'thresholds' in value ? value.thresholds : null
		)
		return thresholds ? [{ name: value.name, thresholds }] : []
	})
}

/** The task's own warnings; null when it follows the general ones. */
export function ownTaskWarnings(
	taskWarnings: readonly TaskOwnWarnings[],
	name: string
): WarningThreshold[] | null {
	return taskWarnings.find((entry) => entry.name === name)?.thresholds ?? null
}

/** A task's estimate as the countdown of its running clocks. */
export type EstimateCountdown = Countdown & {
	name: string
	target: number
	left: number
	spent: number
}

/** The estimates of the day's tasks; a ticked task's is over. */
export function estimateCountdowns(
	tasks: readonly Task[],
	now: Date
): EstimateCountdown[] {
	return planTasks(tasks, now).flatMap(
		({ name, estimate, spent, running, done }) =>
			estimate === null
				? []
				: {
						id: name,
						name,
						target: estimate,
						left: estimate - spent,
						spent,
						running,
						open: !done && spent < estimate,
					}
	)
}

/**
 * Whether a warning given for the estimate still holds: its clock runs, and
 * the estimate was not raised out of reach of its warnings.
 */
export function isEstimateNear(
	{ running, target, left }: EstimateCountdown,
	thresholds: WarningThreshold[]
): boolean {
	return (
		running && warningMinutes(thresholds, target).some((mark) => mark >= left)
	)
}

/** The notice of an estimate running out, and once it is reached. */
export function describeEstimateWarning({
	name,
	target,
	left,
	spent,
}: EstimateCountdown): string {
	const state =
		left > 0
			? `${formatGoalMinutes(left)} left of your estimate`
			: 'Estimate reached'
	return `${NOTICE_ICON.timeLeft} ${state}: ${noticeTask(name)} · ${formatGoalMinutes(spent)} of ${formatGoalMinutes(target)}.`
}

/**
 * The one sound the estimates running out play, if any: each task's own,
 * else the general one, the muted ones left out first; a task with a sound
 * of its own wins, as among goals.
 */
export function estimateWarningSound(
	names: readonly string[],
	sounds: TypeSounds,
	taskSounds: readonly TaskOwnSound[]
): SoundChain {
	const general = sounds['estimate-near']
	const audible = names.flatMap((name) => {
		const own = ownTaskSound(taskSounds, name)
		const choice = own ?? general
		return choice === 'none' ? [] : [{ own, choice }]
	})
	const played = audible.find(({ own }) => own !== null) ?? audible[0]
	if (!played) return []
	return soundChain(
		played.choice,
		'estimate-near',
		played.own === null ? null : general
	)
}
