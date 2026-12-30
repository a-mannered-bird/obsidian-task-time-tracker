import type { DailyTarget } from 'core/notes/dailyNotes'
import {
	describeMarkChanges,
	keepDayStartOnFirstClock,
} from 'core/tracking/dayBoundaries'
import {
	clockChanges,
	describeHandOff,
	describeHandOffChange,
	moveHandOff,
	type HandOff,
} from 'core/tracking/handOff'
import type { Edit } from 'core/history/history'
import {
	recordWrites,
	rewriteNote,
	type NoteWrite,
} from 'core/notes/noteRewrite'
import { NOTICE_ICON } from 'core/model/noticeText'
import { parseTasks } from 'core/model/parser'
import {
	runNotice,
	startsNewTask,
	type RunNotice,
} from 'core/tracking/runNotice'
import { isClockMovedNotice, isToggleNotice } from 'core/tracking/toggle'
import { BUSY_NOTICE, CLOCKS_CHANGED_NOTICE } from 'core/tracking/trackingRun'
import { parseEndTime, parseStartTime } from 'core/tracking/typedTime'
import { showNotice } from 'app/kit/notice'
import { promptTime } from 'app/kit/timePrompt'
import type TaskTimeTracker from 'main'
import { stopContext, targetIo } from 'app/vault/target'
import type { AlertWatch } from 'app/vault/changeAlerts'
import { commitSilently, showUndoNotice } from 'app/vault/editHistory'
import { isTrackerInView } from 'app/vault/trackerInView'
import type { Notice } from 'obsidian'
import type { NoticeAction } from 'app/kit/undoNotice'

type RunReport = {
	singleRun: boolean
	fromTab: boolean
	/** The user typed when it happened. */
	typedTime: boolean
	/** Watching since before the run wrote. */
	alerts: AlertWatch
	actions: NoticeAction[]
}

/**
 * Tell what a tracking run did. A single run that started or stopped
 * clocks gets one notice naming the hand-off, with Change (when it
 * happened) and Undo, in place of the engine's per-clock "toggled" notices;
 * any other write gets the run's notices with Undo. A sequence of runs
 * (log interruption) is no single hand-off, so it only offers Undo.
 * `actions` go before Undo on whichever notice shows. What the Tracker tab
 * in view shows already is left out, see `runNotice`.
 */
export function reportRun(
	plugin: TaskTimeTracker,
	target: DailyTarget,
	edit: Edit,
	notices: string[],
	write: NoteWrite | null,
	{ singleRun, fromTab, typedTime, alerts, actions }: RunReport
): void {
	if (!write) {
		alerts.stop()
		for (const message of notices) showNotice(message)
		return
	}
	const tasksBefore = parseTasks(write.before.split('\n'), target.date)
	const handOff = clockChanges(
		tasksBefore,
		parseTasks(write.after.split('\n'), target.date)
	)
	const message = singleRun
		? describeHandOff(handOff, stopContext(plugin, target.path, write.after))
		: null
	const inView = isTrackerInView(target.path)
	const kind = runNotice({
		inView,
		fromTab,
		typedTime,
		startedNewTask: startsNewTask(handOff, tasksBefore),
	})
	const unusual = notices.filter(
		(notice) =>
			!isToggleNotice(notice) && !(inView && isClockMovedNotice(notice))
	)
	if (message) {
		for (const notice of unusual) showNotice(notice)
		tell(
			kind === 'unlessAlerted' && unusual.length > 0 ? 'none' : kind,
			alerts,
			() =>
				offerHandOff(plugin, target, edit, handOff, message, write, actions),
			() => commitSilently(plugin, edit, handOffText(message, write))
		)
		return
	}
	const text =
		[
			...notices,
			...describeMarkChanges(write.before, write.after, new Date()),
		].join('\n') || `${NOTICE_ICON.updated} Note updated.`
	tell(
		unusual.length > 0 ? 'show' : kind,
		alerts,
		() => showUndoNotice(plugin, edit, text, actions),
		() => commitSilently(plugin, edit, text)
	)
}

function tell(
	kind: RunNotice,
	alerts: AlertWatch,
	show: () => Notice | null,
	commit: () => void
): void {
	if (kind === 'none' || (kind === 'unlessAlerted' && alerts.hasAlerted)) {
		alerts.stop()
		commit()
		return
	}
	const notice = show()
	if (kind === 'unlessAlerted') alerts.giveWay(notice)
	else alerts.stop()
}

/**
 * With the start of day the run set with its first clock, said in the same
 * notice: its Change moves both, its Undo removes both.
 */
function handOffText(message: string, write: NoteWrite): string {
	return [
		message,
		...describeMarkChanges(write.before, write.after, new Date()),
	].join('\n')
}

function offerHandOff(
	plugin: TaskTimeTracker,
	target: DailyTarget,
	edit: Edit,
	handOff: HandOff,
	message: string,
	write: NoteWrite,
	actions: NoticeAction[] = []
): Notice | null {
	return showUndoNotice(plugin, edit, handOffText(message, write), [
		{
			label: 'Change',
			run: () => void changeHandOff(plugin, target, handOff, message),
		},
		...actions,
	])
}

/** Ask when the hand-off really happened and move it there. */
async function changeHandOff(
	plugin: TaskTimeTracker,
	target: DailyTarget,
	handOff: HandOff,
	message: string
): Promise<void> {
	const at = await promptHandOffTime(plugin, handOff)
	if (!at) return
	const edit = plugin.history.begin()
	const recorder = recordWrites(targetIo(plugin, target, edit))
	let moved = handOff
	const outcome = await rewriteNote(recorder.io, (content, day) => {
		const change = moveHandOff(content, day, handOff, at)
		if (!change) return null
		moved = change.moved
		return keepDayStartOnFirstClock(content, change.content, day)
	})
	if (outcome === 'gone') showNotice(CLOCKS_CHANGED_NOTICE)
	if (outcome === 'busy') showNotice(BUSY_NOTICE)
	const write = recorder.written()
	if (!write) return
	const described = describeHandOff(
		moved,
		stopContext(plugin, target.path, write.after)
	)
	const text = described ?? message
	if (isTrackerInView(target.path))
		commitSilently(plugin, edit, handOffText(text, write))
	else offerHandOff(plugin, target, edit, moved, text, write)
}

/**
 * A stop (or switch) ends after its clocks' latest start; a mere start
 * moves on its own day, before or after its current time.
 */
function promptHandOffTime(
	plugin: TaskTimeTracker,
	handOff: HandOff
): Promise<Date | null> {
	const request = {
		title: 'Change the time',
		description: describeHandOffChange(handOff, new Date()),
		confirmText: 'Change',
	}
	if (handOff.stopped.length > 0) {
		const latestStart = new Date(
			Math.max(...handOff.stopped.map((clock) => clock.start.valueOf()))
		)
		return promptTime(plugin.app, {
			...request,
			verb: handOff.started.length > 0 ? 'Switches' : 'Stops',
			parse: (text, now) => parseEndTime(text, latestStart, now),
		})
	}
	const [started] = handOff.started
	if (!started) return Promise.resolve(null)
	return promptTime(plugin.app, {
		...request,
		verb: 'Starts',
		parse: (text, now) => parseStartTime(text, started.start, now),
	})
}
