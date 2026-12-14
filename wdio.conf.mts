import * as path from 'path'
import { resetPluginSettings } from './test/specs/support/settings'
import { prepareWindow } from './test/specs/support/window'

/**
 * WebDriver hit-tests a click at the element's centre, then dispatches it
 * there a moment later. Anything sliding at that moment takes the click
 * meant for its neighbour: tracker rows flying between lists (rowMotion.ts)
 * sent "Switch to Email" to another row's button on CI (tracker.e2e.ts,
 * 2026-12-01), and notices slide in from the right. Infinite animations
 * (spinners, the cursor blink) never end, so they are not waited for.
 */
async function waitForStillPage() {
	await browser.execute(
		() =>
			new Promise<void>((resolve) => {
				const deadline = performance.now() + 3000
				const check = () => {
					const moving = document
						.getAnimations()
						.some(
							(a) =>
								a.playState === 'running' &&
								a.effect?.getComputedTiming().endTime !== Infinity
						)
					if (!moving || performance.now() > deadline) resolve()
					else setTimeout(check, 20)
				}
				check()
			})
	)
}

/**
 * WebDriver scrolls a click target only to the window's bottom edge, under
 * Obsidian's status bar, which then takes the click. A target the status
 * bar covers, or outside the window, is scrolled to the middle first; one
 * in plain view is left where it is, so tests aiming at pixels keep their
 * layout. Goal cards first hit it when Add tag goal joined Add goal in the
 * top row and pushed them down (goals, period goals, all goals reached,
 * 2026-12-14).
 */
async function bringIntoView(elementId: string) {
	const target = await browser
		.$({ 'element-6066-11e4-a52f-4f735466cecf': elementId })
		.getElement()
	await browser.execute((el) => {
		const rect = el.getBoundingClientRect()
		const bottom =
			document.querySelector('.status-bar')?.getBoundingClientRect().top ??
			window.innerHeight
		if (rect.top < 0 || rect.bottom > bottom) {
			el.scrollIntoView({ block: 'center' })
		}
	}, target)
}

export const config: WebdriverIO.Config = {
	runner: 'local',
	framework: 'mocha',
	specs: ['./test/specs/**/*.e2e.ts'],
	// CI runners have fewer cores; the workflow lowers this via the env var.
	maxInstances: Number(process.env.WDIO_MAX_INSTANCES ?? 4),

	capabilities: [
		{
			browserName: 'obsidian',
			browserVersion: 'latest',
			'wdio:obsidianOptions': {
				installerVersion: 'latest',
				plugins: ['.'],
				vault: 'test/vaults/daily',
			},
		},
	],

	// A `before` hook is too early: the service's commands are not there yet.
	beforeSuite: resetPluginSettings,

	before: prepareWindow,

	beforeCommand: async (commandName: string, args: unknown[]) => {
		if (commandName !== 'elementClick') return
		const [elementId] = args
		if (typeof elementId === 'string') await bringIntoView(elementId)
		await waitForStillPage()
	},

	services: ['obsidian'],
	reporters: ['obsidian'],

	// Downloaded Obsidian versions land here (gitignored).
	cacheDir: path.resolve('.obsidian-cache'),
	mochaOpts: {
		ui: 'bdd',
		timeout: 60000,
	},
	logLevel: 'warn',
}
