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
 *
 * The reference goes to `execute` as is, which the driver turns into the
 * element. It needs the legacy `ELEMENT` key next to the W3C one: with the
 * W3C key alone the page got the plain object. `browser.$(reference)` is
 * no way round it: it builds an element without a selector, and
 * WebdriverIO then searched with selector "undefined" before every click,
 * failing the hook (CI, 2026-12-14).
 */
async function bringIntoView(elementId: string) {
	await browser.execute(
		(el: unknown) => {
			// Not `instanceof Element`: in the Settings window, nodes keep the
			// prototypes of the main window that built them.
			const isElement = (v: unknown): v is Element =>
				typeof v === 'object' &&
				v !== null &&
				Reflect.get(v, 'nodeType') === Node.ELEMENT_NODE
			if (!isElement(el)) {
				throw new Error('the click target reached the page as no element')
			}
			const rect = el.getBoundingClientRect()
			const bottom =
				document.querySelector('.status-bar')?.getBoundingClientRect().top ??
				window.innerHeight
			if (rect.top < 0 || rect.bottom > bottom) {
				el.scrollIntoView({ block: 'center' })
			}
		},
		{ 'element-6066-11e4-a52f-4f735466cecf': elementId, ELEMENT: elementId }
	)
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
				plugins: [
					'.',
					// Off for every spec but templater.e2e.ts, which turns it on.
					// Pinned: the plugin reaches into Templater's internals
					// (app/vault/templater.ts), checked against this version.
					{ id: 'templater-obsidian', version: '2.27.0', enabled: false },
				],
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
