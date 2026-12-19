import { browser, expect } from '@wdio/globals'

type DailyViewTab = 'Tracker' | 'Goals' | 'Plan' | 'Timeline'

/**
 * Pressed through the DOM, not with a real click: on CI a late notice of the
 * previous test can cover the tab bar, or the tab can stay reported "not
 * interactable" past WebDriver's wait while the sidebar settles. Which tab
 * is shown is what the specs depend on, not how the tab was reached.
 * The tab is looked up inside the page at the moment of the click: the view
 * can still re-render its tab bar after opening, and a reference fetched a
 * moment earlier then goes stale (timeline.e2e.ts on CI, 2026-12-02).
 */
export async function selectDailyViewTab(name: DailyViewTab) {
	const tab = browser.$(`button[role="tab"]=${name}`)
	await browser.waitUntil(
		() =>
			browser.execute((name) => {
				const button = Array.from(
					document.querySelectorAll<HTMLElement>('button[role="tab"]')
				).find((b) => b.textContent?.trim() === name)
				button?.click()
				return button !== undefined
			}, name),
		{ timeoutMsg: `no daily view tab "${name}"` }
	)
	await expect(tab).toHaveAttribute('aria-selected', 'true')
	await waitForViewToSettle()
}

type Box = { name: string; rect: string }

/** What the view looked like at one poll, and the page around it. */
type Sample = { page: string; clock: number | null } & (
	| { kind: 'missing' }
	| { kind: 'busy' }
	| { kind: 'covered'; by: string }
	| { kind: 'shown'; boxes: Box[] }
)

/**
 * The sidebar slides open with the view, and the note loads after it: rows
 * can still come in or shift once the panel itself stands still. Pointing
 * at a button before then lands on whatever moved under the pointer, which
 * swallows the click, or closes its tooltip as the pointer leaves the
 * button (seen on CI only).
 */
async function waitForViewToSettle() {
	const seen: { previous: Sample | null; last: Sample | null } = {
		previous: null,
		last: null,
	}
	try {
		await browser.waitUntil(
			async () => {
				const previous = seen.last
				const last = await sampleView()
				Object.assign(seen, { previous, last })
				return (
					previous?.kind === 'shown' &&
					last.kind === 'shown' &&
					JSON.stringify(previous.boxes) === JSON.stringify(last.boxes)
				)
			},
			{ interval: 100 }
		)
	} catch (error) {
		if (!seen.last) throw error
		const reason = error instanceof Error ? error.message : String(error)
		throw new Error(
			`the daily view did not settle (${reason}): ${explain(seen.previous, seen.last)}`
		)
	}
}

function sampleView(): Promise<Sample> {
	return browser.execute((): Sample => {
		const describe = (el: Element | null): string => {
			if (!el) return 'nothing'
			const classes = Array.from(el.classList).join('.')
			const label = el.getAttribute('aria-label')
			const text = (el.textContent ?? '').trim().slice(0, 30)
			return [
				el.tagName.toLowerCase() + (classes ? `.${classes}` : ''),
				label ? `[aria-label="${label}"]` : '',
				text ? ` "${text}"` : '',
			].join('')
		}
		const rect = (el: Element) => {
			const r = el.getBoundingClientRect()
			return `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}×${Math.round(r.height)}`
		}

		const panel = document.querySelector('[role="tabpanel"]')
		const split = panel?.closest('.workspace-split')
		const animations = document
			.getAnimations()
			.filter((a) => a.playState === 'running')
			.map((a) => {
				const target =
					a.effect instanceof KeyframeEffect ? a.effect.target : null
				const name =
					a instanceof CSSTransition
						? a.transitionProperty
						: a instanceof CSSAnimation
							? a.animationName
							: 'animate()'
				return `${name} on ${describe(target)} at ${Math.round(Number(a.currentTime))}ms`
			})
		const page = [
			`visibility ${document.visibilityState}`,
			`focus ${document.hasFocus()}`,
			`window ${window.innerWidth}×${window.innerHeight}`,
			split
				? `sidebar ${describe(split).split(' ')[0]} at ${rect(split)}`
				: 'no sidebar',
			`running animations: ${animations.slice(0, 5).join('; ') || 'none'}`,
		].join(', ')
		const time = document.timeline.currentTime
		const clock = time === null ? null : Number(time)

		if (!panel) return { page, clock, kind: 'missing' }
		if (panel.getAttribute('aria-busy') !== 'false')
			return { page, clock, kind: 'busy' }
		// A sidebar stalled while sliding open keeps the view laid out
		// but clipped away, standing still: not a view to point at yet.
		const box = panel.getBoundingClientRect()
		const hit = document.elementFromPoint(
			box.left + box.width / 2,
			box.top + box.height / 2
		)
		if (!hit || !panel.contains(hit)) {
			return {
				page,
				clock,
				kind: 'covered',
				by: `${hit ? describe(hit) : 'nothing, off-screen'} at ${rect(panel)}`,
			}
		}
		const boxes = [panel, ...Array.from(panel.querySelectorAll('button'))].map(
			(el) => ({ name: describe(el), rect: rect(el) })
		)
		return { page, clock, kind: 'shown', boxes }
	})
}

function explain(previous: Sample | null, last: Sample): string {
	const why = (() => {
		switch (last.kind) {
			case 'missing':
				return 'no tab panel'
			case 'busy':
				return 'the tab panel stayed aria-busy'
			case 'covered':
				return `the centre of the tab panel was covered by ${last.by}`
			case 'shown': {
				if (previous?.kind !== 'shown') return 'it was only just shown'
				const before = new Map(previous.boxes.map((b) => [b.name, b.rect]))
				const moved = last.boxes
					.filter((b) => before.get(b.name) !== b.rect)
					.map((b) => `${b.name} ${before.get(b.name) ?? 'new'} → ${b.rect}`)
				const gone = previous.boxes.length - last.boxes.length
				return `still moving: ${moved.slice(0, 5).join('; ')}${gone > 0 ? `; ${gone} buttons gone` : ''}`
			}
		}
	})()
	const frozen =
		previous !== null && last.clock !== null && previous.clock === last.clock
			? `; the animation clock stood still at ${Math.round(last.clock)} ms`
			: ''
	return `${why}${frozen} (${last.page})`
}

export async function openDailyView(tab: DailyViewTab) {
	await browser.executeObsidianCommand(
		'obsidian-task-time-tracker:open-daily-view'
	)
	await selectDailyViewTab(tab)
}
