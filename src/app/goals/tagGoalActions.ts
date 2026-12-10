import type { TFile } from 'obsidian'
import type { TagGoal } from 'core/model/types/goals'
import {
	describeTagGoalDeleted,
	describeTagGoalSet,
	tagGoalKey,
	tagTimeGoal,
} from 'core/goals/goalCards'
import {
	goalKeyId,
	parseTypedTimeTarget,
	parseTypedTimeTargetEdit,
	timeTargetAfter,
} from 'core/goals/goalEdits'
import { recordWrites, rewriteNote } from 'core/notes/noteRewrite'
import { NOTICE_ICON } from 'core/model/noticeText'
import {
	noteTagGoals,
	removeTagGoals,
	sameTagGoal,
	setTagGoals,
	type TagGoalKey,
	updateTagGoal,
} from 'core/model/tagGoals'
import { typedTag } from 'core/manage/taskEdits'
import { pickOption } from 'app/kit/OptionSuggestModal'
import { promptText } from 'app/kit/TextPromptModal'
import { showNotice } from 'app/kit/notice'
import type TaskTimeTracker from 'main'
import {
	currentTarget,
	noteIo,
	readNoteContent,
	targetIo,
	wrote,
} from 'app/vault/target'
import { commitSilently, showUndoNotice } from 'app/vault/editHistory'

/** Set a tag goal's target typed in its card: a duration, `<` for at most. */
export async function setTagGoalTarget(
	plugin: TaskTimeTracker,
	file: TFile,
	tag: string,
	typed: string
): Promise<void> {
	const time = parseTypedTimeTargetEdit(typed)
	if ('error' in time) {
		showNotice(`${NOTICE_ICON.warning} ${time.error}.`)
		return
	}
	const cardId = goalKeyId(tagGoalKey(tag, 'day'))
	const edit = plugin.history.begin()
	let written: TagGoal | null = null
	const outcome = await rewriteNote(noteIo(plugin, file, edit), (content) =>
		updateTagGoal(content, { tag, period: 'day' }, (goal) => {
			written = { ...goal, ...timeTargetAfter(goal, time) }
			plugin.goalWatch.expectCardTarget(file.path, cardId, tagTimeGoal(written))
			return written
		})
	)
	if (wrote(outcome) && written)
		commitSilently(plugin, edit, describeTagGoalSet(written))
	else plugin.goalWatch.dropCardTarget(file.path, cardId)
}

/** Remove the tag goal from the note's `tag_goals`, with Undo. */
export async function deleteTagGoal(
	plugin: TaskTimeTracker,
	file: TFile,
	tag: string
): Promise<void> {
	const edit = plugin.history.begin()
	const recorder = recordWrites(noteIo(plugin, file, edit))
	let deleted: TagGoal | null = null
	const outcome = await rewriteNote(recorder.io, (content) => {
		const key: TagGoalKey = { tag, period: 'day' }
		deleted =
			noteTagGoals(content).find((goal) => sameTagGoal(goal, key)) ?? null
		return removeTagGoals(content, (goal) => sameTagGoal(goal, key))
	})
	const write = recorder.written()
	if (!wrote(outcome) || !write || !deleted) return
	showUndoNotice(plugin, edit, describeTagGoalDeleted(deleted))
}

/**
 * Set tag goal…: pick a tag (those used in the vault, most recent first,
 * minus those with a goal on this day; or type a new one), then its time
 * target. Written to the note's `tag_goals`, with Change and Undo.
 */
export async function setTagGoalFlow(plugin: TaskTimeTracker): Promise<void> {
	const target = await currentTarget(plugin)
	if (!target) return
	await plugin.vaultTasks.ensureBuilt()
	const content = target.file ? await readNoteContent(plugin, target.file) : ''
	const taken = new Set(noteTagGoals(content).map((goal) => goal.tag))
	const tag = await pickOption(plugin.app, {
		placeholder: 'Set a time goal for which tag?',
		options: plugin.vaultTasks
			.tagsByRecency()
			.filter((t) => !taken.has(t))
			.map((t) => ({ label: t, value: t })),
		create: (query) => {
			const typed = typedTag(query)
			return typed && !taken.has(typed)
				? [{ label: `➕ New tag "${typed}"`, value: typed }]
				: []
		},
	})
	if (tag) await promptTagGoal(plugin, tag)
}

/** Ask for the tag's time target and write it to the command target's note. */
async function promptTagGoal(
	plugin: TaskTimeTracker,
	tag: string
): Promise<void> {
	const typed = await promptText(plugin.app, {
		title: `Time goal for ${tag}`,
		description:
			'Time covered by the tasks carrying the tag. Put < in front for at most, like <2h.',
		label: 'Target',
		placeholder: '6h',
		validate: (text) => {
			const time = parseTypedTimeTarget(text)
			return 'error' in time ? time.error : null
		},
	})
	if (typed === null) return
	const time = parseTypedTimeTarget(typed)
	if ('error' in time) return
	const goal: TagGoal = { tag, ...time, period: 'day' }

	const target = await currentTarget(plugin)
	if (!target) return
	const edit = plugin.history.begin()
	const outcome = await rewriteNote(targetIo(plugin, target, edit), (current) =>
		setTagGoals(current, [goal])
	)
	if (!wrote(outcome)) return
	showUndoNotice(plugin, edit, describeTagGoalSet(goal), [
		{ label: 'Change', run: () => void promptTagGoal(plugin, tag) },
	])
}

export function registerTagGoalCommands(plugin: TaskTimeTracker) {
	plugin.addCommand({
		id: 'set-tag-goal',
		name: 'Set tag goal…',
		icon: 'tags',
		callback: () => void setTagGoalFlow(plugin),
	})
}
