import { RangeSetBuilder, type EditorState } from '@codemirror/state'
import {
	Decoration,
	EditorView,
	ViewPlugin,
	WidgetType,
	type DecorationSet,
	type PluginValue,
	type ViewUpdate,
} from '@codemirror/view'
import {
	editorInfoField,
	editorLivePreviewField,
	setIcon,
	type IconName,
	type MarkdownPostProcessorContext,
} from 'obsidian'
import { METRIC_GOAL_ICON } from 'core/goals/goalCards'
import {
	labelEnd,
	lineLabels,
	matchLabels,
	type LineKey,
	type LineLabel,
} from 'core/model/lineLabels'
import { NOTE_FIELD_ICON } from 'core/model/noteField'
import { getIndent } from 'core/model/parser'
import { PLAN_ICON } from 'core/model/plannedTime'
import { noteDay } from 'app/vault/target'
import type TaskTimeTracker from 'main'

const ICON: Record<LineKey, IconName> = {
	clock: 'lucide-clock',
	plan: PLAN_ICON,
	goal: METRIC_GOAL_ICON,
	note: NOTE_FIELD_ICON,
}

/**
 * Draw the word opening each of the plugin's lines as an icon, in the
 * tracking notes only: in Reading view, and in Live Preview away from the
 * line being edited. The notes themselves are never changed.
 */
export function registerLineIcons(plugin: TaskTimeTracker): void {
	plugin.registerMarkdownPostProcessor((el, context) =>
		drawRenderedLabels(plugin, el, context)
	)
	plugin.registerEditorExtension(livePreviewLabels(plugin))
}

function labelIcon({ key, repeated }: LineLabel): HTMLElement {
	const icon = window.activeDocument.createElement('span')
	icon.addClass('task-time-tracker-line-icon')
	setIcon(icon, ICON[key])
	if (repeated) {
		// Its place is kept, so the lines of a note stay aligned.
		icon.addClass('is-repeated')
		icon.ariaHidden = 'true'
	} else {
		icon.setAttrs({ role: 'img', 'aria-label': key })
	}
	return icon
}

// ----- Reading view -----

function drawRenderedLabels(
	plugin: TaskTimeTracker,
	el: HTMLElement,
	context: MarkdownPostProcessorContext
): void {
	if (!el.querySelector('li')) return
	const day = noteDay(plugin, context.sourcePath)
	const section = day && context.getSectionInfo(el)
	if (!section) return
	const starts = labelledTexts(el)
	const labels = matchLabels(
		section.text.split('\n').slice(section.lineStart, section.lineEnd + 1),
		starts.length,
		day
	)
	labels?.forEach((label, index) => {
		const text = starts[index]
		if (!label || !text) return
		text.data = text.data.slice(labelEnd(text.data))
		text.before(labelIcon(label))
	})
}

/** A rendered line opening with one of the words, in a text node. */
const LABELLED = /(^|\n)([ \t]*)(?:clock|plan|goal|note):/gi

/**
 * The texts opening a rendered line of the lists with one of the words, in
 * order, split so that each starts at the word: with Obsidian's strict line
 * breaks on, one text holds several lines, the break between them showing as
 * a space.
 */
function labelledTexts(el: HTMLElement): Text[] {
	const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT)
	const texts: Text[] = []
	while (walker.nextNode()) {
		const node = walker.currentNode
		if (node.instanceOf(Text) && node.parentElement?.matches('li, li > p')) {
			texts.push(node)
		}
	}
	return texts.flatMap((text) => {
		const starts = Array.from(text.data.matchAll(LABELLED))
			.filter((match) => match[1] !== '' || opensLine(text))
			.map((match) => match.index + match[1]!.length + match[2]!.length)
		// From the last, so that splitting leaves the earlier offsets right.
		return starts
			.reverse()
			.map((start) => (start === 0 ? text : text.splitText(start)))
			.reverse()
	})
}

/** Whether nothing the user wrote comes before the node on its line. */
function opensLine(node: Node): boolean {
	const before = node.previousSibling
	if (!before) return true
	if (!before.instanceOf(HTMLElement)) return false
	return before.matches('br, input, .list-bullet, .list-collapse-indicator')
}

// ----- Live Preview -----

class LabelWidget extends WidgetType {
	constructor(private readonly label: LineLabel) {
		super()
	}

	eq(other: LabelWidget): boolean {
		return (
			other.label.key === this.label.key &&
			other.label.repeated === this.label.repeated
		)
	}

	toDOM(): HTMLElement {
		return labelIcon(this.label)
	}

	/** A click on the icon puts the cursor on the line, as on its text. */
	ignoreEvent(): boolean {
		return false
	}
}

function livePreviewLabels(plugin: TaskTimeTracker) {
	class LivePreviewLabels implements PluginValue {
		decorations: DecorationSet
		private labels: LineLabel[]

		constructor(view: EditorView) {
			this.labels = this.read(view.state)
			this.decorations = this.draw(view)
		}

		update(update: ViewUpdate): void {
			const { state, startState } = update
			const moved = pathOf(state) !== pathOf(startState)
			if (update.docChanged || moved) this.labels = this.read(state)
			if (
				update.docChanged ||
				moved ||
				update.selectionSet ||
				update.focusChanged ||
				isLivePreview(state) !== isLivePreview(startState)
			) {
				this.decorations = this.draw(update.view)
			}
		}

		private read(state: EditorState): LineLabel[] {
			const path = pathOf(state)
			const day = path === undefined ? null : noteDay(plugin, path)
			return day ? lineLabels(state.doc.toString().split('\n'), day) : []
		}

		private draw(view: EditorView): DecorationSet {
			const { state } = view
			const builder = new RangeSetBuilder<Decoration>()
			if (!isLivePreview(state)) return builder.finish()
			// Not `view.hasFocus`, false while another app is in front: the line
			// would change each time the user switches windows.
			const editing = view.root.activeElement === view.contentDOM
			for (const label of this.labels) {
				const line = state.doc.line(label.lineIndex + 1)
				const edited =
					editing &&
					state.selection.ranges.some(
						({ from, to }) => from <= line.to && to >= line.from
					)
				if (edited) continue
				builder.add(
					line.from + getIndent(line.text).length,
					line.from + labelEnd(line.text),
					Decoration.replace({ widget: new LabelWidget(label) })
				)
			}
			return builder.finish()
		}
	}
	return ViewPlugin.fromClass(LivePreviewLabels, {
		decorations: (value) => value.decorations,
	})
}

function isLivePreview(state: EditorState): boolean {
	return state.field(editorLivePreviewField, false) ?? false
}

function pathOf(state: EditorState): string | undefined {
	return state.field(editorInfoField, false)?.file?.path
}
