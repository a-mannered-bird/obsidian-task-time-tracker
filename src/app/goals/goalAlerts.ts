import type { DailyLog } from 'core/notes/dailyLogs'
import { isPastDay, isSameDay } from 'core/notes/dailyNotes'
import { countedInAllGoals, goalAlert } from 'core/goals/allGoals'
import { isDayOver } from 'core/goals/goalCards'
import { noteGoalCards } from 'core/goals/goalCrossings'
import {
	cardThresholds,
	runningTaskNames,
	warningSound,
} from 'core/goals/goalWarnings'
import { isRunning } from 'core/model/note'
import type TaskTimeTracker from 'main'
import {
	hideWarningNotices,
	showCrossingNotices,
	showWarningNotices,
} from './goalNotices'

/**
 * Goal sounds and notices, whether or not a daily view is open. Only the
 * notes not past yet (today's, and yesterday's until a later note exists,
 * for work going on past midnight) and the notes with a running clock are
 * watched: a bulk edit of past notes must not ring for each of them.
 */
export function registerGoalAlerts(
	plugin: TaskTimeTracker,
	/** Stops these tasks' clocks in the note tracking goes to. */
	stopTasks: (names: string[]) => Promise<void>
): void {
	const { app, celebration, dailyLogs, goalWatch: watch, warningWatch } = plugin

	function forget(path: string) {
		watch.forget(path)
		warningWatch.forget(path)
	}

	function isWatched(log: DailyLog, now: Date): boolean {
		if (log.tasks.some(isRunning)) return true
		if (log.date > now) return false
		const config = plugin.getDailyNotesConfig()
		if (!config) return isSameDay(log.date, now)
		const target = { date: log.date, path: log.file.path, file: log.file }
		return !isPastDay(app, config, target, now)
	}

	function check(log: DailyLog, now: Date, before: DailyLog | null = null) {
		const path = log.file.path
		if (!isWatched(log, now)) {
			forget(path)
			return
		}
		const cards = noteGoalCards(log, now)
		const beforeCards = before && noteGoalCards(before, now)
		const { crossings, released } = watch.observeChange(
			path,
			cards,
			beforeCards
		)
		const {
			typeWarnings,
			goalWarnings,
			typeSounds,
			goalWarningSounds,
			allGoalsLeftOut,
		} = plugin.settings
		const warnings = warningWatch.observe(path, cards, beforeCards, (card) =>
			cardThresholds(card, typeWarnings, goalWarnings)
		)
		const alert = goalAlert(crossings, cards, {
			dayEnded: log.dayEnd !== null,
			released,
			leftOut: allGoalsLeftOut,
			celebrate: plugin.settings.celebrateAllGoals,
			sounds: typeSounds,
			goalSounds: plugin.settings.goalSounds,
		})
		const day = {
			path,
			date: log.date,
			cards: countedInAllGoals(cards, allGoalsLeftOut),
			dayOver: isDayOver(log, now),
		}
		if (alert.celebrates) celebration.celebrate(day)
		else celebration.follow(day)
		// One sound per change: a crossing's wins over a warning's.
		plugin.sounds.play(
			alert.sound.length || alert.celebrates
				? alert.sound
				: warningSound(warnings, typeSounds, goalWarningSounds)
		)
		hideWarningNotices(
			cards.filter((card) => !card.running).map((card) => card.id)
		)
		showWarningNotices(warnings, ({ card }) => {
			void (async () => {
				// What runs when the button is clicked, not when the notice showed.
				const latest = await dailyLogs.loadFile(log.file)
				const names = latest ? runningTaskNames(card, latest.tasks) : []
				if (names.length) await stopTasks(names)
			})()
		})
		showCrossingNotices(alert.notices)
	}

	// Time goals of running clocks cross with time alone, without a change.
	async function tick(now: Date) {
		const logs = [
			await dailyLogs.loadByDate(now),
			...(await Promise.all(
				watch.paths.map((path) => {
					const file = app.vault.getFileByPath(path)
					return file ? dailyLogs.loadFile(file) : null
				})
			)),
		]
		const seen = new Set<string>()
		for (const log of logs) {
			if (!log || seen.has(log.file.path)) continue
			seen.add(log.file.path)
			check(log, now)
		}
	}

	plugin.register(
		dailyLogs.onChange((change) => {
			if (!change) return
			if (change.log) check(change.log, new Date(), change.previous?.log)
			else forget(change.path)
		})
	)
	plugin.register(plugin.clock.onTick((now) => void tick(now)))
	app.workspace.onLayoutReady(() => void tick(new Date()))
}
