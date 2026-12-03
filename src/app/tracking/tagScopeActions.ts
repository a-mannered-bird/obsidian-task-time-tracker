import type { TFile } from 'obsidian'
import type { TagChange } from 'core/manage/taskEdits'
import { tagScopeQuestion } from 'core/tracking/tagScope'
import { dismissIssues } from 'app/manage/issueActions'
import { retagTasks } from 'app/manage/taskActions'
import { saveOpenEditors } from 'app/vault/target'
import type TaskTimeTracker from 'main'
import { promptTagScope } from './TagScopeModal'
import { setTaskTags } from './trackerActions'

type TagScope =
	| { kind: 'everywhere'; change: TagChange }
	| { kind: 'note'; dismiss: string | null }

/**
 * Where the tags changed in a note go: asked when other notes hold the task
 * with other tags, that note alone otherwise. Null when dismissed.
 */
export async function chooseTagScope(
	plugin: TaskTimeTracker,
	file: TFile,
	taskName: string,
	before: string[],
	tags: string[]
): Promise<TagScope | null> {
	const noteOnly: TagScope = { kind: 'note', dismiss: null }
	if (before.join(' ') === tags.join(' ')) return noteOnly
	await plugin.vaultTasks.ensureBuilt()
	const question = tagScopeQuestion(
		plugin.vaultTasks,
		plugin.settings,
		file.path,
		taskName,
		tags
	)
	if (!question) return noteOnly
	const answer = await promptTagScope(plugin.app, taskName, question)
	if (!answer) return null
	return answer.scope === 'everywhere'
		? { kind: 'everywhere', change: question.change }
		: { kind: 'note', dismiss: answer.keepWarning ? null : question.warningKey }
}

export async function applyTags(
	plugin: TaskTimeTracker,
	file: TFile,
	taskName: string,
	tags: string[],
	scope: TagScope
): Promise<void> {
	if (scope.kind === 'everywhere') {
		await saveOpenEditors(plugin, file)
		await retagTasks(plugin, [taskName], scope.change)
		return
	}
	const written = await setTaskTags(plugin, file, taskName, tags)
	if (!written || scope.dismiss === null) return
	await dismissIssues(plugin, [scope.dismiss])
	plugin.issues.recheck()
}
