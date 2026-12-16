import type { EditorState } from '@codemirror/state'
import { editorInfoField, editorLivePreviewField } from 'obsidian'

export function isLivePreview(state: EditorState): boolean {
	return state.field(editorLivePreviewField, false) ?? false
}

/** The path of the note an editor shows. */
export function pathOf(state: EditorState): string | undefined {
	return state.field(editorInfoField, false)?.file?.path
}
