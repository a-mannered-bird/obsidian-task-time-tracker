import {
	MarkdownRenderChild,
	parseYaml,
	type MarkdownPostProcessorContext,
} from 'obsidian'
import { mount, unmount } from 'svelte'
import {
	defaultBlock,
	readBlock,
	STATS_LANGUAGE,
	type ReadBlock,
} from 'core/stats/blockOptions'
import { unavailableStatsText } from 'core/notes/noteLocation'
import type TaskTimeTracker from 'main'
import {
	blockActions,
	copyBlock,
	registerInsertStatsCommand,
} from './blockActions'
import { DrawnBlock } from './blockNote'
import StatsBlock from './StatsBlock.svelte'

export function registerStatsBlocks(plugin: TaskTimeTracker) {
	plugin.registerMarkdownCodeBlockProcessor(
		STATS_LANGUAGE,
		(source, el, ctx) => {
			ctx.addChild(new StatsRenderChild(el, plugin, source, ctx))
		}
	)
	registerInsertStatsCommand(plugin)
}

function parseBlock(source: string): ReadBlock {
	try {
		return readBlock(parseYaml(source) as unknown)
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error)
		return {
			status: 'errors',
			errors: [`Invalid YAML: ${reason}`],
			options: defaultBlock('column'),
		}
	}
}

/** Ties the Svelte component's lifetime to the rendered markdown section. */
class StatsRenderChild extends MarkdownRenderChild {
	private view: ReturnType<typeof mount> | undefined

	constructor(
		containerEl: HTMLElement,
		private plugin: TaskTimeTracker,
		private source: string,
		private ctx: MarkdownPostProcessorContext
	) {
		super(containerEl)
	}

	onload() {
		const { plugin, containerEl, source } = this
		const notes = plugin.getNoteSource()
		if (notes.status !== 'ready') {
			containerEl.createDiv({
				cls: 'task-time-tracker-block-unavailable',
				text: unavailableStatsText(notes.status),
			})
			return
		}
		const block = parseBlock(source)
		const drawn = new DrawnBlock(containerEl, this.ctx, source)
		this.view = mount(StatsBlock, {
			target: containerEl,
			props: {
				plugin,
				block,
				actions: blockActions(plugin, drawn, block),
				oncopy: () => void copyBlock(source),
			},
		})
	}

	onunload() {
		if (this.view) void unmount(this.view)
	}
}
