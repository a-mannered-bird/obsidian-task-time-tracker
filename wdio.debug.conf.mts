import { config as base } from './wdio.conf.mts'
import { setWindowSize } from './test/specs/support/window'

// Watched live: no window is hidden, a relaunched one included (see
// `inBackground` in test/specs/support/window.ts).
process.env.E2E_FOREGROUND = '1'

/**
 * E2E run with the WebdriverIO DevTools attached: `live` opens the DevTools
 * dashboard while the run happens (commands, per-command screenshots, DOM);
 * `trace` writes `test-results/trace-<session>.zip` to replay step by step
 * with `npm run test:e2e:trace:open` (see `open-trace.mjs` for why not
 * `show-trace` directly). One Obsidian at a time keeps it readable.
 */
export const config: WebdriverIO.Config = {
	...base,
	maxInstances: 1,
	// The trace player rebuilds the DOM outside Electron, where Obsidian's
	// `app://` stylesheets cannot load; inlining them makes the replay styled.
	before: async () => {
		await setWindowSize()
		await inlineStylesheets()
	},
	// Watched live: keep Obsidian on screen after a reload too.
	afterCommand: async (command) => {
		if (command === 'reloadObsidian') await setWindowSize()
	},
	services: [
		...(base.services ?? []),
		[
			'devtools',
			{ mode: process.env.WDIO_DEVTOOLS_MODE === 'trace' ? 'trace' : 'live' },
		],
	],
}

async function inlineStylesheets() {
	await browser.execute(async () => {
		const links = document.querySelectorAll<HTMLLinkElement>(
			'link[rel="stylesheet"]'
		)
		for (const link of links) {
			try {
				const css = await (await fetch(link.href)).text()
				const style = document.createElement('style')
				style.textContent = css
				link.after(style)
			} catch {
				// A stylesheet that cannot be fetched stays a link.
			}
		}
	})
}
