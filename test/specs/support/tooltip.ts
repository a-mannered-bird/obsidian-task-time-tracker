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
			const previous: unknown = Reflect.get(window, `${key}Stop`)
			if (previous instanceof AbortController) previous.abort()
			const started = performance.now()
			const log: string[] = []
			Reflect.set(window, key, log)
			const note = (what: string) =>
				log.push(`${Math.round(performance.now() - started)}ms ${what}`)
			const listening = new AbortController()
			const { signal } = listening
			for (const type of ['pointerover', 'pointerleave', 'pointerdown']) {
				el.addEventListener(
					type,
					(event) =>
						note(
							event instanceof PointerEvent
								? `${type} at ${event.clientX},${event.clientY}`
								: type
						),
					{ signal }
				)
			}
			// Where the pointer goes once it leaves the button.
			document.addEventListener(
				'pointerover',
				(event) => {
					if (event.target === el || !(event.target instanceof Element)) return
					const target = event.target
					const label = target
						.closest('[aria-label]')
						?.getAttribute('aria-label')
					note(
						`pointer over ${target.tagName.toLowerCase()}${label ? `[aria-label="${label}"]` : ''} at ${event.clientX},${event.clientY}`
					)
				},
				{ signal }
			)
			// Another Obsidian opening or closing on the same screen: the
			// window losing the focus, or the pointer, closes tooltips.
			window.addEventListener('blur', () => note('window blur'), { signal })
			window.addEventListener('focus', () => note('window focus'), { signal })
			document.addEventListener(
				'mouseout',
				(event) => {
					if (!event.relatedTarget) note('pointer left the window')
				},
				{ signal }
			)
			document.addEventListener(
				'visibilitychange',
				() => note(`visibility ${document.visibilityState}`),
				{ signal }
			)
			const observer = new MutationObserver((records) => {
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
			})
			observer.observe(document.body, { childList: true })
			signal.addEventListener('abort', () => observer.disconnect())
			Reflect.set(window, `${key}Stop`, listening)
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

/**
 * What the page saw since the last `hoverForTooltip`, for a test that
 * failed after its tooltip opened (it closed before the text was read).
 */
export async function lastHoverLog(): Promise<string> {
	return browser.execute((key) => {
		const log: unknown = Reflect.get(window, key)
		return Array.isArray(log) ? log.join(', ') : 'no hover'
	}, LOG)
}

/** Taps `target` with a finger. */
export async function tap(target: ChainablePromiseElement) {
	await browser
		.action('pointer', { parameters: { pointerType: 'touch' } })
		.move({ origin: await target.getElement() })
		.down()
		.pause(50)
		.up()
		.perform()
}

/** Waits until no tooltip is open. */
export async function waitForNoTooltip() {
	await browser.waitUntil(
		async () => !(await browser.$('.tooltip').isExisting()),
		{ timeoutMsg: 'the tooltip stayed open' }
	)
}
