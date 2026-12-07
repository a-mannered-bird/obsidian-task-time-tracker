import type { DailyLog } from 'core/notes/dailyLogs'
import { isSameDay } from 'core/notes/dailyNotes'
import { goalAlert } from 'core/goals/allGoals'
import { isDayOver } from 'core/goals/goalCards'
import { noteGoalCards } from 'core/goals/goalCrossings'
import { isRunning } from 'core/model/note'
import type TaskTimeTracker from 'main'
import { showCrossingNotices } from './goalNotices'

/**
 * Goal sounds and notices, whether or not a daily view is open. Only today's
 * note and the notes with a running clock (one left running past midnight)
 * are watched: a bulk edit of past notes must not ring for each of them.
 */
export function registerGoalAlerts(plugin: TaskTimeTracker): void {
	const { app, celebration, dailyLogs, goalWatch: watch } = plugin

	function check(log: DailyLog, now: Date, before: DailyLog | null = null) {
		const path = log.file.path
		if (!isSameDay(log.date, now) && !log.tasks.some(isRunning)) {
			watch.forget(path)
			return
		}
		const cards = noteGoalCards(log, now)
		const crossings = watch.observe(
			path,
			cards,
			before && noteGoalCards(before, now)
		)
		const alert = goalAlert(crossings, cards, {
			dayEnded: log.dayEnd !== null,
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
		if (alert.sound) plugin.sounds.play(alert.sound)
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
