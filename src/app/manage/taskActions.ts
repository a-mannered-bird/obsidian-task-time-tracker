import type { BulkEditReport, BulkTransformResult } from 'core/manage/bulkEdit'
import { consolidateTasks, extractTaskBlocks } from 'core/manage/consolidate'
import {
	describeConsolidation,
	describeDeletion,
	describeRetag,
	IRREVERSIBLE_NOTE,
	plural,
	referenceWarnings,
} from 'core/manage/confirmations'
import { NOTICE_ICON, noticeTask } from 'core/model/noticeText'
import { parseTaskInput } from 'core/model/parser'
import { metricRuleOf } from 'core/goals/goalStyle'
import type { TagChange } from 'core/manage/taskEdits'
import { forgetTaskName, migrateTaskNames } from 'core/manage/settingsMigration'
import {
	consolidateInVault,
	deleteInVault,
	previewConsolidation,
	previewDeletion,
	previewRetag,
	retagInVault,
} from 'core/manage/taskOperations'
import {
	consolidationTitle,
	deletionTitle,
	retagTitle,
} from 'core/manage/vaultRun'
import { recordWrites, rewriteNote } from 'core/notes/noteRewrite'
import { BUSY_NOTICE } from 'core/tracking/trackingRun'
import { confirmAction } from 'app/kit/ConfirmActionModal'
import { showNotice } from 'app/kit/notice'
import { runBehindScreen } from 'app/kit/VaultRunModal'
import { promptRetag } from './RetagModal'
import { promptText } from 'app/kit/TextPromptModal'
import type TaskTimeTracker from 'main'
import { noteIo } from 'app/vault/target'
import { showUndoNotice } from 'app/vault/editHistory'

/** Set or clear the color of the tasks. */
export async function setTaskColors(
	plugin: TaskTimeTracker,
	names: string[],
	color: string | null
): Promise<void> {
	const colors = { ...plugin.settings.taskColors }
	for (const name of names) {
		if (color === null) delete colors[name]
		else colors[name] = color
	}
	plugin.settings.taskColors = colors
	await plugin.saveSettings()
}

/**
 * Rename a task across every daily note: ask for the new name, show what
 * the rename does (a collision with an existing task merges into it), run
 * it. Resolves true when notes were rewritten.
 */
export async function renameTask(
	plugin: TaskTimeTracker,
	name: string
): Promise<boolean> {
	const existing = new Set(plugin.vaultTasks.snapshot().map((i) => i.name))
	const target = await promptText(plugin.app, {
		title: `Rename "${name}"`,
		description:
			'Every note is updated. Renaming to the name of another task merges the two.',
		label: 'New name',
		initialValue: name,
		confirmText: 'Rename',
		validate: (value) => {
			const input = parseTaskInput(value)
			if (!input.name) return 'Please enter a name.'
			if (input.tags.length) return 'Tags are not part of the name.'
			if (input.name === name) return 'That is the current name.'
			return null
		},
	})
	if (target === null) return false

	const preview = previewConsolidation(
		plugin.vaultTasks,
		[name],
		target,
		metricRuleOf(plugin.settings.metricSettings)
	)
	const confirmed = await confirmAction(plugin.app, {
		title: `Rename "${name}"`,
		message: describeConsolidation([name], target, preview),
		confirmText: 'Rename',
	})
	if (!confirmed) return false

	return consolidate(plugin, [name], target, existing.has(target))
}

/**
 * Merge several tasks into one across every daily note. The surviving name
 * is chosen in the confirmation (default: the most used one) and must be
 * typed to confirm. Resolves true when notes were rewritten.
 */
export async function mergeTasks(
	plugin: TaskTimeTracker,
	names: string[]
): Promise<boolean> {
	if (names.length < 2) return false
	// Snapshot order is usage-first, so the first selected name wins.
	const byUsage = plugin.vaultTasks
		.snapshot()
		.map((info) => info.name)
		.filter((name) => names.includes(name))
	const survivorDefault = byUsage[0] ?? names[0]!

	const confirmed = await confirmAction(plugin.app, {
		title: `Merge ${plural(names.length, 'task')}`,
		message: [
			// The counts do not depend on which name survives.
			...describeConsolidation(
				names,
				null,
				previewConsolidation(
					plugin.vaultTasks,
					names,
					survivorDefault,
					metricRuleOf(plugin.settings.metricSettings)
				)
			),
			IRREVERSIBLE_NOTE,
		],
		choice: {
			label: 'Surviving name',
			options: names,
			initial: survivorDefault,
		},
		typeToConfirm: (choice) => choice,
		confirmText: 'Merge',
	})
	if (!confirmed) return false

	return consolidate(plugin, names, confirmed.choice, true)
}

/** Run the consolidation with progress, then follow it in the settings. */
async function consolidate(
	plugin: TaskTimeTracker,
	sourceNames: string[],
	targetName: string,
	targetExists: boolean
): Promise<boolean> {
	const report = await runBehindScreen(
		plugin,
		{
			title: consolidationTitle('task', sourceNames, targetName),
			done: 'updated',
		},
		async (onProgress) => {
			const report = await consolidateInVault(
				plugin.app.vault,
				plugin.vaultTasks,
				sourceNames,
				targetName,
				onProgress,
				metricRuleOf(plugin.settings.metricSettings)
			)
			Object.assign(
				plugin.settings,
				migrateTaskNames(plugin.settings, sourceNames, targetName, targetExists)
			)
			await plugin.saveSettings()
			return report
		}
	)

	reportOutcome(report, noticeTask(targetName))
	return report.changedPaths.length > 0
}

/**
 * Delete tasks from every daily note, clocks included, after the ritual:
 * type the name for one task, the count for several. Their colors and hide
 * flags go with them.
 */
export async function deleteTasks(
	plugin: TaskTimeTracker,
	names: string[]
): Promise<boolean> {
	if (names.length === 0) return false
	const preview = previewDeletion(plugin.vaultTasks, names)
	const confirmed = await confirmAction(plugin.app, {
		title:
			names.length === 1
				? `Delete "${names[0]}"`
				: `Delete ${plural(names.length, 'task')}`,
		message: [describeDeletion(names, preview), IRREVERSIBLE_NOTE],
		warnings: referenceWarnings(names),
		typeToConfirm: names.length === 1 ? names[0] : String(names.length),
		confirmText: 'Delete',
	})
	if (!confirmed) return false

	const report = await runBehindScreen(
		plugin,
		{ title: deletionTitle('task', names), done: 'updated' },
		async (onProgress) => {
			const report = await deleteInVault(
				plugin.app.vault,
				plugin.vaultTasks,
				names,
				onProgress
			)
			for (const name of names) {
				Object.assign(plugin.settings, forgetTaskName(plugin.settings, name))
			}
			await plugin.saveSettings()
			return report
		}
	)

	reportOutcome(
		report,
		names[0] && names.length === 1 ? noticeTask(names[0]) : 'Deletion'
	)
	return report.changedPaths.length > 0
}

/** Set the tags of every line of the tasks through the chip editor. */
export async function changeTags(
	plugin: TaskTimeTracker,
	names: string[]
): Promise<boolean> {
	if (names.length === 0) return false
	const change = await promptRetag(plugin.app, {
		names,
		lineTags: names.flatMap((name) =>
			plugin.vaultTasks.occurrences(name).map(({ task }) => task.tags)
		),
		knownTags: plugin.vaultTasks.allTags(),
		mappings: plugin.settings.tagMappings,
	})
	if (!change) return false

	const preview = previewRetag(plugin.vaultTasks, names, change)
	if (preview.taskLines === 0) {
		showNotice(`${NOTICE_ICON.info} No line of the tasks needs that change.`)
		return false
	}
	const confirmed = await confirmAction(plugin.app, {
		title:
			names.length === 1
				? `Tags of "${names[0]}"`
				: `Tags of ${plural(names.length, 'task')}`,
		message: [describeRetag(names, change, preview)],
		confirmText: 'Apply',
	})
	if (!confirmed) return false
	return retagTasks(plugin, names, change)
}

/** Run a tag change the user confirmed. Resolves true when notes were rewritten. */
export async function retagTasks(
	plugin: TaskTimeTracker,
	names: string[],
	change: TagChange
): Promise<boolean> {
	const report = await runBehindScreen(
		plugin,
		{ title: retagTitle(names), done: 'updated' },
		(onProgress) =>
			retagInVault(
				plugin.app.vault,
				plugin.vaultTasks,
				names,
				change,
				onProgress
			)
	)
	reportOutcome(
		report,
		names[0] && names.length === 1 ? noticeTask(names[0]) : 'Tags'
	)
	return report.changedPaths.length > 0
}

/**
 * Join the overlapping clocks of a task in one note — the consolidation
 * engine on a single note with no other name involved. The modification is
 * explained first, until the user asks not to be told again.
 */
export async function joinOverlappingClocks(
	plugin: TaskTimeTracker,
	name: string,
	path: string
): Promise<boolean> {
	if (!plugin.settings.skipOverlapJoinNotice) {
		const file = plugin.app.vault.getFileByPath(path)
		if (!file) {
			showNotice(`${NOTICE_ICON.warning} ${path} no longer exists.`)
			return false
		}
		const content = await plugin.app.vault.cachedRead(file)
		const confirmed = await confirmAction(plugin.app, {
			title: 'Join overlapping clocks',
			message: [`The lines of "${name}" in ${path} change as follows:`],
			diff: {
				before: extractTaskBlocks(content, name),
				after: extractTaskBlocks(
					consolidateTasks(content, [], name).content,
					name
				),
			},
			confirmText: 'Join',
			dontAskAgain: 'Do not show this preview again',
		})
		if (!confirmed) return false
		if (confirmed.dontAskAgain) {
			plugin.settings.skipOverlapJoinNotice = true
			await plugin.saveSettings()
		}
	}
	const file = plugin.app.vault.getFileByPath(path)
	if (!file) {
		showNotice(`${NOTICE_ICON.warning} ${path} no longer exists.`)
		return false
	}
	const edit = plugin.history.begin()
	const recorder = recordWrites(noteIo(plugin, file, edit))
	let removed = 0
	const outcome = await rewriteNote(recorder.io, (content) => {
		const joined = consolidateTasks(content, [], name)
		removed = joined.removedClockLines
		return joined.content
	})
	if (outcome === 'busy') showNotice(BUSY_NOTICE)
	const write = recorder.written()
	if (!write) {
		if (outcome !== 'busy') {
			showNotice(
				`${NOTICE_ICON.info} ${noticeTask(name)}: nothing to join in ${path}.`
			)
		}
		return false
	}
	showUndoNotice(
		plugin,
		edit,
		`${NOTICE_ICON.join} ${noticeTask(name)}: ${plural(removed, 'clock line')} joined in ${path}.`
	)
	return true
}

/** The notice after a bulk run; the notes that failed were on its screen. */
export function reportOutcome(
	report: BulkEditReport<BulkTransformResult>,
	subject: string
) {
	const updated = plural(report.changedPaths.length, 'note')
	showNotice(`${NOTICE_ICON.updated} ${subject}: ${updated} updated.`)
}
