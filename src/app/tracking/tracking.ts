import { type IconName, type TFile } from 'obsidian'
import { newlyTicked } from 'core/goals/goalCards'
import { TaskNote } from 'core/model/note'
import type { Task } from 'core/model/types/tasks'
import type { Prompts, TaskChoice, ToggleOptions } from 'core/tracking/toggle'
import { recordWrites, rewriteNote } from 'core/notes/noteRewrite'
import { describeTicked } from 'core/tracking/tracker'
import { applyTrackingSteps } from 'core/tracking/trackingRun'
import { promptMinutes } from 'app/kit/MinutesPromptModal'
import { showNotice } from 'app/kit/notice'
import type { NoticeAction } from 'app/kit/undoNotice'
import { promptTime } from 'app/kit/timePrompt'
import type TaskTimeTracker from 'main'
import { askOnTick, editTaskNote } from './noteFieldActions'
import { asksTime } from 'core/tracking/runNotice'
import { AlertWatch } from 'app/vault/changeAlerts'
import { reportRun } from './handOffNotice'
import { pickNoteTask } from 'app/vault/notePicker'
import {
	currentTarget,
	noteIo,
	targetIo,
	trackingTarget,
	wrote,
} from 'app/vault/target'
import { commitSilently } from 'app/vault/editHistory'
import { askPreviousDayEnd } from './frontmatterTime'

type TrackingCommand = {
	id: string
	name: string
	/** Shown in the mobile toolbar and command list. */
	icon: IconName
	/** Engine runs applied in order on the same note (most commands have one). */
	steps: ToggleOptions[]
}

/**
 * One command per option combination; thin wrappers over the toggle engine.
 * Mirrors the QuickAdd macros the plugin replaces (see README).
 */
const TRACKING_COMMANDS: TrackingCommand[] = [
	{
		id: 'toggle-task',
		icon: 'play',
		name: 'Toggle task',
		steps: [{ placeholder: 'Which task to toggle?' }],
	},
	{
		id: 'toggle-task-from',
		icon: 'alarm-clock',
		name: 'Toggle task from…',
		steps: [{ placeholder: 'Which task to toggle?', timeTravel: true }],
	},
	{
		id: 'toggle-task-from-last',
		icon: 'step-forward',
		name: 'Toggle task from last',
		steps: [
			{
				placeholder: 'Which task starts when the last one ended?',
				fromLastTask: true,
			},
		],
	},
	{
		id: 'toggle-tick-task',
		icon: 'check',
		name: 'Toggle and tick task',
		steps: [{ placeholder: 'Which task to toggle and tick?', tick: true }],
	},
	{
		id: 'toggle-tick-task-from',
		icon: 'badge-check',
		name: 'Toggle and tick task from…',
		steps: [
			{
				placeholder: 'Which task to toggle and tick?',
				tick: true,
				timeTravel: true,
			},
		],
	},
	{
		id: 'switch-task',
		icon: 'arrow-left-right',
		name: 'Switch task',
		steps: [{ placeholder: 'Which task to switch to?', switch: true }],
	},
	{
		id: 'switch-task-from',
		icon: 'rewind',
		name: 'Switch task from…',
		steps: [
			{
				placeholder: 'Which task to switch to?',
				switch: true,
				timeTravel: true,
			},
		],
	},
	{
		id: 'switch-tick-task',
		icon: 'list-checks',
		name: 'Switch and tick task',
		steps: [
			{
				placeholder: 'Tick current task and switch to?',
				switch: true,
				tick: true,
			},
		],
	},
	{
		id: 'switch-tick-task-from',
		icon: 'clipboard-check',
		name: 'Switch and tick task from…',
		steps: [
			{
				placeholder: 'Tick current task and switch to?',
				switch: true,
				tick: true,
				timeTravel: true,
			},
		],
	},
	{
		id: 'switch-to-previous',
		icon: 'undo-2',
		name: 'Switch to previous task(s)',
		steps: [{ switch: true, previous: true }],
	},
	{
		id: 'log-interruption-from',
		icon: 'bell-ring',
		name: 'Log interruption from…',
		// Two runs, like the QuickAdd macro: switch to the interruption at a
		// past time, then switch back to what was running before it.
		steps: [
			{
				placeholder: 'Which task was the interruption?',
				switch: true,
				timeTravel: true,
			},
			{ switch: true, previous: true },
		],
	},
	{
		id: 'toggle-interruption',
		icon: 'zap',
		name: 'Toggle interruption',
		steps: [{ switch: true, interruption: true }],
	},
	{
		id: 'migrate-current-task',
		icon: 'move',
		name: 'Migrate current task',
		steps: [{ migrate: true, placeholder: 'Which task to migrate to?' }],
	},
	{
		id: 'set-task-duration',
		icon: 'hourglass',
		name: 'Set task duration',
		steps: [
			{ setDuration: true, placeholder: 'Which task to set duration to?' },
		],
	},
]

export function registerTrackingCommands(plugin: TaskTimeTracker) {
	for (const command of TRACKING_COMMANDS) {
		plugin.addCommand({
			id: command.id,
			name: command.name,
			icon: command.icon,
			callback: () => void runTrackingSteps(plugin, command.steps),
		})
	}
}

/**
 * Run engine steps on the note clocks go to (see trackingTarget); also used
 * by the tracker tab.
 * A `choice` answers the steps' task picker without
 * showing it: the task the user already chose in the tab, added to the
 * note when it is new. The run's notices wait for its end, to be told
 * with what it wrote (`reportRun`); `fromTab` leaves out what the tab
 * shows: the clocks while it is in view, and the goal results asked after a
 * tick.
 */
export async function runTrackingSteps(
	plugin: TaskTimeTracker,
	steps: ToggleOptions[],
	options: { choice?: TaskChoice; fromTab?: boolean } = {}
) {
	const { choice, fromTab = false } = options
	const target = await trackingTarget(plugin)
	if (!target) return
	const interactive = interactivePrompts(plugin, target.path)
	const notices: string[] = []
	const prompts: Prompts = {
		...interactive,
		pickTask: choice
			? async () => choice
			: (note, request) => interactive.pickTask(note, request),
		notify: (message) => notices.push(message),
	}
	const edit = plugin.history.begin()
	const recorder = recordWrites(targetIo(plugin, target, edit))
	const alerts = new AlertWatch(target.path)
	await applyTrackingSteps(recorder.io, steps, {
		prompts,
		now: () => new Date(),
		day: target.date,
		endPreviousDay: () => askPreviousDayEnd(plugin, target),
	})
	const write = recorder.written()
	const file = plugin.app.vault.getFileByPath(target.path)
	const after = write ? new TaskNote(write.after, target.date).tasks : []
	const ticked = write
		? newlyTicked(new TaskNote(write.before, target.date).tasks, after)
		: []
	reportRun(plugin, target, edit, notices, write, {
		singleRun: steps.length === 1,
		fromTab,
		typedTime: asksTime(steps),
		alerts,
		actions: file ? noteActions(plugin, file, ticked, after) : [],
	})
	if (!file || ticked.length === 0) return
	await askOnTick(plugin, file, ticked, { notice: !fromTab })
}

/**
 * Add note (Edit note when it has one) on the notice of a run that ticked
 * one task, unless its note is asked for anyway.
 */
function noteActions(
	plugin: TaskTimeTracker,
	file: TFile,
	ticked: string[],
	tasks: Task[]
): NoticeAction[] {
	const [name] = ticked
	const task = tasks.find((t) => t.name === name)
	if (ticked.length !== 1 || !task) return []
	if (plugin.settings.noteAskingTasks.includes(task.name)) return []
	return [
		{
			label: task.noteFields.length > 0 ? 'Edit note' : 'Add note',
			run: () => void editTaskNote(plugin, file, task.name, { notice: true }),
		},
	]
}

function interactivePrompts(plugin: TaskTimeTracker, path: string): Prompts {
	const { app } = plugin
	return {
		pickTask: (note, request) => pickNoteTask(plugin, path, note, request),
		promptMinutes: (promptOptions) => promptMinutes(app, promptOptions),
		promptTime: (request) => promptTime(app, request),
		notify: (message) => showNotice(message),
	}
}

/** Tick or untick one task from the tracker tab, its clocks untouched. */
export async function setTaskTicked(
	plugin: TaskTimeTracker,
	taskName: string,
	ticked: boolean
) {
	const file = (await currentTarget(plugin))?.file
	if (!file) return
	const edit = plugin.history.begin()
	const outcome = await rewriteNote(
		noteIo(plugin, file, edit),
		(content, day) => {
			const note = new TaskNote(content, day)
			const task = note.findTask(taskName)
			if (!task) return null
			note.setTicked(task, ticked)
			return note.toString()
		}
	)
	commitSilently(plugin, edit, describeTicked(taskName, ticked))
	if (wrote(outcome) && ticked)
		await askOnTick(plugin, file, [taskName], { notice: false })
}
