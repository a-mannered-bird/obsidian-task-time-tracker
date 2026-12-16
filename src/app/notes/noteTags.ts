import {
	RangeSetBuilder,
	StateEffect,
	type EditorState,
} from '@codemirror/state'
import {
	Decoration,
	EditorView,
	ViewPlugin,
	WidgetType,
	type DecorationSet,
	type PluginValue,
	type ViewUpdate,
} from '@codemirror/view'
import { MarkdownRenderChild, setIcon } from 'obsidian'
import { tagColor } from 'core/model/chartColors'
import { tagIcon, type ShownIcon } from 'core/model/icons'
import { taskTagRanges, type TagRange } from 'core/model/tagRanges'
import { followSetting } from 'app/kit/followSetting.svelte'
import { iconAvailable } from 'app/kit/icon'
import { noteDay } from 'app/vault/target'
import type TaskTimeTracker from 'main'
import { isLivePreview, pathOf } from './livePreview'

const TAG_CLASS = 'task-time-tracker-note-tag'
const ICON_CLASS = 'task-time-tracker-note-tag-icon'

/**
 * Draw the tags of task lines with the icon and color set for them, in the
 * tracking notes only: in Reading view and in Live Preview.
 */
export function registerNoteTags(plugin: TaskTimeTracker): void {
	plugin.registerMarkdownPostProcessor((el, context) => {
		if (!noteDay(plugin, context.sourcePath)) return
		const tags = renderedTaskTags(el)
		if (tags.length === 0) return
		// At once too, as an export does not wait.
		drawRenderedTags(plugin, tags)
		context.addChild(new RenderedTags(el, plugin, tags))
	})
	plugin.registerEditorExtension(livePreviewTags(plugin))
}

type TagLook = { color?: string; icon: ShownIcon | null }

function tagLook(plugin: TaskTimeTracker, tag: string): TagLook {
	const { tagMappings } = plugin.settings
	return {
		color: tagColor(tag, tagMappings),
		icon: tagIcon([tag], tagMappings, iconAvailable),
	}
}

function iconElement({ id, color }: ShownIcon): HTMLElement {
	const icon = window.activeDocument.createElement('span')
	icon.addClass(ICON_CLASS)
	icon.ariaHidden = 'true'
	if (color) icon.style.setProperty('--icon-color', color)
	setIcon(icon, id)
	return icon
}

// ----- Reading view -----

class RenderedTags extends MarkdownRenderChild {
	constructor(
		containerEl: HTMLElement,
		private plugin: TaskTimeTracker,
		private tags: HTMLElement[]
	) {
		super(containerEl)
	}

	onload() {
		this.register(
			followSetting(
				() => this.plugin.liveSettings.current.tagMappings,
				() => drawRenderedTags(this.plugin, this.tags)
			)
		)
	}
}

function drawRenderedTags(plugin: TaskTimeTracker, tags: HTMLElement[]): void {
	for (const el of tags) {
		el.querySelector(`.${ICON_CLASS}`)?.remove()
		const { color, icon } = tagLook(plugin, el.textContent ?? '')
		el.addClass(TAG_CLASS)
		el.toggleClass('has-color', color !== undefined)
		el.style.setProperty('--chip-color', color ?? null)
		if (icon) el.prepend(iconElement(icon))
	}
}

function renderedTaskTags(el: HTMLElement): HTMLElement[] {
	return el.findAll('li.task-list-item a.tag').filter((tag) => {
		const item = tag.closest<HTMLElement>('li')
		return (
			item !== null &&
			/^[ xX]?$/.test(item.dataset.task ?? '-') &&
			isOnFirstLine(tag, item)
		)
	})
}

/** Whether the tag is beside the task's name, not on a line under it. */
function isOnFirstLine(tag: HTMLElement, item: HTMLElement): boolean {
	const range = item.ownerDocument.createRange()
	range.setStart(item, 0)
	range.setEndBefore(tag)
	const before = range.cloneContents()
	// With strict line breaks, a line ends with a newline in the text alone.
	return (
		!before.querySelector('br') &&
		!(before.textContent ?? '').trimStart().includes('\n')
	)
}

// ----- Live Preview -----

const tagsRestyled = StateEffect.define<null>()

class TagIconWidget extends WidgetType {
	constructor(private readonly icon: ShownIcon) {
		super()
	}

	eq(other: TagIconWidget): boolean {
		return (
			other.icon.id === this.icon.id && other.icon.color === this.icon.color
		)
	}

	/** Obsidian's classes make it the opening edge of the tag's pill. */
	toDOM(): HTMLElement {
		const start = window.activeDocument.createElement('span')
		start.addClasses([
			'cm-hashtag',
			'cm-hashtag-begin',
			'task-time-tracker-note-tag-start',
		])
		start.append(iconElement(this.icon))
		return start
	}

	ignoreEvent(): boolean {
		return false
	}
}

function livePreviewTags(plugin: TaskTimeTracker) {
	class LivePreviewTags implements PluginValue {
		decorations: DecorationSet
		private tags: TagRange[]
		private readonly unfollow: () => void

		constructor(view: EditorView) {
			this.tags = this.read(view.state)
			this.decorations = this.draw(view.state)
			this.unfollow = followSetting(
				() => plugin.liveSettings.current.tagMappings,
				() => view.dispatch({ effects: tagsRestyled.of(null) })
			)
		}

		update({ state, startState, docChanged, transactions }: ViewUpdate): void {
			const reread = docChanged || pathOf(state) !== pathOf(startState)
			if (reread) this.tags = this.read(state)
			if (
				reread ||
				isLivePreview(state) !== isLivePreview(startState) ||
				transactions.some(({ effects }) =>
					effects.some((effect) => effect.is(tagsRestyled))
				)
			) {
				this.decorations = this.draw(state)
			}
		}

		destroy(): void {
			this.unfollow()
		}

		private read(state: EditorState): TagRange[] {
			const path = pathOf(state)
			return path !== undefined && noteDay(plugin, path)
				? taskTagRanges(state.doc.toString().split('\n'))
				: []
		}

		private draw(state: EditorState): DecorationSet {
			const builder = new RangeSetBuilder<Decoration>()
			if (!isLivePreview(state)) return builder.finish()
			for (const { lineIndex, tag, from, to } of this.tags) {
				const { color, icon } = tagLook(plugin, tag)
				if (!color && !icon) continue
				const start = state.doc.line(lineIndex + 1).from
				const classes = [
					TAG_CLASS,
					...(color ? ['has-color'] : []),
					...(icon ? ['has-icon'] : []),
				]
				builder.add(
					start + from,
					start + to,
					Decoration.mark({
						class: classes.join(' '),
						attributes: color ? { style: `--chip-color: ${color}` } : {},
						// Holds the icon, a widget at its very start.
						inclusiveStart: true,
					})
				)
				if (icon) {
					builder.add(
						start + from,
						start + from,
						Decoration.widget({ widget: new TagIconWidget(icon), side: 1 })
					)
				}
			}
			return builder.finish()
		}
	}
	return ViewPlugin.fromClass(LivePreviewTags, {
		// Outer, so that the mark wraps Obsidian's own spans of the tag, which
		// then inherit its colors: plain decorations end up inside them,
		// whatever their precedence.
		provide: (self) =>
			EditorView.outerDecorations.of(
				(view) => view.plugin(self)?.decorations ?? Decoration.none
			),
	})
}
