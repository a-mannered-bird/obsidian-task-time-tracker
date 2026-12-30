import { browser } from '@wdio/globals'
import type { ChainablePromiseElement } from 'webdriverio'

/**
 * Types a time (`HH:mm`) in a time field and leaves it. Through the DOM: which
 * keys a time field takes depends on the machine's locale (12 or 24 hours).
 */
export async function setTimeField(
	field: ChainablePromiseElement,
	time: string
) {
	await browser.execute(
		(el, time) => {
			const input = el as unknown as HTMLInputElement
			input.focus()
			input.value = time
			input.blur()
			// A window without the focus sends no blur of its own.
			input.dispatchEvent(new FocusEvent('blur'))
		},
		await field.getElement(),
		time
	)
}
