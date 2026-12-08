import assert from 'node:assert'
import { browser, expect } from '@wdio/globals'
import { obsidianPage } from 'wdio-obsidian-service'
import { dayNote } from './support/days'
import { clickNoticeButton, noticeWith } from './support/notices'
import { resetVault } from './support/vault'

/**
 * A time goal warning before its limit: the default warning, 5 minutes
 * before, given at once for a clock started inside it, and its Stop clock
 * button.
 */

const today = dayNote(0)

async function waitForChange(before: string): Promise<string> {
	await browser.waitUntil(
		async () => (await obsidianPage.read(today.path)) !== before,
		{ timeoutMsg: `${today.path} was not rewritten` }
	)
	return obsidianPage.read(today.path)
}

function clockLines(content: string): string[] {
	return content.split('\n').filter((line) => line.includes('[clock::'))
}

function noticeTexts(): Promise<string[]> {
	return browser.execute(() =>
		Array.from(
			document.querySelectorAll('.notice'),
			(notice) => notice.textContent ?? ''
		)
	)
}

describe('goal warnings', function () {
	beforeEach(async function () {
		await resetVault()
	})

	it('warns before a limit when a clock starts inside it, and stops the clock', async function () {
		let content = '- [ ] Social media\n'
		content += '      [goal::<30m]\n'
		content += `      [clock::${today.date}T07:00:00--${today.date}T07:27:00]\n`
		await obsidianPage.write(today.path, content)
		await obsidianPage.openFile(today.path)

		await browser.executeObsidianCommand(
			'obsidian-task-time-tracker:toggle-task'
		)
		const picker = browser.$('.prompt')
		await expect(picker).toBeDisplayed()
		await browser.keys([...'Social media'])
		await expect(
			picker.$('.suggestion-item:nth-child(1 of .suggestion-item)')
		).toHaveText(expect.stringContaining('Social media'))
		await browser.keys('Enter')
		content = await waitForChange(content)
		assert.match(
			clockLines(content)[1] ?? '',
			new RegExp(`^ {6}\\[clock::${today.date}T\\d\\d:\\d\\d:\\d\\d\\]$`)
		)

		// 27 of the 30 minutes used: inside the default warning, 5m before.
		const warning = noticeWith('3m left:')
		await expect(warning).toBeDisplayed()
		await expect(warning).toHaveText(
			expect.stringContaining('27m of at most 30m.')
		)

		await clickNoticeButton(warning, 'Stop clock')
		content = await waitForChange(content)
		const time = `${today.date}T\\d\\d:\\d\\d:\\d\\d`
		assert.deepStrictEqual(clockLines(content).length, 2)
		assert.strictEqual(
			clockLines(content)[0],
			`      [clock::${today.date}T07:00:00--${today.date}T07:27:00]`
		)
		assert.match(
			clockLines(content)[1] ?? '',
			new RegExp(`^ {6}\\[clock::${time}--${time}\\]$`)
		)
		await expect(noticeWith('Stopped')).toBeDisplayed()
		const texts = await noticeTexts()
		assert.deepStrictEqual(
			texts.filter((text) => text.includes('left:')),
			[]
		)
	})
})
