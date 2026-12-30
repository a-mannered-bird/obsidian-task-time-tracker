import { formatLocalDate } from 'core/model/time'
import type { DailyLog } from 'core/notes/dailyLogs'
import { isDayAhead, isSameDay } from 'core/notes/dailyNotes'
import { CountdownWatch } from 'core/goals/countdownWatch'
import { typeSoundChain, type SoundChain } from 'core/goals/goalSounds'
import type { WarningThreshold } from 'core/goals/warningThresholds'
import {
	DayShortWatch,
	describeDayShort,
	isStillShort,
	needsHistory,
	readToldDays,
} from 'core/plan/dayShort'
import { DAY_FIX_LABEL } from 'core/plan/dayFixes'
import { describeAccuracy } from 'core/plan/estimateAccuracy'
import {
	describeEstimateWarning,
	estimateCountdowns,
	estimateWarningSound,
	isEstimateNear,
	ownTaskWarnings,
	type EstimateCountdown,
} from 'core/plan/estimateWarnings'
import { ESTIMATE_STEP, snapEstimate } from 'core/plan/hourglass'
import { plannedBoundsOf, type BoundOverrides } from 'core/plan/plannedBounds'
import { planTasks } from 'core/plan/planTasks'
import type { PlanAlerts } from 'app/goals/goalAlerts'
import {
	hideKeptNotice,
	showKeptNotice,
	updateKeptNotice,
} from 'app/kit/keptNotice'
import { ACTION_NOTICE_DURATION, showNotice } from 'app/kit/notice'
import { changeAlerted } from 'app/vault/changeAlerts'
import { onPlannedBound } from 'app/vault/plannedBounds'
import type TaskTimeTracker from 'main'
import { fixDayNow, setEstimate } from './planActions'
import { dayRoomOf } from './planData'

/** Days this device told to be too short (local storage, not synced). */
const TOLD_DAYS_KEY = 'task-time-tracker-short-days'

const estimateNoticeId = (path: string, name: string) =>
	`estimate\n${path}\n${name}`
const dayNoticeId = (path: string) => `day-short\n${path}`

/**
 * The Plan tab's alerts, open or not: an estimate running out while its
 * clock runs, how it turned out once its task is completed, and the day
 * getting too short for what is left to do. When to
 * look, and which note, is the goal alerts' business.
 */
export function createPlanAlerts(plugin: TaskTimeTracker): PlanAlerts {
	const { app, dailyLogs, vaultTasks } = plugin
	const estimates = new CountdownWatch()
	const days = new DayShortWatch(
		readToldDays(app.loadLocalStorage(TOLD_DAYS_KEY)),
		(told) => app.saveLocalStorage(TOLD_DAYS_KEY, told)
	)
	/** The tasks warned about, by note: their notices close by themselves. */
	const warned = new Map<string, Set<string>>()
	/** The start and end set in the tab for each note, as last seen. */
	const seenBounds = new Map<string, BoundOverrides>()
	/** The notes waiting for the others to be read. */
	const waiting = new Set<string>()

	function thresholdsOf({ name }: EstimateCountdown): WarningThreshold[] {
		const { taskEstimateWarnings, estimateWarnings } = plugin.settings
		return ownTaskWarnings(taskEstimateWarnings, name) ?? estimateWarnings
	}

	async function raise(log: DailyLog, name: string) {
		// The estimate when the button is clicked, not when the notice showed.
		const latest = await dailyLogs.loadFile(log.file)
		const task =
			latest &&
			planTasks(latest.tasks, new Date()).find((row) => row.name === name)
		if (!task || task.estimate === null) return
		await setEstimate(
			plugin,
			log.file,
			name,
			snapEstimate(task.estimate + ESTIMATE_STEP)
		)
	}

	function checkEstimates(
		log: DailyLog,
		now: Date,
		before: DailyLog | null,
		quiet: boolean
	): SoundChain {
		const { path } = log.file
		const items = estimateCountdowns(log.tasks, now)
		const warnings = estimates.observe(
			path,
			items,
			before && estimateCountdowns(before.tasks, now),
			thresholdsOf
		)
		const names = warned.get(path) ?? new Set<string>()
		warned.set(path, names)
		for (const name of names) {
			const item = items.find((other) => other.name === name)
			const id = estimateNoticeId(path, name)
			if (item && isEstimateNear(item, thresholdsOf(item))) {
				updateKeptNotice(id, describeEstimateWarning(item))
				continue
			}
			names.delete(name)
			hideKeptNotice(id)
		}
		if (quiet) return []
		for (const item of warnings) {
			const { name } = item
			showKeptNotice(
				estimateNoticeId(path, name),
				describeEstimateWarning(item),
				[
					{
						label: `Raise by ${ESTIMATE_STEP}m`,
						run: () => void raise(log, name),
					},
				]
			)
			names.add(name)
		}
		if (before && warnings.length > 0) changeAlerted(path)
		const { typeSounds, taskEstimateSounds } = plugin.settings
		return estimateWarningSound(
			warnings.map(({ name }) => name),
			typeSounds,
			taskEstimateSounds
		)
	}

	function checkDay(
		log: DailyLog,
		now: Date,
		before: DailyLog | null,
		quiet: boolean
	): SoundChain {
		const id = dayNoticeId(log.file.path)
		if (!plugin.settings.warnDayShort) {
			hideKeptNotice(id)
			return []
		}
		const overrides = plannedBoundsOf(plugin.settings.plannedDayBounds, log)
		if (!vaultTasks.isReady && needsHistory({ ...log, now, ...overrides })) {
			void checkDayOnceRead(log)
			return []
		}
		// One set on another device comes with the synced settings.
		const { path } = log.file
		const seen = seenBounds.get(path)
		const boundsMoved =
			seen !== undefined &&
			(seen.startOverride !== overrides.startOverride ||
				seen.endOverride !== overrides.endOverride)
		seenBounds.set(path, overrides)
		const room = dayRoomOf(plugin, log, now)
		const warns = days.observe(
			formatLocalDate(log.date),
			room,
			before && dayRoomOf(plugin, before, now),
			quiet || boundsMoved
		)
		if (!isStillShort(room, isSameDay(log.date, now))) hideKeptNotice(id)
		else if (warns)
			showKeptNotice(id, describeDayShort(room), [
				{
					label: 'Open plan',
					run: () => void plugin.openTodayTab('plan'),
				},
				...room.fixes.map(({ kind }) => ({
					label: DAY_FIX_LABEL[kind],
					run: () => void fixDayNow(plugin, log.file, kind),
				})),
			])
		else updateKeptNotice(id, describeDayShort(room))
		return warns ? typeSoundChain('day-short', plugin.settings.typeSounds) : []
	}

	/**
	 * The usual start and end of day come from the other notes, read on first
	 * need only, and not at all for a day without estimates.
	 */
	async function checkDayOnceRead({ file }: DailyLog) {
		if (waiting.has(file.path)) return
		waiting.add(file.path)
		await vaultTasks.ensureBuilt().finally(() => waiting.delete(file.path))
		const latest = await dailyLogs.loadFile(file)
		// Emptied meanwhile (another folder of notes): the next tick asks again.
		if (!latest || !vaultTasks.isReady) return
		plugin.sounds.play(checkDay(latest, new Date(), null, false))
	}

	// The tab shows what the new start or end changes: known without a notice.
	plugin.register(
		onPlannedBound((path) => {
			const file = plugin.app.vault.getFileByPath(path)
			if (!file) return
			void dailyLogs.loadFile(file).then((log) => {
				// Planned ahead: nothing to warn of before its day.
				if (!log || isDayAhead(log.date, new Date())) return
				checkDay(log, new Date(), null, true)
			})
		})
	)

	return {
		check(log, now, before, quiet) {
			const accuracy =
				before && !quiet && describeAccuracy(before.tasks, log.tasks, now)
			if (accuracy) {
				showNotice(accuracy, ACTION_NOTICE_DURATION)
				changeAlerted(log.file.path)
			}
			const estimateSound = checkEstimates(log, now, before, quiet)
			const daySound = checkDay(log, now, before, quiet)
			return estimateSound.length ? estimateSound : daySound
		},
		forget: (path) => estimates.forget(path),
		leave(path) {
			for (const name of warned.get(path) ?? [])
				hideKeptNotice(estimateNoticeId(path, name))
			warned.delete(path)
			hideKeptNotice(dayNoticeId(path))
		},
	}
}
