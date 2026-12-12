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
import { dismissGoalSuggestions } from './goalActions'
import { promptPerPeriod } from 'app/kit/periodPrompt'
import { lastTagPeriod } from 'core/goals/goalStyle'
import { showNotice } from 'app/kit/notice'
import { CREATE_ICON } from 'core/model/icons'
import type TaskTimeTracker from 'main'
import { currentTarget, noteIo, targetIo, wrote } from 'app/vault/target'
import { commitSilently, showUndoNotice } from 'app/vault/editHistory'

/** Set a tag goal's target typed in its card: a duration, `<` for at most. */
export async function setTagGoalTarget(
	plugin: TaskTimeTracker,
	file: TFile,
	key: TagGoalKey,
	typed: string
): Promise<void> {
	const time = parseTypedTimeTargetEdit(typed)
	if ('error' in time) {
		showNotice(`${NOTICE_ICON.warning} ${time.error}.`)
		return
	}
	const cardId = goalKeyId(tagGoalKey(key.tag, key.period))
	const edit = plugin.history.begin()
	let written: TagGoal | null = null
	const outcome = await rewriteNote(noteIo(plugin, file, edit), (content) =>
		updateTagGoal(content, key, (goal) => {
			written = { ...goal, ...timeTargetAfter(goal, time) }
			plugin.goalWatch.expectCardTarget(file.path, cardId, tagTimeGoal(written))
			return written
		})
	)
	if (wrote(outcome) && written)
		commitSilently(plugin, edit, describeTagGoalSet(written))
	else plugin.goalWatch.dropCardTarget(file.path, cardId)
}

/** Remove the tag goal from the note's `tag_goals`, with Undo, dismissing its suggestion for the day. */
export async function deleteTagGoal(
	plugin: TaskTimeTracker,
	file: TFile,
	date: Date,
	key: TagGoalKey
): Promise<void> {
	const edit = plugin.history.begin()
	const recorder = recordWrites(noteIo(plugin, file, edit))
	let deleted: TagGoal | null = null
	const outcome = await rewriteNote(recorder.io, (content) => {
		deleted =
			noteTagGoals(content).find((goal) => sameTagGoal(goal, key)) ?? null
		return removeTagGoals(content, (goal) => sameTagGoal(goal, key))
	})
	const write = recorder.written()
	if (!wrote(outcome) || !write || !deleted) return
	showUndoNotice(plugin, edit, describeTagGoalDeleted(deleted))
	await dismissGoalSuggestions(plugin, date, [tagGoalKey(key.tag, key.period)])
}

/**
 * Set tag goal…: pick a tag (those used in the vault, most recent first,
 * or type a new one), then its time target and period; one already set
 * for that period is replaced. Written to the note's `tag_goals`, with
 * Change and Undo. Resolves to the id of the goal's card once written.
 */
export async function setTagGoalFlow(
	plugin: TaskTimeTracker
): Promise<string | null> {
	const target = await currentTarget(plugin)
	if (!target) return null
	await plugin.vaultTasks.ensureBuilt()
	const tags = plugin.vaultTasks.tagsByRecency()
	const tag = await pickOption(plugin.app, {
		placeholder: 'Set a time goal for which tag?',
		options: tags.map((t) => ({ label: t, value: t })),
		create: (query) => {
			const typed = typedTag(query)
			return typed && !tags.includes(typed)
				? [{ label: `New tag "${typed}"`, icon: CREATE_ICON, value: typed }]
				: []
		},
	})
	return tag ? promptTagGoal(plugin, tag) : null
}

/**
 * Ask for the tag's time target and write it to the command target's note;
 * the id of the goal's card once written.
 */
async function promptTagGoal(
	plugin: TaskTimeTracker,
	tag: string
): Promise<string | null> {
	const typed = await promptPerPeriod(
		plugin.app,
		{
			title: `Time goal for ${tag}`,
			description:
				'Time covered by the tasks carrying the tag. Put < in front for at most, like <2h.',
			label: 'Target',
			placeholder: '6h',
			validate: (text) => {
				const time = parseTypedTimeTarget(text)
				return 'error' in time ? time.error : null
			},
		},
		lastTagPeriod(plugin.vaultTasks.notes(), tag)
	)
	if (typed === null) return null
	const time = parseTypedTimeTarget(typed.text)
	if ('error' in time) return null
	const goal: TagGoal = { tag, ...time, period: typed.period }

	const target = await currentTarget(plugin)
	if (!target) return null
	const edit = plugin.history.begin()
	const outcome = await rewriteNote(targetIo(plugin, target, edit), (current) =>
		setTagGoals(current, [goal])
	)
	if (!wrote(outcome)) return null
	showUndoNotice(plugin, edit, describeTagGoalSet(goal), [
		{ label: 'Change', run: () => void promptTagGoal(plugin, tag) },
	])
	return goalKeyId(tagGoalKey(tag, goal.period))
}

export function registerTagGoalCommands(plugin: TaskTimeTracker) {
	plugin.addCommand({
		id: 'set-tag-goal',
		name: 'Set tag goal…',
		icon: 'tags',
		callback: () => void setTagGoalFlow(plugin),
	})
}
