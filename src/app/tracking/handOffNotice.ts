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
import { isToggleNotice } from 'core/tracking/toggle'
import { BUSY_NOTICE, CLOCKS_CHANGED_NOTICE } from 'core/tracking/trackingRun'
import { parseEndTime, parseStartTime } from 'core/tracking/typedTime'
import { showNotice } from 'app/kit/notice'
import { promptTime } from 'app/kit/timePrompt'
import type TaskTimeTracker from 'main'
import { stopContext, targetIo } from 'app/vault/target'
import { showUndoNotice } from 'app/vault/editHistory'
import type { NoticeAction } from 'app/kit/undoNotice'

/**
 * Tell what a tracking run did. A single run that started or stopped
 * clocks gets one notice naming the hand-off, with Change (when it
 * happened) and Undo, in place of the engine's per-clock "toggled" notices;
 * any other write gets the run's notices with Undo. A sequence of runs
 * (log interruption) is no single hand-off, so it only offers Undo.
 * `actions` go before Undo on whichever notice shows.
 */
export function reportRun(
	plugin: TaskTimeTracker,
	target: DailyTarget,
	edit: Edit,
	notices: string[],
	write: NoteWrite | null,
	singleRun: boolean,
	actions: NoticeAction[] = []
): void {
	if (!write) {
		for (const message of notices) showNotice(message)
		return
	}
	const handOff = clockChanges(
		parseTasks(write.before.split('\n')),
		parseTasks(write.after.split('\n'))
	)
	const message = singleRun
		? describeHandOff(handOff, stopContext(plugin, target.path, write.after))
		: null
	if (message) {
		for (const notice of notices) {
			if (!isToggleNotice(notice)) showNotice(notice)
		}
		offerHandOff(plugin, target, edit, handOff, message, write, actions)
		return
	}
	const lines = [
		...notices,
		...describeMarkChanges(write.before, write.after, new Date()),
	]
	showUndoNotice(
		plugin,
		edit,
		lines.join('\n') || `${NOTICE_ICON.updated} Note updated.`,
		actions
	)
}

function offerHandOff(
	plugin: TaskTimeTracker,
	target: DailyTarget,
	edit: Edit,
	handOff: HandOff,
	message: string,
	write: NoteWrite,
	actions: NoticeAction[] = []
): void {
	// The start of day the run set with its first clock, said in the same
	// notice: its Change moves both, its Undo removes both.
	const text = [
		message,
		...describeMarkChanges(write.before, write.after, new Date()),
	].join('\n')
	showUndoNotice(plugin, edit, text, [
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
	const outcome = await rewriteNote(recorder.io, (content) => {
		const moved = moveHandOff(content, handOff, at)
		return moved === null ? null : keepDayStartOnFirstClock(content, moved)
	})
	if (outcome === 'gone') showNotice(CLOCKS_CHANGED_NOTICE)
	if (outcome === 'busy') showNotice(BUSY_NOTICE)
	const write = recorder.written()
	if (!write) return
	const moved = moveTimes(handOff, at)
	const described = describeHandOff(
		moved,
		stopContext(plugin, target.path, write.after)
	)
	offerHandOff(plugin, target, edit, moved, described ?? message, write)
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

function moveTimes(handOff: HandOff, at: Date): HandOff {
	return {
		stopped: handOff.stopped.map((clock) => ({ ...clock, end: at })),
		started: handOff.started.map((clock) => ({ ...clock, start: at })),
	}
}
