import { browser, expect } from '@wdio/globals'
import type { ChainablePromiseElement } from 'webdriverio'

/**
 * Click a button of a notice. Obsidian slides a new notice in from the
 * right; the click waits for it to stand still like every click (see
 * `waitForStillPage` in wdio.conf.mts), or it lands beside the button, on
 * the notice itself, which only closes it.
 */
export async function clickNoticeButton(
	notice: ChainablePromiseElement,
	label: string
) {
	await expect(notice).toBeDisplayed()
	await notice.$(`button=${label}`).click()
}

/**
 * The notice holding `text`. Notices quote task names, and the `*=`
 * selector cannot take a double quote (WebdriverIO puts the text in a
 * double-quoted XPath string), so this one quotes with single quotes.
 */
export function noticeWith(text: string): ChainablePromiseElement {
	if (text.includes("'")) throw new Error(`Cannot look up ${text}`)
	return browser.$(
		`//*[contains(concat(" ", normalize-space(@class), " "), " notice ")][contains(., '${text}')]`
	)
}
