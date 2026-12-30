import { browser } from '@wdio/globals'

/**
 * Make Obsidian's window read `time` (`HH:MM`) of today as now, the clock
 * going on from there, for tests about what is before and after now.
 * From the full minute: the views' clock ticks once a minute, so when a
 * minute turned between opening the Plan tab and setting its end 4 hours
 * from now, it told "4h 01m left" (failed on CI, 2026-12-30).
 */
export async function setTimeOfDay(time: string) {
	await restoreTimeOfDay()
	await browser.execute((time) => {
		const RealDate = Date
		const [hours, minutes] = time.split(':').map(Number)
		const offset =
			new RealDate().setHours(hours!, minutes, 0, 0) - RealDate.now()
		const now = () => RealDate.now() + offset
		const shifted = new Proxy(RealDate, {
			construct: (target, args, newTarget) =>
				Reflect.construct(
					target,
					args.length > 0 ? args : [now()],
					newTarget
				) as Date,
			get: (target, key, receiver) =>
				key === 'now' ? now : (Reflect.get(target, key, receiver) as unknown),
		})
		Object.assign(window, { Date: shifted, realDate: RealDate })
	}, time)
}

export async function restoreTimeOfDay() {
	await browser.execute(() => {
		const real: unknown = Reflect.get(window, 'realDate')
		if (real) Object.assign(window, { Date: real, realDate: undefined })
	})
}
