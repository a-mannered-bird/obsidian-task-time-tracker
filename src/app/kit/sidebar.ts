import type { App, WorkspaceLeaf } from 'obsidian'

/** The sidebar (on mobile, the drawer) holding the leaf, if one does. */
export function sidebarOf(app: App, leaf: WorkspaceLeaf) {
	const { leftSplit, rightSplit } = app.workspace
	return [leftSplit, rightSplit].find((split) => split === leaf.getRoot())
}
