import type { DailyLog } from 'core/notes/dailyLogs'
import { isPastDay, isSameDay } from 'core/notes/dailyNotes'
import { goalAlert } from 'core/goals/allGoals'
import { isDayOver } from 'core/goals/goalCards'
import { noteGoalCards } from 'core/goals/goalCrossings'
import { isRunning } from 'core/model/note'
import type TaskTimeTracker from 'main'
import { showCrossingNotices } from './goalNotices'

/**
 * Goal sounds and notices, whether or not a daily view is open. Only the
 * notes not past yet (today's, and yesterday's until a later note exists,
 * for work going on past midnight) and the notes with a running clock are
 * watched: a bulk edit of past notes must not ring for each of them.
 */
export function registerGoalAlerts(plugin: TaskTimeTracker): void {
	const { app, celebration, dailyLogs, goalWatch: watch } = plugin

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
			watch.forget(path)
			return
		}
		const cards = noteGoalCards(log, now)
		const { crossings, released } = watch.observeChange(
			path,
			cards,
			before && noteGoalCards(before, now)
		)
		const alert = goalAlert(crossings, cards, {
			dayEnded: log.dayEnd !== null,
			released: released.length > 0,
			celebrate: plugin.settings.celebrateAllGoals,
			sounds: plugin.settings.typeSounds,
			goalSounds: plugin.settings.goalSounds,
		})
		const day = {
			path,
			date: log.date,
			cards,
			dayOver: isDayOver(log, now),
		}
		if (alert.celebrates) celebration.celebrate(day)
		else celebration.follow(day)
		plugin.sounds.play(alert.sound)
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
			else watch.forget(change.path)
		})
	)
	plugin.register(plugin.clock.onTick((now) => void tick(now)))
	app.workspace.onLayoutReady(() => void tick(new Date()))
}
