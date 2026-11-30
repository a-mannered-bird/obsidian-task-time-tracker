import { type IconName } from 'obsidian'
import { newlyTicked } from 'core/goalCards'
import { TaskNote } from 'core/note'
import { noteDayHeading } from 'core/overnight'
import type {
	PickTaskRequest,
	Prompts,
	TaskChoice,
	ToggleOptions,
} from 'core/toggle'
import type { VaultPickerEntries } from 'core/taskPicker'
import { recordWrites, rewriteNote } from 'core/noteRewrite'
import { describeTicked } from 'core/tracker'
import { applyTrackingSteps } from 'core/trackingRun'
import { pickTask, type PickerNote } from 'ui/TaskSuggestModal'
import { promptMinutes } from 'ui/MinutesPromptModal'
import { showNotice } from 'ui/notice'
import { promptTime } from 'ui/timePrompt'
import type TaskTimeTracker from '../main'
import { askUnmetResults } from './goalActions'
import { reportRun } from './handOffNotice'
import { currentTarget, noteDay, noteIo, targetIo } from './target'
import { commitSilently } from './undo'
import { wrote } from './timelineEdits'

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
 * Run engine steps on the target daily note; also used by the tracker tab.
 * A `choice` answers the steps' task picker without
 * showing it: the task the user already chose in the tab, added to the
 * note when it is new. The run's notices wait for its end, to be told
 * with what it wrote (`reportRun`).
 */
export async function runTrackingSteps(
	plugin: TaskTimeTracker,
	steps: ToggleOptions[],
	options: { choice?: TaskChoice } = {}
) {
	const { choice } = options
	const target = await currentTarget(plugin)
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
	await applyTrackingSteps(recorder.io, steps, {
		prompts,
		now: new Date(),
		day: target.date,
	})
	const write = recorder.written()
	reportRun(plugin, target, edit, notices, write, steps.length === 1)
	const file = plugin.app.vault.getFileByPath(target.path)
	if (!write || !file) return
	const ticked = newlyTicked(
		new TaskNote(write.before).tasks,
		new TaskNote(write.after).tasks
	)
	if (ticked.length) await askUnmetResults(plugin, file, ticked)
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

/**
 * The task picker over the request's choices of the note, kept current
 * while the note changes, followed (when asked)
 * by the vault's other tasks, and creating one from the typed text.
 */
export function pickNoteTask(
	plugin: TaskTimeTracker,
	path: string,
	note: TaskNote,
	request: PickTaskRequest
): Promise<TaskChoice | null> {
	const { app, settings } = plugin
	const shown = (version: TaskNote): PickerNote => ({
		tasks: request.choices(version),
		names: version.tasks.map((task) => task.name),
	})
	return pickTask(app, {
		placeholder: request.placeholder,
		tagMappings: settings.tagMappings,
		note: shown(note),
		watch: (update) =>
			watchNote(plugin, path, (version) => update(shown(version))),
		vaultEntries: request.includeVault ? loadVaultEntries(plugin) : undefined,
		noteHeading: noteDayHeading(
			noteDay(plugin, path) ?? new Date(),
			new Date()
		),
	})
}

/** The vault's tasks for a picker, split by the hide flags. */
export async function loadVaultEntries(
	plugin: TaskTimeTracker
): Promise<VaultPickerEntries> {
	const { settings, vaultTasks } = plugin
	await vaultTasks.ensureBuilt()
	const hidden = new Set(settings.hiddenTasks)
	const infos = vaultTasks.snapshot()
	return {
		visible: infos.filter((info) => !hidden.has(info.name)),
		hidden: infos.filter((info) => hidden.has(info.name)),
	}
}

/**
 * Call `onNote` with each new version of the note until unsubscribed. Reads
 * can resolve out of order, so only the newest one is passed on.
 */
function watchNote(
	plugin: TaskTimeTracker,
	path: string,
	onNote: (note: TaskNote) => void
): () => void {
	let latest = 0
	return plugin.dailyLogs.onChange((change) => {
		if (change && change.path !== path) return
		// Looked up on each change: the note may only be created meanwhile.
		const file = plugin.app.vault.getFileByPath(path)
		if (!file) return
		const read = ++latest
		plugin.app.vault.cachedRead(file).then(
			(content) => {
				if (read === latest) onNote(new TaskNote(content))
			},
			// Deleted or renamed meanwhile: the picker keeps the last version.
			() => {}
		)
	})
}

/** Tick or untick one task without touching its clocks. */
export async function setTaskTicked(
	plugin: TaskTimeTracker,
	taskName: string,
	ticked: boolean
) {
	const file = (await currentTarget(plugin))?.file
	if (!file) return
	const edit = plugin.history.begin()
	const outcome = await rewriteNote(noteIo(plugin, file, edit), (content) => {
		const note = new TaskNote(content)
		const task = note.findTask(taskName)
		if (!task) return null
		note.setTicked(task, ticked)
		return note.toString()
	})
	commitSilently(plugin, edit, describeTicked(taskName, ticked))
	if (wrote(outcome) && ticked) await askUnmetResults(plugin, file, [taskName])
}
