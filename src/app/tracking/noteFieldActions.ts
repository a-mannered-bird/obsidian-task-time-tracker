import { TaskNote } from 'core/model/note'
import {
	describeNoteDeleted,
	describeNoteSaved,
	NOTE_FIELD_ICON,
	noteFieldText,
	noteTextLines,
} from 'core/model/noteField'
import { otherNoteLines } from 'core/model/noteLineSuggest'
import { NOTICE_ICON } from 'core/model/noticeText'
import { rewriteNote } from 'core/notes/noteRewrite'
import type { TFile } from 'obsidian'
import { showNotice } from 'app/kit/notice'
import { pickOption } from 'app/kit/OptionSuggestModal'
import type { PromptCheckbox } from 'app/kit/TextPromptModal'
import { askUnmetResults, SKIP_END_DAY_QUESTIONS } from 'app/goals/goalActions'
import { commitSilently, showUndoNotice } from 'app/vault/editHistory'
import { currentTarget, noteIo, readTaskNote, wrote } from 'app/vault/target'
import type TaskTimeTracker from 'main'
import { promptNoteField } from './NoteFieldModal'

/**
 * Open the note of a task of `file` and write what the user saves or
 * deletes. `notice` tells it with Undo, for commands; the tracker tab goes
 * without, the row's note icon showing the change.
 */
export async function editTaskNote(
	plugin: TaskTimeTracker,
	file: TFile,
	taskName: string,
	{ notice, checkbox }: { notice: boolean; checkbox?: PromptCheckbox }
): Promise<void> {
	const task = (await readTaskNote(plugin, file)).findTask(taskName)
	if (!task) return
	const shown = noteFieldText(task)
	const answer = await promptNoteField(plugin.app, {
		taskName,
		text: shown,
		sourcePath: file.path,
		otherLines: linesOfOtherNotes(plugin, file, taskName),
		alwaysAsk: {
			label: 'Always ask when completing this task',
			checked: plugin.settings.noteAskingTasks.includes(taskName),
			onChange: (checked) => void setNoteAsking(plugin, taskName, checked),
		},
		checkbox,
	})
	if (!answer) return
	const written = answer.kind === 'save' ? noteTextLines(answer.text) : null
	const edit = plugin.history.begin()
	const outcome = await rewriteNote(
		noteIo(plugin, file, edit),
		(content, day) => {
			const note = new TaskNote(content, day)
			const current = note.findTask(taskName)
			if (!current) return null
			note.setNote(current, written)
			return note.toString()
		}
	)
	if (!wrote(outcome)) return
	const message =
		written === null
			? describeNoteDeleted(taskName)
			: describeNoteSaved(taskName, shown === null)
	if (notice) showUndoNotice(plugin, edit, message)
	else commitSilently(plugin, edit, message)
}

async function linesOfOtherNotes(
	plugin: TaskTimeTracker,
	file: TFile,
	taskName: string
): Promise<string[]> {
	await plugin.vaultTasks.ensureBuilt()
	return otherNoteLines(plugin.vaultTasks.occurrences(taskName), file.path)
}

async function setNoteAsking(
	plugin: TaskTimeTracker,
	taskName: string,
	asking: boolean
): Promise<void> {
	const others = plugin.settings.noteAskingTasks.filter(
		(name) => name !== taskName
	)
	plugin.settings.noteAskingTasks = asking ? [...others, taskName] : others
	await plugin.saveSettings()
}

/**
 * After tasks were ticked, open the note of each one set to always ask for
 * it. When ending the day, each offers to stop asking at the end of a day,
 * which also ends this round, the goal results after it included.
 */
export async function askTaskNotes(
	plugin: TaskTimeTracker,
	file: TFile,
	taskNames: string[],
	{ notice, endingDay = false }: { notice: boolean; endingDay?: boolean }
): Promise<void> {
	const { settings } = plugin
	for (const taskName of new Set(taskNames)) {
		if (endingDay && !settings.askOnEndDay) return
		if (!settings.noteAskingTasks.includes(taskName)) continue
		await editTaskNote(plugin, file, taskName, {
			notice,
			checkbox: endingDay
				? {
						label: SKIP_END_DAY_QUESTIONS,
						checked: false,
						onChange: (skip) => {
							settings.askOnEndDay = !skip
							void plugin.saveSettings()
						},
					}
				: undefined,
		})
	}
}

/**
 * What ticking tasks asks, in order: the notes of those set to always ask
 * for one, then the results of their goals not reached.
 */
export async function askOnTick(
	plugin: TaskTimeTracker,
	file: TFile,
	taskNames: string[],
	options: { notice: boolean; endingDay?: boolean }
): Promise<void> {
	await askTaskNotes(plugin, file, taskNames, options)
	await askUnmetResults(plugin, file, taskNames, options)
}

/** Edit task note…: pick a task of the note, then edit its note. */
async function editTaskNoteFlow(plugin: TaskTimeTracker): Promise<void> {
	const target = await currentTarget(plugin)
	if (!target) return
	const { file } = target
	const tasks = file ? (await readTaskNote(plugin, file)).tasks : []
	if (!file || tasks.length === 0) {
		showNotice(`${NOTICE_ICON.info} No task in this note.`)
		return
	}
	const taskName = await pickOption(plugin.app, {
		placeholder: 'Edit the note of which task?',
		options: tasks.map((task) => ({
			label: task.name,
			note: task.noteFields.length > 0 ? 'has a note' : undefined,
			value: task.name,
		})),
	})
	if (taskName) await editTaskNote(plugin, file, taskName, { notice: true })
}

export function registerNoteFieldCommands(plugin: TaskTimeTracker) {
	plugin.addCommand({
		id: 'edit-task-note',
		name: 'Edit task note…',
		icon: NOTE_FIELD_ICON,
		callback: () => void editTaskNoteFlow(plugin),
	})
}
