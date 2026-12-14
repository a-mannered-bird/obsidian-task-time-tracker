import type TaskTimeTracker from '../../src/main'

declare module 'wdio-obsidian-service' {
	interface InstalledPlugins {
		obsidianTaskTimeTracker: TaskTimeTracker
		/** Templater 2.27.0, as far as the specs reach into it (it has no public API). */
		templaterObsidian: {
			templater: {
				parse_template(config: object, text: string): Promise<string>
			}
		}
	}
}
