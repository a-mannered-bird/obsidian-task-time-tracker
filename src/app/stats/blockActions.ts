import { MarkdownView } from 'obsidian'
import { NOTICE_ICON } from 'core/model/noticeText'
import {
	deleteBlock,
	duplicateBlock,
	insertBlock,
	lineAfterInsertion,
	newBlock,
	replaceBlock,
} from 'core/stats/blockLines'
import {
	formatBlock,
	hasComments,
	type BlockOptions,
	type ReadBlock,
} from 'core/stats/blockOptions'
import { showNotice } from 'app/kit/notice'
import type TaskTimeTracker from 'main'
import { writeBlock, type DrawnBlock } from './blockNote'
import { editStatsBlock } from './StatsEditorModal'

/** What can be done with a block drawn from a note. */
export type BlockActions = {
	edit: () => void
	/** Write it with other options, as sorting a table does. */
	write: (options: BlockOptions) => void
	duplicate: () => void
	remove: () => void
}

const COMMENTS_WARNING =
	'This block holds YAML comments. Saving it from here removes them.'

/** The actions on a drawn block; null when it has no note to be written in. */
export function blockActions(
	plugin: TaskTimeTracker,
	drawn: DrawnBlock,
	block: ReadBlock
): BlockActions | null {
	const file = drawn.file(plugin)
	if (!file) return null
	const replace = (source: string, message: string) => {
		const place = drawn.place()
		void writeBlock(plugin, file, message, (content) =>
			replaceBlock(content, place, source)
		)
	}
	const edit = async () => {
		const source = await editStatsBlock(plugin, {
			title: 'Edit statistics block',
			initial:
				block.status === 'ok' || block.status === 'errors'
					? block.options
					: null,
			saveLabel: 'Save',
			...(hasComments(drawn.source) ? { warning: COMMENTS_WARNING } : {}),
		})
		if (source !== null)
			replace(source, `${NOTICE_ICON.edit} Statistics block changed.`)
	}
	return {
		edit: () => void edit(),
		write: (options) =>
			replace(
				formatBlock(options),
				`${NOTICE_ICON.edit} Statistics table sorted.`
			),
		duplicate: () => {
			const place = drawn.place()
			void writeBlock(
				plugin,
				file,
				`${NOTICE_ICON.add} Statistics block duplicated.`,
				(content) => duplicateBlock(content, place)
			)
		},
		remove: () => {
			const place = drawn.place()
			void writeBlock(
				plugin,
				file,
				`${NOTICE_ICON.remove} Statistics block deleted.`,
				(content) => deleteBlock(content, place)
			)
		},
	}
}

export async function copyBlock(source: string): Promise<void> {
	await navigator.clipboard.writeText(newBlock(source))
	showNotice(`${NOTICE_ICON.done} Statistics block copied.`)
}

/** The command adding a block to the note open, where its cursor is. */
export function registerInsertStatsCommand(plugin: TaskTimeTracker): void {
	plugin.addCommand({
		id: 'insert-statistics-block',
		name: 'Insert statistics block…',
		icon: 'chart-column',
		checkCallback: (checking) => {
			const view = plugin.app.workspace.getActiveViewOfType(MarkdownView)
			if (!view?.file) return false
			if (!checking) void insertStatsBlock(plugin, view)
			return true
		},
	})
}

async function insertStatsBlock(
	plugin: TaskTimeTracker,
	view: MarkdownView
): Promise<void> {
	const { file, editor } = view
	if (!file) return
	// Reading view has no cursor: the block goes at the end of the note.
	const editing = view.getMode() === 'source'
	const cursor = editing ? editor.getCursor().line : Infinity
	const source = await editStatsBlock(plugin, {
		title: 'Insert statistics block',
		initial: null,
		saveLabel: 'Insert',
	})
	if (source === null) return
	const written = await writeBlock(
		plugin,
		file,
		`${NOTICE_ICON.add} Statistics block added.`,
		(content) => insertBlock(content, cursor, source)
	)
	if (!written || !editing || view.file !== file) return
	// On the block, the cursor would show its source instead of its chart.
	const content = await plugin.app.vault.read(file)
	const line = lineAfterInsertion(content, cursor)
	if (editor.getValue() === content) editor.setCursor({ line, ch: 0 })
}
