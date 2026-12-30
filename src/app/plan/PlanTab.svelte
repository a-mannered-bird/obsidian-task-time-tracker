<script lang="ts">
	import { Menu, Platform, moment } from 'obsidian'
	import { onMount, tick, untrack } from 'svelte'
	import { LANDING_MS } from 'core/manage/vaultRun'
	import { seriesColor, taskColor } from 'core/model/chartColors'
	import { tagIcon } from 'core/model/icons'
	import {
		formatClockMinutes,
		formatHoursMinutes,
		getMinutesBetween,
	} from 'core/model/time'
	import type { DailyLog } from 'core/notes/dailyLogs'
	import {
		MIN_ZOOM,
		ZOOM_STEP,
		bulbHeight,
		clampZoom,
		glassShape,
		maxZoom,
		resizedOffset,
		restoredOffset,
		savedOffset,
		type GlassAmounts,
		type GlassShape,
	} from 'core/plan/glassShape'
	import {
		estimateForRemaining,
		hourglassLayout,
		snapEstimate,
		withEstimate,
	} from 'core/plan/hourglass'
	import {
		describeNoSuggestions,
		describeNoWarnings,
		describeUsualTime,
		moveToDayLabel,
		planDayLabel,
	} from 'core/plan/planText'
	import { typedEndOfDay, weekdayHistory } from 'core/plan/capacity'
	import type { DayFix } from 'core/plan/dayFixes'
	import { typedEstimate } from 'core/plan/estimateField'
	import { usualTime } from 'core/plan/usual'
	import { NOTICE_ICON } from 'core/model/noticeText'
	import { addDays, isDayAhead, startOfDay } from 'core/notes/dailyNotes'
	import { rememberView } from 'core/notes/noteViews'
	import { noteDayHeading } from 'core/notes/dayNames'
	import { revealStretch, stretchOf } from 'core/plan/reveal'
	import type { TaskChoice } from 'core/tracking/toggle'
	import type { Suggestion } from 'core/plan/suggestions'
	import type { PlanWarning } from 'core/plan/warnings'
	import { icon, iconAvailable } from 'app/kit/icon'
	import { showNotice } from 'app/kit/notice'
	import { controlHint } from 'app/kit/shortcuts'
	import { instantTooltip } from 'app/kit/tooltip'
	import { listenToPinch } from 'app/kit/pinch'
	import NotesLoading from 'app/kit/NotesLoading.svelte'
	import { viewSaver } from 'app/kit/viewSaver'
	import ZoomButtons from 'app/kit/ZoomButtons.svelte'
	import { openNoteAtLine } from 'app/notes/noteNavigation'
	import TaskBar from 'app/tracking/TaskBar.svelte'
	import { completeTask } from 'app/tracking/trackerActions'
	import type TaskTimeTracker from 'main'
	import Hourglass from './Hourglass.svelte'
	import PlanSuggestions from './PlanSuggestions.svelte'
	import PlanWarnings from './PlanWarnings.svelte'
	import {
		addSuggestions,
		chooseEstimateWarnings,
		fixDay,
		ignoreSuggestionOn,
		ignoreWarningOn,
		migrateEstimate,
		pickEstimateTarget,
		planPickedTask,
		resetIgnoredOn,
		resetIgnoredWarningsOn,
		restoreSuggestionOn,
		restoreWarningOn,
		setEstimate,
		setPlannedEnd,
	} from './planActions'
	import { moveToDay } from './planAhead'
	import { dayPlanOf } from './planData'

	type Props = {
		plugin: TaskTimeTracker
		log: DailyLog | null
		loading: boolean
		now: Date
		/** The note is of an earlier day: the tab reviews it. */
		past: boolean
		/** The day going on, whichever note is shown: what "tomorrow" is after. */
		currentDay: Date
		/** Open the note of a day to plan, created if need be. */
		onplanday: (date: Date) => void
		/** The vault index this tab waited for is built. */
		onready: () => void
		/** Show a task's row in the Tracker tab. */
		onshowtask: (name: string) => void
	}

	const {
		plugin,
		log,
		loading,
		now,
		past,
		currentDay,
		onplanday,
		onready,
		onshowtask,
	}: Props = $props()

	// svelte-ignore state_referenced_locally -- the plugin never changes
	let indexReady = $state(plugin.vaultTasks.isReady)
	let scanned = $state({ done: 0, total: 0 })
	let loaderShown = $state(false)
	/** Bumped when any note changes: the plan reads the other notes. */
	let notesVersion = $state(0)
	/** Set for each note as it opens: its own saved zoom, else the whole day. */
	let zoom = $state(1)
	let sheet = $state<'warnings' | 'suggestions' | null>(null)
	let bar = $state<HTMLElement | null>(null)
	let search = $state<ReturnType<typeof TaskBar> | null>(null)
	/** How many times each task's layer was told to pulse, by bulb. */
	let pulses = $state<Record<'top' | 'bottom', Record<string, number>>>({
		top: {},
		bottom: {},
	})
	/** The tasks added since the sheet opened. */
	let added: string[] = []
	/** The open sheet, and how much of the hourglass's foot it was found to cover. */
	let sheetElement = $state<HTMLElement | null>(null)
	let covered = $state(0)
	/**
	 * Tasks whose layers to bring in sight, with the estimates they had: their
	 * layers change only once the note is read again.
	 */
	let toReveal = $state.raw<{
		before: Map<string, number | null>
		/** Just planned: their layers also pulse. */
		planned: boolean
	} | null>(null)
	let room = $state(0)
	let width = $state(0)
	let scroller = $state<HTMLElement | null>(null)
	/** A zoom or scroll of a note, saved once it settles. */
	const views = viewSaver((path, view) => {
		plugin.settings.planViews = rememberView(
			plugin.settings.planViews,
			path,
			view
		)
		void plugin.saveSettings()
	})
	/** The note given its zoom and scroll, until the hourglass goes away. */
	let placedFor: string | null = null
	/** It is being given them: scroll events are not the user's. */
	let placing = true
	/**
	 * Where that left the scroll, until the user moves the view; its scroll
	 * event is not the user's either.
	 */
	let placedAt: number | null = null
	/** The scroll the note was given, as saved. */
	let savedTop = 0
	let hourglass = $state<ReturnType<typeof Hourglass> | null>(null)
	/** An estimate being dragged, shown before it is written. */
	let preview = $state<{ name: string; estimate: number } | null>(null)
	let dragging = false
	// Kept from the end of the drag until the note is read again, or the
	// slice would jump back to its old size in between. Not cleared during a
	// drag, when a sync or a minute's tick can bring the note again.
	$effect(() => {
		void log
		if (!dragging) untrack(() => (preview = null))
	})

	const taskColors = $derived(plugin.liveSettings.current.taskColors)
	const tagMappings = $derived(plugin.liveSettings.current.tagMappings)
	const ignored = $derived(plugin.liveSettings.current.ignoredPlanSuggestions)
	const ignoredWarnings = $derived(
		plugin.liveSettings.current.ignoredPlanWarnings
	)
	const missUnit = $derived(plugin.liveSettings.current.planMissUnit)
	const compressed = $derived(plugin.liveSettings.current.planCompressed)
	const plannedEnds = $derived(plugin.liveSettings.current.plannedDayEnds)

	const plan = $derived.by(() => {
		void notesVersion
		void ignored
		void ignoredWarnings
		void plannedEnds
		if (!log || !indexReady) return null
		return dayPlanOf(plugin, log, now, past)
	})

	/** The day is over, today's included once the end in its note has come. */
	const ended = $derived(plan?.ended ?? past)

	/** The day is still to come: its note is there to be planned. */
	const ahead = $derived(log !== null && isDayAhead(log.date, now))

	const planned = $derived(plan && hourglassLayout(plan))
	const layout = $derived(
		planned && preview
			? withEstimate(planned, preview.name, preview.estimate)
			: planned
	)

	/**
	 * Without the estimate being dragged: the glass would change its scale
	 * under the pointer.
	 */
	const amounts = $derived<GlassAmounts>({
		gone: plan?.capacity.gone ?? 0,
		left: plan?.capacity.left ?? 0,
		need: planned?.top.reduce((sum, slice) => sum + slice.minutes, 0) ?? 0,
		ended,
		ahead,
	})
	const bulb = $derived(bulbHeight(room))
	const zoomLimit = $derived(maxZoom(amounts, bulb, compressed))
	/** Within the limit, which a shorter day or a taller view lowers. */
	const shownZoom = $derived(clampZoom(zoom, zoomLimit))
	const shape = $derived(glassShape(amounts, bulb * shownZoom, compressed))

	const fit = $derived.by(() => {
		if (!plan || !layout) return null
		const need = layout.top.reduce((sum, slice) => sum + slice.minutes, 0)
		return { need, over: need - plan.capacity.left }
	})

	const shownSuggestions = $derived(
		plan?.suggestions.filter((suggestion) => !suggestion.ignored) ?? []
	)
	const alwaysIgnored = $derived(
		ignored.filter(({ day }) => day === null).map(({ name }) => name)
	)
	const alwaysIgnoredWarnings = $derived(
		ignoredWarnings.filter(({ day }) => day === null)
	)

	function tagsOf(name: string): string[] {
		return log?.tasks.find((task) => task.name === name)?.tags ?? []
	}

	function colorOf(name: string): string {
		const index = log?.tasks.findIndex((task) => task.name === name) ?? -1
		return (
			taskColor(name, tagsOf(name), taskColors, tagMappings) ??
			seriesColor(Math.max(0, index))
		)
	}

	function iconOf(name: string, tags = tagsOf(name)): string | null {
		return tagIcon(tags, tagMappings, iconAvailable)?.id ?? null
	}

	/** A suggested task's icon and color, as the Tracker's: none by default. */
	function lookOf(name: string, suggested: string[]) {
		const tags = [...tagsOf(name), ...suggested]
		return {
			icon: iconOf(name, tags),
			color: taskColor(name, tags, taskColors, tagMappings),
		}
	}

	function taskOf(name: string) {
		return plan?.tasks.find((task) => task.name === name) ?? null
	}

	function write(name: string, minutes: number | null) {
		if (log?.file) void setEstimate(plugin, log.file, name, minutes)
	}

	function step(name: string, minutes: number) {
		const task = taskOf(name)
		if (!task || task.estimate === null) return
		write(name, snapEstimate(task.estimate + minutes))
	}

	function drag(name: string, minutes: number) {
		const task = taskOf(name)
		if (!task) return
		dragging = true
		preview = { name, estimate: estimateForRemaining(task, minutes) }
	}

	function cancelDrag() {
		dragging = false
		preview = null
	}

	async function commit(name: string, minutes: number) {
		drag(name, minutes)
		dragging = false
		const written =
			log && preview
				? await setEstimate(plugin, log.file, name, preview.estimate)
				: false
		if (!written) preview = null
	}

	function type(name: string, text: string): boolean {
		const estimate = taskOf(name)?.estimate ?? null
		if (estimate === null) return false
		const typed = typedEstimate(text, estimate)
		if ('error' in typed) {
			showNotice(`${NOTICE_ICON.warning} ${typed.error}.`)
			return false
		}
		write(name, typed.minutes)
		return true
	}

	/** The day planned: the note's, or today while it has none. */
	const day = $derived(log?.date ?? startOfDay(now))
	const nextDay = $derived(addDays(day, 1))
	/** None from a day under review, which is followed by one gone by. */
	const planNext = $derived(
		past || nextDay < startOfDay(now) ? null : planDayLabel(nextDay, currentDay)
	)
	/** The earlier notes of the weekday, for the tasks' usual times. */
	const history = $derived.by(() => {
		void notesVersion
		return indexReady ? weekdayHistory(plugin.vaultTasks.notes(), day, now) : []
	})
	const usualOf = (name: string) => usualTime(history, name, now)

	/** The note's tasks the search offers: once each, those left to do. */
	const plannable = $derived.by(() => {
		const open = (log?.tasks ?? []).filter((task) => !task.ticked)
		return open.filter(
			(task, index) =>
				open.findIndex((other) => other.name === task.name) === index
		)
	})

	function pick(choice: TaskChoice) {
		void planPickedTask(plugin, choice, {
			estimate: taskOf(choice.name)?.estimate ?? null,
			usual: usualOf(choice.name),
		})
	}

	const SEARCH = 'Plan a task…'
	const searchPlaceholders = {
		start: SEARCH,
		switch: SEARCH,
		alongside: SEARCH,
		fromLastEnd: SEARCH,
		plan: SEARCH,
	}

	async function migrate(name: string) {
		if (!log) return
		const { file } = log
		const target = await pickEstimateTarget(plugin, file, name)
		if (!target) return
		const before = estimatesOf([target.name])
		if (await migrateEstimate(plugin, file, name, target))
			toReveal = { before, planned: true }
	}

	function showEstimateLine(name: string) {
		if (!log) return
		// A name may head several lines, the estimate under any of them.
		const line = log.tasks
			.filter((task) => task.name === name)
			.flatMap((task) => task.estimates)
			.find(({ minutes }) => minutes !== null)
		if (line) void openNoteAtLine(plugin, log.file.path, line.lineIndex)
	}

	function openMenu(name: string, event: MouseEvent) {
		const task = taskOf(name)
		if (!task || task.estimate === null || ended) return
		event.preventDefault()
		const menu = new Menu()
		menu.addItem((item) =>
			item
				.setTitle('Complete task')
				.setIcon('check')
				.onClick(() => log && void completeTask(plugin, log, name, past))
		)
		menu.addItem((item) =>
			item
				.setTitle('Show task tracker')
				.setIcon('timer')
				.onClick(() => onshowtask(name))
		)
		menu.addSeparator()
		menu.addItem((item) =>
			item
				.setTitle('Migrate estimate…')
				.setIcon('move')
				.onClick(() => void migrate(name))
		)
		if (task.remaining > 0)
			menu.addItem((item) =>
				item
					.setTitle(moveToDayLabel(nextDay, currentDay))
					.setIcon('calendar-plus')
					.onClick(() => log && void moveToDay(plugin, log, name, nextDay))
			)
		menu.addItem((item) =>
			item
				.setTitle('Estimate warnings…')
				.setIcon('bell')
				.onClick(() => void chooseEstimateWarnings(plugin, name))
		)
		menu.addItem((item) =>
			item
				.setTitle('Show estimate line')
				.setIcon('file-text')
				.onClick(() => showEstimateLine(name))
		)
		menu.addItem((item) =>
			item
				.setTitle('Delete estimate')
				.setIcon('trash-2')
				.setWarning(true)
				.onClick(() => write(name, null))
		)
		menu.showAtMouseEvent(event)
	}

	type EndFieldEvent<E> = E & { currentTarget: HTMLInputElement }

	function setEnd(field: HTMLInputElement) {
		if (!log || !plan) return
		const { start, end } = plan.capacity
		// Left as it was: an end before the start (a start of day moved since)
		// would be read again as the next day's.
		if (field.value === formatClockMinutes(end.minutes)) return
		const typed = typedEndOfDay(field.value, start.minutes)
		if (typed === null) field.value = formatClockMinutes(end.minutes)
		else void setPlannedEnd(plugin, log, typed)
	}

	/**
	 * A phone's picker gives whole times, and may leave the field focused.
	 * Typed on a keyboard, a time changes with every digit: it counts once
	 * the field is left, or on Enter.
	 */
	function onEndChange(event: EndFieldEvent<Event>) {
		if (Platform.isMobile && event.currentTarget.value)
			setEnd(event.currentTarget)
	}

	function onEndKey(event: EndFieldEvent<KeyboardEvent>) {
		const field = event.currentTarget
		if (event.key === 'Escape' && plan)
			field.value = formatClockMinutes(plan.capacity.end.minutes)
		if (event.key === 'Enter' || event.key === 'Escape') field.blur()
	}

	function resetEnd() {
		if (log) void setPlannedEnd(plugin, log, null)
	}

	const estimatesOf = (names: readonly string[]) =>
		new Map(names.map((name) => [name, taskOf(name)?.estimate ?? null]))

	async function act(warning: PlanWarning) {
		if (!log?.file) return
		if (warning.kind === 'no-estimate') {
			const suggestion = plan?.suggestions.find((s) => s.name === warning.name)
			if (suggestion) {
				void add([suggestion], () => warning.fix)
			}
		} else if ('fix' in warning) {
			const { name, fix } = warning
			const before = estimatesOf([name])
			if (await setEstimate(plugin, log.file, name, fix))
				toReveal = { before, planned: false }
		}
	}

	async function actOnDay(fix: DayFix) {
		if (!log?.file) return
		const names =
			fix.kind === 'shorten' ? fix.estimates.map(({ name }) => name) : []
		const before = estimatesOf(names)
		if ((await fixDay(plugin, log, fix)) && names.length > 0)
			toReveal = { before, planned: false }
	}

	/** Pulse the layers the tasks are revealed by, in either bulb. */
	function pulse(names: readonly string[]) {
		if (!layout) return
		for (const name of names) {
			const stretch = stretchOf(layout, [name])
			if (!stretch) continue
			const counts = pulses[stretch.bulb]
			counts[name] = (counts[name] ?? 0) + 1
		}
	}

	async function add(
		suggestions: Suggestion[],
		minutesOf: (suggestion: Suggestion) => number
	) {
		if (!log?.file) return
		const names = suggestions.map(({ name }) => name)
		const last = shownSuggestions.every(({ name }) => names.includes(name))
		const before = estimatesOf(names)
		if (!(await addSuggestions(plugin, log.file, suggestions, minutesOf)))
			return
		if (sheet === 'suggestions' && last) closeSheet()
		toReveal = { before, planned: true }
	}

	/** What was added pulses again: the sheet covered most of the hourglass. */
	function closeSheet() {
		sheet = null
		covered = 0
		pulse(added)
		added = []
	}

	function toggleSheet(kind: 'warnings' | 'suggestions') {
		if (sheet === kind) closeSheet()
		else sheet = kind
	}

	/** The space lets a name typed next narrow the tag's tasks. */
	function searchTag(tag: string) {
		closeSheet()
		search?.searchFor(`${tag} `)
	}

	/** A point of the hourglass, in pixels from its top in a glass so shaped. */
	type GlassPoint = { offset: number; shape: GlassShape }

	/** The point shown `at` pixels under the top of the view. */
	function pointAt(at: number): GlassPoint {
		return { offset: (scroller?.scrollTop ?? 0) + at, shape }
	}

	/** Zoom to `next`, showing the point `at` pixels under the view's top. */
	async function zoomKeeping(next: number, point: GlassPoint, at: number) {
		zoom = clampZoom(next, zoomLimit)
		const target = resizedOffset(point.offset, point.shape, shape)
		await tick()
		if (scroller) scroller.scrollTop = target - at
		saveViewSoon()
	}

	/** Remember the view, for the note to open as it was left. */
	function saveViewSoon() {
		if (!log || !scroller || room === 0) return
		placedAt = null
		const top = savedOffset(scroller.scrollTop, amounts, shape)
		views.soon(log.file.path, { zoom, top })
	}

	function onScroll() {
		if (placing || scroller?.scrollTop === placedAt) return
		saveViewSoon()
	}

	/** Open the note as it was last left, else on its whole day. */
	async function placeAsLeft(path: string) {
		placedFor = path
		placing = true
		views.flush()
		const saved = plugin.settings.planViews[path]
		zoom = saved?.zoom ?? 1
		savedTop = saved?.top ?? 0
		await tick()
		if (placedFor !== path) return
		restoreScroll()
		placing = false
	}

	function restoreScroll() {
		if (!scroller) return
		scroller.scrollTop = restoredOffset(savedTop, amounts, shape)
		placedAt = scroller.scrollTop
	}

	// The room is measured a frame after the note changed, and differs between
	// a day over, without the search and the bottom bar, and another one.
	$effect(() => {
		void bulb
		untrack(() => {
			if (!placing && placedAt !== null) void tick().then(restoreScroll)
		})
	})

	$effect(() => {
		const path = log?.file.path
		// A hidden view has no room: its hourglass goes, and its scroll with it.
		if (!path || !scroller || room === 0) {
			placedFor = null
			placing = true
		} else if (placedFor !== path) untrack(() => void placeAsLeft(path))
	})

	$effect(() => {
		if (!toReveal || !plan) return
		const { before, planned } = toReveal
		const changed = [...before].every(
			([name, estimate]) => (taskOf(name)?.estimate ?? null) !== estimate
		)
		if (!changed) return
		untrack(() => {
			toReveal = null
			const names = [...before.keys()]
			void reveal(names)
			if (!planned) return
			pulse(names)
			if (sheet) added.push(...names)
		})
	})

	/** Scroll and zoom to the tasks' layers, clear of the open sheet. */
	async function reveal(names: readonly string[]) {
		const stretch = layout && stretchOf(layout, names)
		if (!stretch || !plan || !scroller) return
		covered = sheet ? (sheetElement?.offsetHeight ?? 0) : 0
		const next = revealStretch(
			stretch,
			{ zoom: shownZoom, scrollTop: scroller.scrollTop },
			{
				bulb,
				amounts,
				compressed,
				maxZoom: zoomLimit,
				visible: room - covered,
			}
		)
		zoom = next.zoom
		await tick()
		if (scroller) scroller.scrollTop = next.scrollTop
		saveViewSoon()
	}

	function toggleMissUnit() {
		plugin.settings.planMissUnit =
			missUnit === 'percent' ? 'minutes' : 'percent'
		void plugin.saveSettings()
	}

	/** Keeps what is in the middle of the view there. */
	async function toggleCompressed() {
		const at = (scroller?.clientHeight ?? 0) / 2
		const point = pointAt(at)
		plugin.settings.planCompressed = !compressed
		void plugin.saveSettings()
		await tick()
		if (!scroller) return
		scroller.scrollTop = resizedOffset(point.offset, point.shape, shape) - at
		if (placedAt !== null) placedAt = scroller.scrollTop
	}

	function setZoom(next: number, at = (scroller?.clientHeight ?? 0) / 2) {
		void zoomKeeping(next, pointAt(at), at)
	}

	function onWheel(event: WheelEvent) {
		// Trackpad pinches arrive as wheel events with ctrlKey set.
		if (!event.ctrlKey && !event.metaKey) return
		event.preventDefault()
		const rect = scroller?.getBoundingClientRect()
		setZoom(
			shownZoom * Math.exp(-event.deltaY * 0.01),
			event.clientY - (rect?.top ?? 0)
		)
	}

	$effect(() => {
		const element = scroller
		if (!element) return
		// Not through a Svelte attribute, which would make it passive.
		element.addEventListener('wheel', onWheel, { passive: false })
		const inView = (clientY: number) =>
			clientY - element.getBoundingClientRect().top
		let landing: { zoom: number; point: GlassPoint } | null = null
		const stopPinch = listenToPinch(element, {
			onstart: (middle) => {
				// The first finger may have landed on the edge of a slice.
				hourglass?.cancelDrag()
				landing = { zoom: shownZoom, point: pointAt(inView(middle)) }
			},
			onpinch: (ratio, middle) => {
				if (!landing) return
				const { zoom, point } = landing
				void zoomKeeping(zoom * ratio, point, inView(middle))
			},
		})
		return () => {
			element.removeEventListener('wheel', onWheel)
			stopPinch()
		}
	})

	async function readNotes() {
		indexReady = false
		// Again when the index was emptied while the last facets landed.
		while (!plugin.vaultTasks.isReady) {
			await plugin.vaultTasks.ensureBuilt((done, total) => {
				scanned = { done, total }
			})
			if (loaderShown)
				await new Promise((resolve) => window.setTimeout(resolve, LANDING_MS))
		}
		indexReady = true
		onready()
	}

	onMount(() => {
		const stopNotes = plugin.dailyLogs.viewUpdates.onChange(() => {
			notesVersion++
			// A change of the notes' folder or format empties the index.
			if (indexReady && !plugin.vaultTasks.isReady) void readNotes()
		})
		if (!indexReady) void readNotes()
		return () => {
			views.flush()
			stopNotes()
		}
	})

	const weekday = $derived(log ? moment(log.date).format('dddd') : '')
</script>

<div class="plan-tab" aria-busy={loading || !plan}>
	{#if !ended}
		<div class="plan-search">
			<TaskBar
				bind:this={search}
				{plugin}
				tasks={log?.tasks ?? []}
				{plannable}
				placeholders={searchPlaceholders}
				noteHeading={noteDayHeading(day, now)}
				planOnly
				onplan={pick}
				metaOf={(name) => describeUsualTime(usualOf(name))}
			/>
		</div>
	{/if}
	{#if !log && !loading}
		<p class="plan-empty">No note for this day.</p>
	{:else if !log || !plan || !layout || !fit}
		<NotesLoading
			{plugin}
			progress={indexReady ? null : scanned}
			bind:shown={loaderShown}
		/>
	{:else}
		<header class="plan-header">
			<div class="plan-bounds">
				<span class="plan-range"
					>{formatClockMinutes(plan.capacity.start.minutes)} –
					{#if ended}
						<strong>{formatClockMinutes(plan.capacity.end.minutes)}</strong>
					{:else}
						<input
							class="plan-end"
							type="time"
							aria-label="End of day"
							value={formatClockMinutes(plan.capacity.end.minutes)}
							onblur={(event) => setEnd(event.currentTarget)}
							onchange={onEndChange}
							onkeydown={onEndKey}
						/>
					{/if}</span
				>
				{#if plan.capacity.end.source === 'override'}
					<button
						class="clickable-icon plan-reset"
						aria-label="Reset the end of day"
						use:icon={'rotate-ccw'}
						onclick={resetEnd}
					></button>
				{/if}
			</div>
			{#if ended}
				<span class="plan-separator" aria-hidden="true">·</span>
				<div class="plan-tracked">
					<strong>{formatHoursMinutes(plan.spent.covered)}</strong>
					<span>tracked</span>
				</div>
			{/if}
			<div class="plan-tools">
				<button
					class="clickable-icon"
					aria-label={missUnit === 'percent'
						? 'Show accuracy in minutes'
						: 'Show accuracy in percent'}
					use:icon={missUnit === 'percent' ? 'clock' : 'percent'}
					onclick={toggleMissUnit}
				></button>
				<button
					class="clickable-icon"
					aria-label={compressed
						? 'Show empty space to scale'
						: 'Compress empty space'}
					use:icon={compressed ? 'ruler' : 'chevrons-down-up'}
					onclick={() => void toggleCompressed()}
				></button>
				<ZoomButtons
					canZoomOut={shownZoom > MIN_ZOOM}
					canZoomIn={shownZoom < zoomLimit}
					onzoomout={() => setZoom(shownZoom / ZOOM_STEP)}
					onzoomin={() => setZoom(shownZoom * ZOOM_STEP)}
					onfit={() => setZoom(1)}
				/>
			</div>
		</header>

		<div class="plan-room" bind:clientHeight={room} bind:clientWidth={width}>
			<!-- The padding lets the hourglass's foot scroll clear of the sheet. -->
			<div
				class="plan-scroller"
				bind:this={scroller}
				onscroll={onScroll}
				style:padding-bottom="{covered}px"
			>
				{#if room > 0}
					<Hourglass
						bind:this={hourglass}
						{layout}
						capacity={plan.capacity}
						{fit}
						{shape}
						{width}
						{colorOf}
						{iconOf}
						{ended}
						{past}
						{ahead}
						{missUnit}
						{pulses}
						onpreview={drag}
						oncancel={cancelDrag}
						oncommit={(name, minutes) => void commit(name, minutes)}
						onstep={step}
						ontype={type}
						onmenu={openMenu}
						nowMinutes={getMinutesBetween(log.date, now)}
					/>
				{/if}
			</div>

			{#if sheet && !ended}
				{#if sheet === 'warnings'}
					<PlanWarnings
						found={plan.foundWarnings}
						emptyText={describeNoWarnings({
							anyIgnored: plan.foundWarnings.length > 0,
							tasks: plan.tasks,
							suggestions: plan.suggestions,
							hasGoals:
								log.tagGoals.length > 0 ||
								log.tasks.some(({ goals }) => goals.length > 0),
						})}
						always={alwaysIgnoredWarnings}
						date={log.date}
						toggles={bar}
						onfix={(warning) => void act(warning)}
						onfixday={(fix) => void actOnDay(fix)}
						onsearch={searchTag}
						onignore={(key, until) =>
							log && void ignoreWarningOn(plugin, log.date, key, until)}
						onrestore={(key) =>
							log && void restoreWarningOn(plugin, log.date, key)}
						onreset={() => log && void resetIgnoredWarningsOn(plugin, log.date)}
						onclose={closeSheet}
						bind:element={sheetElement}
					/>
				{:else}
					{#key day.valueOf()}
						<PlanSuggestions
							suggestions={plan.suggestions}
							emptyText={describeNoSuggestions(plan.suggestions, plan.tasks)}
							always={alwaysIgnored}
							{weekday}
							{currentDay}
							toggles={bar}
							{lookOf}
							onadd={(suggestions, minutesOf) =>
								void add(suggestions, minutesOf)}
							onignore={(name, until) =>
								log && void ignoreSuggestionOn(plugin, log.date, name, until)}
							onrestore={(name) =>
								log && void restoreSuggestionOn(plugin, log.date, name)}
							onreset={() => log && void resetIgnoredOn(plugin, log.date)}
							onclose={closeSheet}
							bind:element={sheetElement}
						/>
					{/key}
				{/if}
			{/if}
		</div>

		{#if !ended}
			<div class="plan-bar" bind:this={bar}>
				<button
					type="button"
					class:has-warnings={plan.warnings.length > 0}
					aria-pressed={sheet === 'warnings'}
					onclick={() => toggleSheet('warnings')}
				>
					<span use:icon={'alert-triangle'}></span>
					{plan.warnings.length === 0
						? 'No warnings'
						: `${plan.warnings.length} warning${plan.warnings.length > 1 ? 's' : ''}`}
				</button>
				<button
					type="button"
					aria-pressed={sheet === 'suggestions'}
					onclick={() => toggleSheet('suggestions')}
				>
					<span use:icon={'lightbulb'}></span>
					{shownSuggestions.length === 0
						? 'No suggestions'
						: `${shownSuggestions.length} suggestion${shownSuggestions.length > 1 ? 's' : ''}`}
				</button>
				{#if planNext}
					<button
						type="button"
						class="plan-next"
						aria-label={planNext}
						use:instantTooltip={() => [controlHint(plugin, 'planNextDay')]}
						use:icon={'calendar-plus'}
						onclick={() => onplanday(nextDay)}
					></button>
				{/if}
			</div>
		{:else if planNext}
			<div class="plan-bar">
				<button type="button" onclick={() => onplanday(nextDay)}>
					<span use:icon={'calendar-plus'}></span>
					{planNext}
				</button>
			</div>
		{/if}
	{/if}
</div>

<style>
	.plan-tab {
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 360px;
	}

	.plan-search {
		margin-bottom: var(--size-4-2);
	}

	.plan-empty {
		color: var(--text-muted);
	}

	.plan-header {
		display: flex;
		align-items: center;
		gap: var(--size-4-1);
		padding-bottom: var(--size-4-2);
		/* Small enough for one row in a sidebar of the default width. */
		font-size: var(--font-ui-smaller);
		white-space: nowrap;
		color: var(--text-muted);
	}

	.plan-tools {
		display: flex;
		flex: none;
		align-items: center;
		margin-left: auto;
	}

	.plan-tools > .clickable-icon {
		padding: var(--size-2-2);
	}

	.plan-bounds {
		display: flex;
		flex: none;
		align-items: center;
		gap: 2px;
	}

	.plan-header strong {
		color: var(--text-normal);
		font-weight: var(--font-semibold);
		font-variant-numeric: tabular-nums;
	}

	.plan-range {
		display: flex;
		align-items: center;
		gap: 0.4em;
		font-variant-numeric: tabular-nums;
	}

	.plan-end {
		width: auto;
		height: 22px;
		min-height: 0;
		padding: 0 var(--size-2-2);
		border: var(--input-border-width) solid var(--background-modifier-border);
		border-radius: var(--radius-s);
		background: var(--background-modifier-form-field);
		color: var(--text-normal);
		font-family: inherit;
		font-size: inherit;
		font-weight: var(--font-semibold);
		font-variant-numeric: inherit;
	}

	/* The header has no room for it in a narrow sidebar; a phone opens its
	   picker from the field itself. */
	.plan-end::-webkit-calendar-picker-indicator {
		display: none;
	}

	.plan-room {
		position: relative;
		flex: 1;
		min-height: 0;
	}

	.plan-scroller {
		position: absolute;
		inset: 0;
		overflow-y: auto;
		overflow-x: hidden;
		/* Pinches reach the zoom instead of the browser's page zoom. */
		touch-action: pan-y;
	}

	.plan-header .plan-reset {
		padding: var(--size-2-1);
	}

	/* Without room for its word (a 12-hour end of day, a wide font), the
	   word wraps to a second line, cut off: the time stays, and the zoom buttons
	   keep to the row. */
	.plan-tracked {
		display: flex;
		flex-wrap: wrap;
		column-gap: 0.3em;
		min-width: min-content;
		height: 1lh;
		overflow: hidden;
	}

	.plan-bar {
		display: flex;
		gap: var(--size-4-1);
		padding-top: var(--size-4-2);
	}

	/* Slim enough for the three of them in a sidebar of the default width, in
	   wider fonts too: CI's cut the text by a pixel (2026-12-29). */
	.plan-bar button {
		flex: 1 1 auto;
		gap: var(--size-4-1);
		min-width: 0;
		padding-inline: var(--size-2-1);
		overflow: hidden;
	}

	.plan-bar button.plan-next {
		flex: none;
		width: 34px;
		padding: 0;
	}

	.plan-bar button.has-warnings {
		color: var(--text-error);
		border: 1px solid color-mix(in srgb, var(--text-error) 50%, transparent);
	}
</style>
