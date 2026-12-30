import type { App } from 'obsidian'
import {
	isPastDay,
	type DailyLog,
	type DailyLogChange,
} from 'core/notes/dailyLogs'
import { addDays, isSameDay } from 'core/notes/dailyNotes'
import {
	allGoalsState,
	besideCelebration,
	countedInAllGoals,
	goalAlert,
} from 'core/goals/allGoals'
import { hasPeriodGoals, isDayOver, type GoalCard } from 'core/goals/goalCards'
import { cardShownIcon } from 'core/goals/goalStyle'
import { noteGoalCards } from 'core/goals/goalCrossings'
import { missedCrossings, missedPerfectDay } from 'core/goals/missedCrossings'
import { changeSound, type SoundChain } from 'core/goals/goalSounds'
import { SyncWait } from 'core/goals/syncWait'
import {
	cardThresholds,
	runningTaskNames,
	warningSound,
} from 'core/goals/goalWarnings'
import { isRunning } from 'core/model/note'
import type TaskTimeTracker from 'main'
import { iconAvailable } from 'app/kit/icon'
import { changeAlerted } from 'app/vault/changeAlerts'
import { periodNotes } from 'app/kit/periodNotes'
import {
	refreshWarningNotices,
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

/** The Plan tab's alerts, checked with the goals' for one sound between them. */
export type PlanAlerts = {
	/**
	 * Shows the notices of the change (or of the time passing, without
	 * `before`) and returns the sound asked for; `quiet`: neither.
	 */
	check(
		log: DailyLog,
		now: Date,
		before: DailyLog | null,
		quiet: boolean
	): SoundChain
	/** The next look at the note is a first one. */
	forget(path: string): void
	/** The note is no longer watched: its notices close. */
	leave(path: string): void
}

type CheckOptions = {
	/** A change from outside: the alerts' baseline moves, nothing alerts. */
	quiet?: boolean
	/** Tell the time goals crossed, and the day completed, since then. */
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
 * What the clocks did meanwhile is told then: a time limit gone over, a
 * goal reached or a day completed by a clock still running.
 */
export function registerGoalAlerts(
	plugin: TaskTimeTracker,
	/** Stops these tasks' clocks in the note tracking goes to. */
	stopTasks: (names: string[]) => Promise<void>,
	planAlerts: PlanAlerts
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
		planAlerts.forget(path)
	}

	/** The note is no longer watched: its warnings close. */
	function leave(path: string) {
		forget(path)
		planAlerts.leave(path)
		refreshWarningNotices(path, [])
	}

	function isWatched(
		log: DailyLog,
		today: DailyLog | null,
		now: Date
	): boolean {
		// Planned ahead: nothing of it is due yet.
		if (log.date > now) return false
		return log.tasks.some(isRunning) || !isPastDay(log.date, today, now)
	}

	async function check(
		log: DailyLog,
		now: Date,
		before: DailyLog | null = null,
		options: CheckOptions = {}
	) {
		const { path } = log.file
		// Only yesterday's note needs today's: the others are checked at once.
		const today = isSameDay(log.date, addDays(now, -1))
			? await dailyLogs.loadByDate(now)
			: null
		if (!isWatched(log, today, now)) {
			leave(path)
			return
		}
		const planSound = planAlerts.check(log, now, before, options.quiet ?? false)
		checkGoals(log, now, before, options, planSound)
	}

	function checkGoals(
		log: DailyLog,
		now: Date,
		before: DailyLog | null,
		{ quiet = false, missedSince = null }: CheckOptions,
		planSound: SoundChain
	) {
		const { path } = log.file
		// Judged from this note alone, a period goal would cross once the
		// other notes are read: it waits for them, then starts quietly, apart
		// from what was missed while the device was off.
		if (hasPeriodGoals(log) && !plugin.vaultTasks.isReady) {
			plugin.sounds.play(planSound)
			void plugin.vaultTasks
				.ensureBuilt()
				.then(() =>
					missedSince
						? checkGoals(log, new Date(), before, { missedSince }, [])
						: checkGoals(log, new Date(), null, { quiet: true }, [])
				)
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
		refreshWarningNotices(path, cards)
		/** As the note was found: a change ending the wait may stop the clock. */
		const found = before ?? log
		const completedWhileAway = (counted: GoalCard[], since: Date) =>
			allGoalsState(counted) !== 'open' &&
			missedPerfectDay(
				beforeCards ? countedInAllGoals(beforeCards, allGoalsLeftOut) : counted,
				found,
				since,
				now
			)
		const { metricSettings, tagMappings } = plugin.settings
		const iconOf = (card: GoalCard) =>
			cardShownIcon(card, metricSettings, tagMappings, iconAvailable)
		if (quiet) {
			celebration.follow(day)
			return
		}
		const crossed = goalAlert(crossings, cards, {
			dayEnded: log.dayEnd !== null,
			released,
			leftOut: allGoalsLeftOut,
			celebrate: plugin.settings.celebrateAllGoals,
			sounds: typeSounds,
			goalSounds: plugin.settings.goalSounds,
		})
		const alert = {
			...crossed,
			celebrates:
				crossed.celebrates ||
				(missedSince !== null &&
					plugin.settings.celebrateAllGoals &&
					completedWhileAway(day.cards, missedSince)),
		}
		if (missedSince) {
			// What the change ending the wait crossed alerts as any change does.
			const crossedNow = new Set(crossings.map(({ card }) => card))
			const missed = missedCrossings(
				cards.filter((card) => !crossedNow.has(card)),
				found,
				missedSince,
				now,
				periods
			)
			showMissedNotices(
				besideCelebration(missed, alert.celebrates, allGoalsLeftOut),
				iconOf
			)
		}
		if (alert.celebrates) celebration.celebrate(day)
		else celebration.follow(day)
		plugin.sounds.play(
			changeSound(
				alert,
				planSound,
				warningSound(warnings, typeSounds, goalWarningSounds)
			)
		)
		showWarningNotices(path, warnings, (card) => {
			void (async () => {
				// What runs when the button is clicked, not when the notice showed.
				const latest = await dailyLogs.loadFile(log.file)
				const names = latest ? runningTaskNames(card, latest.tasks) : []
				if (names.length) await stopTasks(names)
			})()
		})
		showCrossingNotices(alert.notices, iconOf)
		if (
			before &&
			(alert.celebrates || warnings.length > 0 || alert.notices.length > 0)
		)
			changeAlerted(path)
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
	 * forgotten, so goals already crossed are no news, apart from those that
	 * crossed since the device was last awake (see missedCrossings).
	 * After a start no note is watched yet: yesterday's is looked at too, as
	 * its day may go on past midnight. `change`, made on this device, ended
	 * the wait: it alerts as any change would.
	 */
	async function firstLook(change?: DailyLogChange) {
		const now = new Date()
		const since = wait.missedSince
		const missedSince = since === null ? null : new Date(since)
		const paths = watch.paths
		for (const path of paths) forget(path)
		keepAwake()
		const yesterday = await dailyLogs.loadByDate(addDays(now, -1))
		if (yesterday) paths.push(yesterday.file.path)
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
				leave(change.path)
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
