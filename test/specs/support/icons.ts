import { browser, expect } from '@wdio/globals'
import type { ChainablePromiseElement } from 'webdriverio'

/**
 * Asserts the icon drawn in the element: Obsidian classes an icon's svg
 * with its id (`lucide-star`), and the icon has no accessible name.
 */
export async function expectIcon(element: ChainablePromiseElement, id: string) {
	await expect(element.$('svg')).toHaveElementClass(id)
}

/** The icon picker's search field. */
export function iconSearch(picker: ChainablePromiseElement) {
	return picker.$('input[aria-label="Search icons"]')
}

/** The name of the icon the arrows are on, under the grid. */
export function iconName(picker: ChainablePromiseElement) {
	return picker.$('div[aria-live="polite"]')
}

/**
 * Searches the open icon picker and picks the first match with Enter,
 * after checking it is the one named.
 */
export async function pickIconBySearch(
	picker: ChainablePromiseElement,
	query: string,
	name: string
) {
	await iconSearch(picker).setValue(query)
	await expect(iconName(picker)).toHaveText(name)
	await browser.keys('Enter')
}
