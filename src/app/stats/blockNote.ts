import { EditorView } from '@codemirror/view'
import type { MarkdownPostProcessorContext, TFile } from 'obsidian'
import { NOTICE_ICON } from 'core/model/noticeText'
import { rewriteText } from 'core/notes/noteRewrite'
import { sameSource, type BlockPlace } from 'core/stats/blockLines'
import { STATS_LANGUAGE } from 'core/stats/blockOptions'
import { showNotice } from 'app/kit/notice'
import { showUndoNotice } from 'app/vault/editHistory'
import { noteTextIo } from 'app/vault/target'
import type TaskTimeTracker from 'main'

const BLOCK_GONE_NOTICE = `${NOTICE_ICON.warning} The block changed in the meantime, so nothing was written. Try again.`

/** The source of each block drawn, to tell identical ones apart. */
const sources = new WeakMap<Element, string>()

/** The block as drawn: its element, its source and the note it came from. */
export class DrawnBlock {
	constructor(
		private readonly el: HTMLElement,
		private readonly ctx: MarkdownPostProcessorContext,
		readonly source: string
	) {
		sources.set(el, source)
	}

	/** Its note; null in a canvas text card, which has no file to write to. */
	file(plugin: TaskTimeTracker): TFile | null {
		return plugin.app.vault.getFileByPath(this.ctx.sourcePath)
	}

	/**
	 * Where it is in its note, read when it is about to be written. Obsidian
	 * tells the lines of the part of the note drawn with it, the whole callout
	 * or list around it included; within that part it is counted among the
	 * blocks with the same source.
	 */
	place(): BlockPlace {
		const part = this.el.closest(
			'.markdown-preview-section > div, .cm-embed-block'
		)
		const drawn = part?.querySelectorAll(`.block-language-${STATS_LANGUAGE}`)
		const same = Array.from(drawn ?? []).filter((el) =>
			sameSource(sources.get(el) ?? '', this.source)
		)
		return {
			source: this.source,
			from:
				this.ctx.getSectionInfo(this.el)?.lineStart ?? this.lineInEditor(part),
			nth: Math.max(same.indexOf(this.el), 0),
		}
	}

	/**
	 * In Live Preview, Obsidian says nothing of the lines of a callout; the
	 * editor knows where each of its widgets starts.
	 */
	private lineInEditor(part: Element | null): number | null {
		const editorEl = this.el.closest<HTMLElement>('.cm-editor')
		const view = editorEl && EditorView.findFromDOM(editorEl)
		if (!view || !part) return null
		return view.state.doc.lineAt(view.posAtDOM(part)).number - 1
	}
}

/** Write a change of a block in its note, with a notice to undo it. */
export async function writeBlock(
	plugin: TaskTimeTracker,
	file: TFile,
	message: string,
	transform: (content: string) => string | null
): Promise<boolean> {
	const edit = plugin.history.begin()
	const outcome = await rewriteText(noteTextIo(plugin, file, edit), transform)
	if (outcome === 'gone' || outcome === 'busy') {
		showNotice(BLOCK_GONE_NOTICE)
		return false
	}
	showUndoNotice(plugin, edit, message)
	return true
}
