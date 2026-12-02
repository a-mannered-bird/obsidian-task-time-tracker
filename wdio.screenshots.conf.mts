import { config as e2eConfig } from './wdio.conf.mts'
import { ignoreRealPointer, setWindowSize } from './test/specs/support/window'
import { DEMO_VAULT, writeDemoVault } from './test/screenshots/demoVault'

/**
 * The demo day ends now and starts about 6 hours earlier, which only looks
 * like a day in the afternoon: the run takes the time zone where it is
 * around 16:00 now. Set before anything reads the time; the Obsidian the
 * run launches inherits it. (`Etc/GMT-3` is UTC+3: the sign is inverted.)
 */
const offset = ((16 - new Date().getUTCHours() + 36) % 24) - 12
process.env.TZ = `Etc/GMT${offset >= 0 ? '-' : '+'}${Math.abs(offset)}`

/**
 * Takes the documentation screenshots (`npm run docs:screenshots`): the E2E
 * setup on the demo vault, one wider window, kept visible since a hidden
 * window may not paint.
 */
export const config: WebdriverIO.Config = {
	...e2eConfig,
	specs: ['./test/screenshots/**/*.shots.ts'],
	maxInstances: 1,
	capabilities: [
		{
			browserName: 'obsidian',
			browserVersion: 'latest',
			'wdio:obsidianOptions': {
				installerVersion: 'latest',
				plugins: ['.'],
				vault: DEMO_VAULT,
			},
		},
	],
	onPrepare: () => writeDemoVault(),
	// The screenshots set their own settings.
	beforeSuite: undefined,
	before: async () => {
		await setWindowSize({ width: 1280, height: 800 })
		await ignoreRealPointer()
	},
}
