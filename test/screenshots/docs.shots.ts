import { browser, expect } from '@wdio/globals'
import { execFileSync } from 'child_process'
import * as path from 'path'
import { obsidianPage } from 'wdio-obsidian-service'
import type { ChainablePromiseElement } from 'webdriverio'
import { TEST_IDS } from '../../src/app/kit/testIds'
import { openDailyView, selectDailyViewTab } from '../specs/support/dailyView'
import {
	REVIEW_NOTE,
	demoPlannedNote,
	demoTodayNote,
	demoTomorrowNote,
} from './demoVault'

/**
 * Takes the screenshots of the README and the user guide, in the demo vault
 * (`demoVault.ts`). Run with `npm run docs:screenshots`; the images land in
 * `docs/assets/`. Frames are picked with Obsidian's own layout classes
 * (sidebar, modal, code block): they are what a reader sees, not elements
 * of the plugin to assert on.
 */
const ASSETS = path.resolve('docs/assets')
const shot = (name: string) => path.join(ASSETS, `${name}.png`)

const RIGHT_SIDEBAR = '.workspace-split.mod-right-split'
const STATS_BLOCK = '.block-language-task-stats'
const SIDEBAR_WIDTH = 400
/** A slimmer hourglass, with room for how far a task is over its estimate. */
const PLAN_SIDEBAR_WIDTH = 320

async function clearNotices() {
	await browser.execute(() => {
		document.querySelectorAll('.notice').forEach((notice) => notice.remove())
	})
}

/**
 * Lets transitions that end (rings filling, the sidebar sliding) finish.
 * Endless ones, such as the running clock's pulse, are left running.
 */
async function settle() {
	await browser.execute(
		() =>
			new Promise<void>((resolve) => {
				const ending = document
					.getAnimations()
					.filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
				setTimeout(resolve, 3000)
				void Promise.all(ending.map((a) => a.finished.catch(() => null))).then(
					() => resolve()
				)
			})
	)
	await clearNotices()
}

/**
 * The sand never stops falling: held at one moment, the picture only changes
 * when the hourglass does.
 */
async function holdFallingSand() {
	await browser.execute(() => {
		for (const animation of document.getAnimations()) {
			const { effect } = animation
			if (
				!(effect instanceof KeyframeEffect) ||
				!effect.target?.closest('.hourglass')
			)
				continue
			animation.pause()
			animation.currentTime = 900
		}
	})
}

async function tap(target: ChainablePromiseElement) {
	await browser.execute(
		(el) =>
			el.dispatchEvent(
				new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch' })
			),
		await target.getElement()
	)
}

async function setStatusBarShown(shown: boolean) {
	await browser.execute((shown) => {
		document.querySelector<HTMLElement>('.status-bar')?.toggle(shown)
	}, shown)
}

async function setZoom(factor: number) {
	await browser.execute((zoom) => {
		const electron = (
			window as unknown as {
				require(id: 'electron'): {
					webFrame: { setZoomFactor(factor: number): void }
				}
			}
		).require('electron')
		electron.webFrame.setZoomFactor(zoom)
	}, factor)
}

async function setSidebarWidth(width: number) {
	// The sidebar's width has no public API: `setSize` is Obsidian's own.
	await browser.executeObsidian(({ app }, width) => {
		const resizable = (
			split: object
		): split is { setSize(width: number): void } =>
			'setSize' in split && typeof split.setSize === 'function'
		const split = app.workspace.rightSplit
		if (!resizable(split)) {
			throw new Error('The right sidebar has no setSize any more')
		}
		split.setSize(width)
	}, width)
}

describe('Documentation screenshots', () => {
	before(async () => {
		await browser.executeObsidian(async ({ app, plugins }) => {
			const plugin = plugins.obsidianTaskTimeTracker
			Object.assign(plugin.settings, {
				noteLocation: 'daily',
				playSounds: false,
				systemNotifications: false,
				celebrateAllGoals: true,
				goalGrouping: { desktop: 'period', mobile: 'period' },
				seenTips: [],
				tagMappings: [
					{
						tag: '#work',
						icon: 'lucide-briefcase',
						color: 'var(--color-blue)',
					},
					{
						tag: '#sport',
						icon: 'lucide-footprints',
						color: 'var(--color-green)',
					},
					{
						tag: '#leisure',
						icon: 'lucide-book-open',
						color: 'var(--color-purple)',
					},
					{
						tag: '#learning',
						icon: 'lucide-brain',
						color: 'var(--color-orange)',
					},
					{ tag: '#home', icon: 'lucide-house', color: 'var(--color-yellow)' },
					{ tag: '#admin', icon: 'lucide-mail' },
				],
				taskColors: {
					'Team meeting': 'var(--color-cyan)',
					Email: 'var(--color-red)',
				},
				metricSettings: {
					distance: { icon: 'lucide-footprints', color: 'var(--color-green)' },
					pages: { icon: 'lucide-book-open', color: 'var(--color-purple)' },
					words: {
						icon: 'lucide-message-circle',
						color: 'var(--color-orange)',
					},
					stretching: {
						icon: 'lucide-person-standing',
						color: 'var(--color-green)',
					},
					takeaway: { icon: 'lucide-utensils', color: 'var(--color-yellow)' },
					time: { icon: 'lucide-timer', color: 'var(--color-blue)' },
				},
			})
			await plugin.saveSettings()
			await plugin.refreshViews()
			app.workspace.leftSplit.collapse()
		})
		await obsidianPage.openFile(demoTodayNote())
		await openDailyView('Tracker')
		await setSidebarWidth(SIDEBAR_WIDTH)
		// The demo's "Emial": its dot and warning come once the notes settled.
		await expect(
			browser.$('[aria-label="Settings and managers"]')
		).toHaveAttribute('aria-describedby')
	})

	it('shows a day of tracking next to its note', async () => {
		await settle()
		await browser.saveScreenshot(shot('hero'))
	})

	it('shows the tracker tab', async () => {
		await settle()
		await browser.$(RIGHT_SIDEBAR).saveScreenshot(shot('tracker-tab'))
	})

	it('shows the goals tab', async () => {
		await selectDailyViewTab('Goals')
		await settle()
		await browser.$(RIGHT_SIDEBAR).saveScreenshot(shot('goals-tab'))
	})

	it('shows a weekly goal card', async () => {
		const card = browser.$(
			'[role="listitem"][aria-label="Run · distance (this week)"]'
		)
		// The status bar floats over the sidebar's bottom, where the card's
		// second line sits.
		await setStatusBarShown(false)
		await card.scrollIntoView({ block: 'center' })
		// Tapped, the row shows its speed and controls, as under the mouse. Not
		// hovered: the real pointer, resting over the window, took the hover back
		// before the picture (2026-12-27).
		await tap(card)
		await settle()
		await expect(card.$('.speed')).toBeDisplayed()
		await card.saveScreenshot(shot('period-goal'))
		// A tap outside the row closes it, for the next pictures.
		await tap(card.parentElement())
		await setStatusBarShown(true)
	})

	it('shows the goals tab once all goals are reached', async () => {
		const path = demoTodayNote()
		const note = await obsidianPage.read(path)
		// Three past days with their goals reached, for a streak to show.
		const past = new Map<string, string>()
		for (const back of [1, 2, 3]) {
			const date = new Date()
			date.setDate(date.getDate() - back)
			const file = demoTodayNote(date)
			const content = await obsidianPage.read(file)
			past.set(file, content)
			await obsidianPage.write(
				file,
				content
					.replace(/(goal: [a-z]+ )\d+\/(\d+)/g, '$1$2/$2')
					.replace('goal: <30m', 'goal: <45m')
			)
		}
		await obsidianPage.write(
			path,
			note
				.replace('#work 6h', '#work 3h')
				.replace('words 12/20', 'words 20/20')
				.replace('pages 18/30', 'pages 30/30')
		)
		const banner = browser.$('[role="tabpanel"] [role="status"]')
		await expect(banner).toHaveText(/goals reached[^]*perfect days in a row/)
		// Drawn frame by frame, unseen by settle().
		await browser
			.$(`[data-testid="${TEST_IDS.confetti}"]`)
			.waitForExist({ reverse: true })
		await settle()
		// The weekly goal card shot left the panel scrolled down, past the banner
		// (2026-12-16).
		await browser.execute(() => {
			document.querySelector('[role="tabpanel"]')?.scrollTo({ top: 0 })
		})
		await expect(banner).toBeDisplayedInViewport()
		// The pointer left on the status bar by the shot before shows its tooltip.
		await browser.action('pointer').move({ x: 5, y: 5 }).perform()
		await browser.$('.tooltip').waitForExist({ reverse: true })
		// The rays and the shine never end: held at one moment, mid-sweep, the
		// picture only changes when the banner does.
		await browser.execute(() => {
			for (const animation of document.getAnimations()) {
				const { effect } = animation
				if (
					!(effect instanceof KeyframeEffect) ||
					!effect.target?.closest('[role="tabpanel"] [role="status"]')
				)
					continue
				animation.pause()
				animation.currentTime = 1750
			}
		})
		await browser.$(RIGHT_SIDEBAR).saveScreenshot(shot('all-goals-reached'))
		await obsidianPage.write(path, note)
		for (const [file, content] of past) await obsidianPage.write(file, content)
	})

	it('shows the plan tab', async () => {
		const path = demoTodayNote()
		const note = await obsidianPage.read(path)
		await obsidianPage.write(path, demoPlannedNote(note))
		await selectDailyViewTab('Plan')
		await setSidebarWidth(PLAN_SIDEBAR_WIDTH)
		await expect(
			browser.$('.hourglass [aria-label="Estimate of Deep work"]')
		).toHaveValue('4h30m')
		await browser.action('pointer').move({ x: 5, y: 5 }).perform()
		await browser.$('.tooltip').waitForExist({ reverse: true })
		await settle()
		await holdFallingSand()
		await setStatusBarShown(false)
		await browser.$(RIGHT_SIDEBAR).saveScreenshot(shot('plan-tab'))
		await browser.$('button[aria-label="Compress empty space"]').click()
		const toScale = browser.$('button[aria-label="Show empty space to scale"]')
		await expect(toScale).toBeDisplayed()
		await browser.action('pointer').move({ x: 5, y: 5 }).perform()
		await browser.$('.tooltip').waitForExist({ reverse: true })
		await settle()
		await holdFallingSand()
		await browser.$(RIGHT_SIDEBAR).saveScreenshot(shot('plan-tab-compressed'))
		await toScale.click()
		await setStatusBarShown(true)
		await setSidebarWidth(SIDEBAR_WIDTH)
		await obsidianPage.write(path, note)
	})

	it("shows tomorrow's plan", async () => {
		const path = demoTodayNote()
		const note = await obsidianPage.read(path)
		await obsidianPage.write(path, demoPlannedNote(note))
		const tomorrow = demoTomorrowNote()
		await obsidianPage.write(tomorrow.path, tomorrow.content)
		await obsidianPage.openFile(tomorrow.path)
		await selectDailyViewTab('Plan')
		await setSidebarWidth(PLAN_SIDEBAR_WIDTH)
		await expect(
			browser.$('.hourglass [aria-label="Estimate of Deep work"]')
		).toHaveValue('3h')
		await browser.action('pointer').move({ x: 5, y: 5 }).perform()
		await browser.$('.tooltip').waitForExist({ reverse: true })
		await settle()
		await setStatusBarShown(false)
		await browser.$(RIGHT_SIDEBAR).saveScreenshot(shot('plan-tomorrow'))
		await setStatusBarShown(true)
		await setSidebarWidth(SIDEBAR_WIDTH)
		await obsidianPage.openFile(path)
		await browser.executeObsidian(async ({ app }, path) => {
			const file = app.vault.getFileByPath(path)
			if (file) await app.fileManager.trashFile(file)
		}, tomorrow.path)
		await obsidianPage.write(path, note)
	})

	it('shows the timeline tab', async () => {
		await selectDailyViewTab('Timeline')
		// An earlier shot can leave the pointer on a block here, whose tooltip
		// covers the timeline (2026-12-16).
		await browser.action('pointer').move({ x: 5, y: 5 }).perform()
		await browser.$('.tooltip').waitForExist({ reverse: true })
		await settle()
		await browser.$(RIGHT_SIDEBAR).saveScreenshot(shot('timeline-tab'))
		await selectDailyViewTab('Tracker')
	})

	it('shows the strip offering the template', async () => {
		const path = demoTodayNote()
		const note = await obsidianPage.read(path)
		await obsidianPage.write('Templates/Daily.md', '- [ ] Email #admin\n')
		const setTemplate = (template: string) =>
			// The core Daily notes plugin's options are private API.
			browser.executeObsidian(({ app }, template) => {
				const plugins = Reflect.get(app, 'internalPlugins') as {
					getPluginById(id: string): { instance: { options: object } }
				}
				Reflect.set(
					plugins.getPluginById('daily-notes').instance.options,
					'template',
					template
				)
			}, template)
		await setTemplate('Templates/Daily')
		await obsidianPage.write(path, '')
		const strip = browser.$('[role="status"]*=Today\'s note is empty')
		await expect(strip.$('button=Apply template')).toBeDisplayed()
		await settle()
		await strip.saveScreenshot(shot('template-strip'))
		await setTemplate('')
		await obsidianPage.write(path, note)
		await obsidianPage.delete('Templates/Daily.md')
	})

	it('shows a task-stats block', async () => {
		await obsidianPage.openFile(REVIEW_NOTE)
		// Read in the page rather than through a WebDriver handle: Live Preview
		// renders the block anew as the comparison loads and on zoom, leaving
		// handles stale.
		await browser.waitUntil(() =>
			browser.execute((selector) => {
				const text = document.querySelector(selector)?.textContent ?? ''
				return text.includes('Covered') && !text.includes('Comparing…')
			}, STATS_BLOCK)
		)
		// The block is taller than the window and an element screenshot only
		// sees the window, so the page is zoomed out. WebDriver frames
		// elements wrongly once zoomed: the window is captured and cropped.
		await setZoom(0.7)
		await browser.execute((selector) => {
			document.querySelector(selector)?.scrollIntoView()
		}, STATS_BLOCK)
		// Pointed at, Live Preview outlines the block and shows its edit button;
		// the pointer may be the real one, the window being in front.
		await browser.execute(() => {
			const sheet = new CSSStyleSheet()
			sheet.replaceSync(`
				.cm-embed-block:hover { box-shadow: none !important; outline: none !important; }
				.cm-embed-block .edit-block-button { display: none !important; }`)
			document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
		})
		await settle()
		// The block with a margin of the page around it, kept within the window;
		// a thin one on top, where the note's heading is close.
		const box = await browser.execute(
			(selector, { above, side }) => {
				const el = document.querySelector(selector)
				if (!el) throw new Error(`No ${selector} to frame`)
				const r = el.getBoundingClientRect()
				const left = Math.max(0, r.left - side)
				const top = Math.max(0, r.top - above)
				const right = Math.min(window.innerWidth, r.right + side)
				const bottom = Math.min(window.innerHeight, r.bottom + side)
				const scale = window.devicePixelRatio
				return [left, top, right - left, bottom - top].map((n) =>
					Math.round(n * scale)
				)
			},
			STATS_BLOCK,
			{ above: 10, side: 24 }
		)
		await browser.saveScreenshot(shot('stats-block'))
		await setZoom(1)
		await browser.execute(() => {
			document.adoptedStyleSheets = document.adoptedStyleSheets.slice(0, -1)
		})
		const [x, y, width, height] = box
		execFileSync('sips', [
			'--cropOffset',
			String(y),
			String(x),
			'-c',
			String(height),
			String(width),
			shot('stats-block'),
		])
	})

	it('shows the task manager', async () => {
		await browser.executeObsidianCommand(
			'obsidian-task-time-tracker:manage-tasks'
		)
		const modal = browser.$('.modal')
		await expect(modal).toHaveText(/Emial/)
		// The modal focuses its first tab, whose focus ring is not part of the
		// picture.
		await browser.execute(() => {
			const focused = document.activeElement
			if (focused instanceof HTMLElement) focused.blur()
		})
		await settle()
		await modal.saveScreenshot(shot('task-manager'))
		await browser.keys('Escape')
	})

	it('shows a vault-wide run under way', async () => {
		// Held two thirds through: the demo's notes are rewritten in no time.
		await browser.executeObsidian(({ app }) => {
			const { vault } = app
			const write = vault.process.bind(vault)
			let left = 5
			vault.process = (...args) =>
				left-- > 0 ? write(...args) : new Promise<string>(() => undefined)
		})
		await browser.executeObsidianCommand(
			'obsidian-task-time-tracker:manage-tasks'
		)
		await browser.$('button[aria-label="Rename Email"]').click()
		const input = browser.$('.task-time-tracker-text-prompt input[type="text"]')
		await input.setValue('Inbox')
		await browser.keys('Enter')
		const confirm = browser.$('.modal*=across')
		await confirm.$('button=Rename').click()
		const screen = browser.$('.task-time-tracker-vault-run')
		await expect(screen.$('[role="progressbar"]')).toHaveText(/^5 of /)
		// The facets are drawn frame by frame, unseen by settle().
		await browser.pause(800)
		await settle()
		await screen.$('.modal').saveScreenshot(shot('vault-run'))
	})
})
