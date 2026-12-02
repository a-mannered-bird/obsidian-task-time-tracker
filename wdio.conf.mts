import * as path from 'path'
import { resetPluginSettings } from './test/specs/support/settings'

/**
 * On macOS every Obsidian the run starts takes the focus from the app you
 * are typing in. Hiding it right away hands the focus back; the tests drive
 * it through WebDriver, which needs no focus. `E2E_FOREGROUND=1` keeps the
 * windows visible, to watch a run.
 */
const inBackground =
	process.platform === 'darwin' && process.env.E2E_FOREGROUND !== '1'

type ElectronRemote = {
	app: { hide(): void }
	getCurrentWebContents(): { setBackgroundThrottling(allowed: boolean): void }
	getCurrentWindow(): { setSize(width: number, height: number): void }
}

/**
 * The timeline specs aim the pointer in pixels and zoom against the height
 * of the view, so every machine must give Obsidian the same window: the
 * default one is 1024×800 on macOS but fills the screen under CI's window
 * manager. (WebDriver's own window commands do not exist in Electron.)
 */
export const WINDOW_SIZE = { width: 1024, height: 800 }

export async function setWindowSize(size = WINDOW_SIZE) {
	await browser.execute(({ width, height }) => {
		const electron = (
			window as unknown as {
				require(id: 'electron'): { remote: ElectronRemote }
			}
		).require('electron')
		electron.remote.getCurrentWindow().setSize(width, height)
	}, size)
	await browser.waitUntil(() =>
		browser.execute(
			({ width, height }) =>
				window.outerWidth === width && window.outerHeight === height,
			size
		)
	)
}

/**
 * A window Chromium deems in the background pauses its timers, animation
 * frames and CSS transitions, which the views (and the tests waiting on
 * them) rely on. Hidden on macOS, or under the other instance's window on
 * CI, where two Obsidians share one screen. That alone did not stop the
 * stalls at startup on CI: see `waitForFrames`.
 */
async function prepareWindow() {
	await setWindowSize()
	await browser.execute((hide) => {
		const electron = (
			window as unknown as {
				require(id: 'electron'): { remote: ElectronRemote }
			}
		).require('electron')
		electron.remote.getCurrentWebContents().setBackgroundThrottling(false)
		if (hide) electron.remote.app.hide()
	}, inBackground)
	await waitForFrames()
}

/**
 * On CI the two Obsidians that start together can draw no frame for their
 * first ~15 s: every animation stands at 0 ms (the sidebar's slide, CSS
 * animations, CodeMirror's cursor blink), so the sidebar stays collapsed and
 * the daily view sits off-screen until the clock starts. Seen in the settle
 * diagnostics of `test/specs/support/dailyView.ts` (2026-12-01). The specs
 * start once animation frames come.
 */
async function waitForFrames() {
	const started = Date.now()
	await browser.waitUntil(
		() =>
			browser.execute(
				() =>
					new Promise<boolean>((resolve) => {
						const timer = setTimeout(() => resolve(false), 500)
						requestAnimationFrame(() =>
							requestAnimationFrame(() => {
								clearTimeout(timer)
								resolve(true)
							})
						)
					})
			),
		{
			timeout: 60000,
			interval: 100,
			timeoutMsg: 'Obsidian drew no frame for 60 s',
		}
	)
	const waited = Date.now() - started
	if (waited > 1000) {
		console.log(`Obsidian drew its first frames after ${waited} ms`)
	}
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
