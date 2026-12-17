import { browser, expect } from '@wdio/globals'
import type { ChainablePromiseElement } from 'webdriverio'

/**
 * A goal's row shows its controls (− / +, ⋯, the speed) only under the
 * mouse. Hovered by its icon, which no control appearing ever moves.
 */
export async function showControls(row: ChainablePromiseElement) {
	await row.$('.row-icon').moveTo()
	await expect(row.$('button[aria-label^="Actions for"]')).toBeDisplayed()
}

/**
 * The pointer away from every row, on the tab bar: what a row shows at
 * rest. A test's pointer stays where the last one left it.
 */
export async function restRows() {
	await browser.$('button[role="tab"]=Goals').moveTo()
}

/** A control of a goal's row (⋯, − / +, ✕ / ✓), its row hovered so it shows. */
export async function goalControl(label: string) {
	const control = browser.$(`[role="listitem"] button[aria-label="${label}"]`)
	await showControls(control.$('./ancestor::*[@role="listitem"][1]'))
	return control
}

/**
 * A narrow period row leaves its speed out. The right sidebar's width has
 * no public API: `setSize` is Obsidian's own. The width stays with the
 * workspace, not the vault: a test widening it restores it.
 */
export async function setSidebarWidth(width: number): Promise<number> {
	return browser.executeObsidian(({ app }, width) => {
		const split = app.workspace.rightSplit
		const resizable = (
			split: object
		): split is { setSize(width: number): void } =>
			'setSize' in split && typeof split.setSize === 'function'
		if (!resizable(split)) {
			throw new Error('The right sidebar has no setSize any more')
		}
		const sidebar = document.querySelector('.mod-right-split')
		const before = sidebar?.getBoundingClientRect().width ?? width
		split.setSize(width)
		return before
	}, width)
}
