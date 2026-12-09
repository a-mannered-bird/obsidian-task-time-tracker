import assert from 'node:assert'
import process from 'node:process'
import { browser, expect } from '@wdio/globals'
import { obsidianPage } from 'wdio-obsidian-service'
import { TIPS, tipText } from '../../src/core/manage/tips'
import { FINISHED } from '../../src/core/manage/vaultRun'
import { noticeWith } from './support/notices'
import { resetVault } from './support/vault'

/**
 * The screen of a vault-wide run, on a rename held note by note: the fixture
 * is rewritten too fast for the screen to show otherwise.
 */

const SCREEN = '.task-time-tracker-vault-run'

type HeldVault = {
	/** Lets one more note be written; each waits for its turn. */
	release(): void
	restore(): void
}
type HeldWindow = Window & { heldVault?: HeldVault }

async function holdWrites() {
	await browser.executeObsidian(({ app }) => {
		const { vault } = app
		const write = vault.process.bind(vault)
		let allowed = 0
		let open = false
		const waiting: (() => void)[] = []
		vault.process = async (...args) => {
			if (allowed > 0) allowed--
			else if (!open) await new Promise<void>((next) => waiting.push(next))
			return write(...args)
		}
		const held: HeldVault = {
			release() {
				const next = waiting.shift()
				if (next) next()
				else allowed++
			},
			restore() {
				open = true
				vault.process = write
				for (const next of waiting) next()
			},
		}
		Object.assign(window, { heldVault: held })
	})
}

async function releaseNote() {
	await browser.execute(() => (window as HeldWindow).heldVault?.release())
}

async function failWritesOf(path: string) {
	await browser.executeObsidian(({ app }, path) => {
		const { vault } = app
		const write = vault.process.bind(vault)
		vault.process = (file, ...args) =>
			file.path === path
				? Promise.reject(new Error('Disk is full'))
				: write(file, ...args)
		const held: HeldVault = {
			release() {},
			restore() {
				vault.process = write
			},
		}
		Object.assign(window, { heldVault: held })
	}, path)
}

async function modalCount(): Promise<number> {
	return (await browser.$$('.modal-container').getElements()).length
}

/** The run is over, and the screen waits for the user to close it. */
async function closeFinished() {
	const screen = browser.$(SCREEN)
	await expect(screen).toHaveText(expect.stringContaining(FINISHED))
	const close = screen.$('button=Close')
	await expect(close).toBeFocused()
	await close.click()
}

async function expectScreenGone() {
	await browser.$(SCREEN).waitForExist({ reverse: true })
	// The manager is still there underneath.
	assert.strictEqual(await modalCount(), 1)
}

/** "Deep wok" into "Deep work", which two notes hold. */
async function startRename() {
	await browser.executeObsidianCommand(
		'obsidian-task-time-tracker:manage-tasks'
	)
	await browser.$('button[aria-label="Rename Deep wok"]').click()
	const input = browser.$('.task-time-tracker-text-prompt input[type="text"]')
	await input.setValue('Deep work')
	await expect(input).toHaveValue('Deep work')
	await browser.keys('Enter')
	const confirm = browser.$('.modal*=across 2 notes')
	await expect(confirm).toBeDisplayed()
	await confirm.$('button=Rename').click()
}

describe('vault-wide run', function () {
	beforeEach(async function () {
		await resetVault()
	})

	afterEach(async function () {
		await browser.execute(() => (window as HeldWindow).heldVault?.restore())
		const close = browser.$(`${SCREEN} .modal-button-container button`)
		if (await close.isExisting()) await close.click()
		await browser.$(SCREEN).waitForExist({ reverse: true })
		await browser.keys('Escape')
		await browser.waitUntil(async () => (await modalCount()) === 0)
	})

	it('blocks the window and follows the notes until the last one', async function () {
		await holdWrites()
		await startRename()

		const screen = browser.$(SCREEN)
		const progress = screen.$('[role="progressbar"]')
		await expect(progress).toHaveText('Starting…')
		await expect(screen.$('.modal-title')).toHaveText(
			'Renaming "Deep wok" to "Deep work"'
		)
		await expect(screen).toHaveText(
			expect.stringContaining('Keep Obsidian open until this finishes.')
		)
		await expect(screen.$('[aria-label="Tip"]')).toHaveText(
			expect.stringContaining(TIPS[0]!.text)
		)

		// Neither Escape, nor a click outside, nor a hotkey gets past it: the
		// manager and the screen stay the only modals.
		await browser.keys('Escape')
		await browser.execute((selector) => {
			document
				.querySelector<HTMLElement>(`${selector} .modal-bg`)
				?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
		}, SCREEN)
		const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
		await browser.keys([mod, 'p'])
		await browser.keys('Tab')
		await expect(progress).toBeDisplayed()
		assert.strictEqual(await modalCount(), 2)
		const keepsFocus = await browser.execute(
			(selector) =>
				document.querySelector(selector)?.contains(document.activeElement),
			SCREEN
		)
		assert.strictEqual(keepsFocus, true)

		await releaseNote()
		await expect(progress).toHaveText('1 of 2 notes')
		await releaseNote()
		await expect(progress).toHaveText('2 of 2 notes')
		// Still there with its tips, until the user is done reading.
		await expect(screen.$('[aria-label="Tip"]')).toBeDisplayed()
		await closeFinished()
		await expect(noticeWith('1 note updated.')).toBeDisplayed()
		await expectScreenGone()
		// The other note only held the new name: checked, not rewritten.
		const note = await obsidianPage.read('2026-08-02.md')
		assert.strictEqual(note.includes('Deep wok'), false)
	})

	it('browses the tips with the arrow buttons and keys', async function () {
		await browser.executeObsidian(({ plugins }) => {
			plugins.obsidianTaskTimeTracker.settings.seenTips = []
		})
		await holdWrites()
		await startRename()

		const tips = browser.$(SCREEN).$('[aria-label="Tip"]')
		const device = { isMobile: false, isMacOS: process.platform === 'darwin' }
		const shown = (index: number) => `Tip\n${tipText(TIPS.at(index)!, device)}`
		await expect(tips).toHaveText(shown(0))
		await tips.$('button[aria-label="Next tip"]').click()
		await expect(tips).toHaveText(shown(1))
		await browser.keys('ArrowRight')
		await expect(tips).toHaveText(shown(2))
		await browser.keys('ArrowLeft')
		await expect(tips).toHaveText(shown(1))
		await tips.$('button[aria-label="Previous tip"]').click()
		await expect(tips).toHaveText(shown(0))
		// Around to the last one.
		await browser.keys('ArrowLeft')
		await expect(tips).toHaveText(shown(-1))

		await releaseNote()
		await releaseNote()
		await closeFinished()
		await expectScreenGone()
		// The next run starts with the first tip never shown.
		const seen = await browser.executeObsidian(
			({ plugins }) => plugins.obsidianTaskTimeTracker.settings.seenTips
		)
		assert.deepStrictEqual(
			seen,
			[2, 1, 0].map((index) => TIPS[index]!.id)
		)
	})

	it('asks Obsidian to wait for the notes and the settings when quitting', async function () {
		await browser.executeObsidian(async ({ plugins }) => {
			const plugin = plugins.obsidianTaskTimeTracker
			plugin.settings.taskColors = { 'Deep wok': 'var(--color-red)' }
			await plugin.saveSettings()
		})
		await holdWrites()
		await startRename()
		await expect(browser.$(SCREEN).$('[role="progressbar"]')).toBeDisplayed()

		const colors = await browser.executeObsidian(async ({ app, plugins }) => {
			const promises: Promise<unknown>[] = []
			app.workspace.trigger('quit', {
				add: (callback: () => Promise<unknown>) => promises.push(callback()),
				addPromise: (promise: Promise<unknown>) => promises.push(promise),
			})
			;(window as HeldWindow).heldVault?.restore()
			await Promise.all(promises)
			const saved = (await plugins.obsidianTaskTimeTracker.loadData()) as {
				taskColors: Record<string, string>
			}
			return saved.taskColors
		})
		assert.deepStrictEqual(colors, { 'Deep work': 'var(--color-red)' })

		await closeFinished()
		await expectScreenGone()
		await browser.executeObsidian(async ({ plugins }) => {
			const plugin = plugins.obsidianTaskTimeTracker
			plugin.settings.taskColors = {}
			await plugin.saveSettings()
		})
	})

	it('stays open on the notes that failed, until closed', async function () {
		await failWritesOf('2026-08-02.md')
		await startRename()

		const alert = browser.$(SCREEN).$('[role="alert"]')
		await expect(alert).toHaveText(
			expect.stringContaining(
				'1 note could not be updated. Run the operation again to finish it.'
			)
		)
		await expect(alert.$('li')).toHaveText('2026-08-02.md Disk is full')
		await browser.$(SCREEN).$('button=Close').click()
		await expectScreenGone()
	})

	it('lets go and gives the reason when the run crashes', async function () {
		await browser.executeObsidian(({ plugins }) => {
			const plugin = plugins.obsidianTaskTimeTracker
			const save = plugin.saveSettings.bind(plugin)
			plugin.saveSettings = () => {
				plugin.saveSettings = save
				return Promise.reject(new Error('Settings are locked'))
			}
		})
		await startRename()

		await expect(browser.$(SCREEN).$('[role="alert"]')).toHaveText(
			expect.stringContaining(
				'The operation stopped before the end: Settings are locked'
			)
		)
		await browser.keys('Escape')
		await expectScreenGone()
	})
})
