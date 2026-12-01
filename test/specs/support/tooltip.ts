import { browser } from '@wdio/globals'
import type { ChainablePromiseElement } from 'webdriverio'

const LOG = 'taskTimeTrackerHoverLog'

/**
 * Hovers `target` and waits for a tooltip to open. On CI the tooltip of a
 * tracker button sometimes never opened; when that happens again the error
 * says what the page saw meanwhile: the pointer events on the button, the
 * tooltips opened and closed, whether the button was replaced, and what is
 * under its centre.
 */
export async function hoverForTooltip(target: ChainablePromiseElement) {
	const element = await target.getElement()
	await browser.execute(
		(el, key) => {
			const started = performance.now()
			const log: string[] = []
			Reflect.set(window, key, log)
			const note = (what: string) =>
				log.push(`${Math.round(performance.now() - started)}ms ${what}`)
			for (const type of ['pointerover', 'pointerleave', 'pointerdown']) {
				el.addEventListener(type, () => note(type))
			}
			new MutationObserver((records) => {
				for (const record of records) {
					for (const node of Array.from(record.addedNodes)) {
						if (node instanceof Element && node.matches('.tooltip')) {
							note(`tooltip opened "${node.textContent ?? ''}"`)
						}
					}
					for (const node of Array.from(record.removedNodes)) {
						if (node instanceof Element && node.matches('.tooltip')) {
							note('tooltip closed')
						}
					}
				}
			}).observe(document.body, { childList: true })
		},
		element,
		LOG
	)
	await target.moveTo()
	try {
		await browser.waitUntil(() => browser.$('.tooltip').isExisting(), {
			timeout: 3000,
			interval: 100,
		})
	} catch {
		const seen = await browser.execute(
			(el, key) => {
				const log: unknown = Reflect.get(window, key)
				const box = el.getBoundingClientRect()
				const hit = document.elementFromPoint(
					box.left + box.width / 2,
					box.top + box.height / 2
				)
				const under = hit
					? `${hit.tagName.toLowerCase()}[aria-label="${hit.closest('[aria-label]')?.getAttribute('aria-label') ?? ''}"]`
					: 'nothing'
				return [
					`events: ${Array.isArray(log) && log.length > 0 ? log.join(', ') : 'none'}`,
					el.isConnected ? 'button still in the page' : 'button replaced',
					`under its centre: ${hit === el || el.contains(hit) ? 'the button' : under}`,
					`focus ${document.hasFocus()}`,
				].join('; ')
			},
			element,
			LOG
		)
		throw new Error(
			`no tooltip opened on ${await target.getAttribute('aria-label')}: ${seen}`
		)
	}
}
