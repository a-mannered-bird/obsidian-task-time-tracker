import type { App } from 'obsidian'
import {
	isPastDay,
	type DailyLog,
	type DailyLogChange,
} from 'core/notes/dailyLogs'
import { addDays, isSameDay } from 'core/notes/dailyNotes'
import { countedInAllGoals, goalAlert } from 'core/goals/allGoals'
import { hasPeriodGoals, isDayOver, type GoalCard } from 'core/goals/goalCards'
import { cardShownIcon } from 'core/goals/goalStyle'
import { noteGoalCards } from 'core/goals/goalCrossings'
import { missedCrossings } from 'core/goals/missedCrossings'
import { SyncWait } from 'core/goals/syncWait'
import {
	cardThresholds,
	runningTaskNames,
	warningSound,
} from 'core/goals/goalWarnings'
import { isRunning } from 'core/model/note'
import type TaskTimeTracker from 'main'
import { iconAvailable } from 'app/kit/icon'
import { periodNotes } from 'app/kit/periodNotes'
import {
	hideWarningNotices,
	showCrossingNotices,
	showMissedNotices,
	showWarningNotices,
} from './goalNotices'

/** When the goal alerts last ran on this device (local storage, not synced). */
const LAST_AWAKE_KEY = 'task-time-tracker-last-awake'

function readLastAwake(app: App): number | null {
	const saved: unknown = app.loadLocalStorage(LAST_AWAKE_KEY)
	return typeof saved === 'number' && Number.isFinite(saved) ? saved : null
}

type CheckOptions = {
	/** A change from outside: the alerts' baseline moves, nothing alerts. */
	quiet?: boolean
	/** Tell the time limits gone over since then. */
	missedSince?: Date | null
}

/**
 * Goal sounds and notices, whether or not a daily view is open. Only the
 * notes not past yet (today's, and yesterday's until today's day begins,
 * for work going on past midnight, see isPastDay) and the notes with a
 * running clock are watched: a bulk edit of past notes must not ring for
 * each of them.
 * Only the time passing and changes made on this device alert, after a
 * wait for sync once Obsidian starts or the device wakes (`SyncWait`).
 */
export function registerGoalAlerts(
	plugin: TaskTimeTracker,
	/** Stops these tasks' clocks in the note tracking goes to. */
	stopTasks: (names: string[]) => Promise<void>
): void {
	const { app, celebration, dailyLogs, goalWatch: watch, warningWatch } = plugin
	const wait = new SyncWait(Date.now(), readLastAwake(app))
	let timer: number | null = null
	plugin.register(() => {
		if (timer !== null) window.clearTimeout(timer)
	})

	function forget(path: string) {
		watch.forget(path)
		warningWatch.forget(path)
	}

	function isWatched(
		log: DailyLog,
		today: DailyLog | null,
		now: Date
	): boolean {
		if (log.tasks.some(isRunning)) return true
		return log.date <= now && !isPastDay(log.date, today, now)
	}

	async function check(
		log: DailyLog,
		now: Date,
		before: DailyLog | null = null,
		{ quiet = false, missedSince = null }: CheckOptions = {}
	) {
		const path = log.file.path
		// Only yesterday's note needs today's: the others are checked at once.
		const today = isSameDay(log.date, addDays(now, -1))
			? await dailyLogs.loadByDate(now)
			: null
		if (!isWatched(log, today, now)) {
			forget(path)
			return
		}
		// Judged from this note alone, a period goal would cross once the
		// other notes are read: it waits for them, then starts quietly.
		if (hasPeriodGoals(log) && !plugin.vaultTasks.isReady) {
			void plugin.vaultTasks
				.ensureBuilt()
				.then(() => check(log, new Date(), null, { quiet: true }))
			return
		}
		const periods = periodNotes(plugin)
		const cards = noteGoalCards(log, now, periods)
		const beforeCards = before && noteGoalCards(before, now, periods)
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
		const day = {
			path,
			date: log.date,
			cards: countedInAllGoals(cards, allGoalsLeftOut),
			dayOver: isDayOver(log, now),
		}
		hideWarningNotices(
			cards.filter((card) => !card.running).map((card) => card.id)
		)
		const { metricSettings, tagMappings } = plugin.settings
		const iconOf = (card: GoalCard) =>
			cardShownIcon(card, metricSettings, tagMappings, iconAvailable)
		if (quiet) {
			celebration.follow(day)
			return
		}
		if (missedSince)
			showMissedNotices(
				missedCrossings(cards, log.tasks, missedSince, now),
				iconOf
			)
		const alert = goalAlert(crossings, cards, {
			dayEnded: log.dayEnd !== null,
			released,
			leftOut: allGoalsLeftOut,
			celebrate: plugin.settings.celebrateAllGoals,
			sounds: typeSounds,
			goalSounds: plugin.settings.goalSounds,
		})
		if (alert.celebrates) celebration.celebrate(day)
		else celebration.follow(day)
		// One sound per change: a crossing's wins over a warning's.
		plugin.sounds.play(
			alert.sound.length || alert.celebrates
				? alert.sound
				: warningSound(warnings, typeSounds, goalWarningSounds)
		)
		showWarningNotices(warnings, ({ card }) => {
			void (async () => {
				// What runs when the button is clicked, not when the notice showed.
				const latest = await dailyLogs.loadFile(log.file)
				const names = latest ? runningTaskNames(card, latest.tasks) : []
				if (names.length) await stopTasks(names)
			})()
		})
		showCrossingNotices(alert.notices, iconOf)
	}

	/**
	 * A note changed from outside: a week's goal of the other watched notes
	 * may have moved with it, and would cross at the next look.
	 */
	async function settlePeriodGoals(changedPath: string) {
		if (!plugin.vaultTasks.isReady) return
		const { typeWarnings, goalWarnings } = plugin.settings
		for (const path of watch.paths) {
			const file = path === changedPath ? null : app.vault.getFileByPath(path)
			const log = file && (await dailyLogs.loadFile(file))
			if (!log || !hasPeriodGoals(log)) continue
			const cards = noteGoalCards(log, new Date(), periodNotes(plugin))
			watch.settlePeriods(path, cards)
			warningWatch.settlePeriods(path, cards, (card) =>
				cardThresholds(card, typeWarnings, goalWarnings)
			)
		}
	}

	/** Today's note and the notes at these paths, each once. */
	async function notesToWatch(now: Date, paths: string[]): Promise<DailyLog[]> {
		const logs = [
			await dailyLogs.loadByDate(now),
			...(await Promise.all(
				paths.map((path) => {
					const file = app.vault.getFileByPath(path)
					return file ? dailyLogs.loadFile(file) : null
				})
			)),
		]
		const seen = new Set<string>()
		return logs.filter((log): log is DailyLog => {
			if (!log || seen.has(log.file.path)) return false
			seen.add(log.file.path)
			return true
		})
	}

	function keepAwake() {
		app.saveLocalStorage(LAST_AWAKE_KEY, Date.now())
	}

	// Time goals of running clocks cross with time alone, without a change.
	async function tick(now: Date) {
		if (wait.tick(now.valueOf())) schedule()
		if (wait.isWaiting) return
		keepAwake()
		for (const log of await notesToWatch(now, watch.paths))
			await check(log, now)
	}

	/**
	 * The first look once the wait is over: what the alerts saw before it is
	 * forgotten, so goals already crossed are no news, apart from the time
	 * limits gone over since the device was last awake. `change`, made on this
	 * device, ended the wait: it alerts as any change would.
	 */
	async function firstLook(change?: DailyLogChange) {
		const now = new Date()
		const since = wait.missedSince
		const missedSince = since === null ? null : new Date(since)
		const paths = watch.paths
		for (const path of paths) forget(path)
		keepAwake()
		for (const log of await notesToWatch(now, paths)) {
			if (log.file.path !== change?.path)
				await check(log, now, null, { missedSince })
		}
		if (change?.log)
			await check(change.log, now, change.previous?.log, { missedSince })
	}

	function schedule() {
		if (timer !== null) window.clearTimeout(timer)
		timer = null
		const endsAt = wait.endsAt()
		if (endsAt === null) return
		timer = window.setTimeout(
			() => {
				timer = null
				if (wait.settle(Date.now())) void firstLook()
				else schedule()
			},
			Math.max(0, endsAt - Date.now())
		)
	}

	function onVaultActivity() {
		if (!wait.isWaiting) return
		wait.activity(Date.now())
		schedule()
	}

	plugin.register(
		dailyLogs.onChange((change) => {
			if (!change) return
			if (!change.log) {
				forget(change.path)
				if (!wait.isWaiting) void settlePeriodGoals(change.path)
				return
			}
			if (wait.isWaiting) {
				if (change.local && wait.end()) {
					schedule()
					void firstLook(change)
				}
				return
			}
			void check(change.log, new Date(), change.previous?.log, {
				quiet: !change.local,
			})
			if (!change.local) void settlePeriodGoals(change.path)
		})
	)
	plugin.register(plugin.clock.onTick((now) => void tick(now)))
	// Registered once the vault is loaded, which creates every file first.
	app.workspace.onLayoutReady(() => {
		const { vault } = app
		plugin.registerEvent(vault.on('modify', onVaultActivity))
		plugin.registerEvent(vault.on('create', onVaultActivity))
		plugin.registerEvent(vault.on('delete', onVaultActivity))
		plugin.registerEvent(vault.on('rename', onVaultActivity))
		onVaultActivity()
	})
}
