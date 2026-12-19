<script lang="ts">
	import { periodRules } from 'app/kit/periodNotes'
	import { Menu, Platform, type TFile } from 'obsidian'
	import { onMount, tick } from 'svelte'
	import { cubicOut } from 'svelte/easing'
	import type { TransitionConfig } from 'svelte/transition'
	import {
		addSuggestedGoals,
		answerCheckGoal,
		chooseGoalSound,
		chooseGoalIcon,
		deleteGoal,
		dismissGoalSuggestions,
		removeGoalTarget,
		rejectGoalSuggestions,
		resetGoalSuggestions,
		setGoalAchieved,
		setGoalFlow,
		setGoalTarget,
		stepGoal,
		suggestionsOf,
		toggleAllGoalsLeftOut,
		toggleGoalBar,
		toggleStreakSkip,
	} from './goalActions'
	import { controlHint } from 'app/kit/shortcuts'
	import {
		deleteTagGoal,
		setTagGoalFlow,
		setTagGoalTarget,
	} from './tagGoalActions'
	import type { DailyLog } from 'core/notes/dailyLogs'
	import { isSameDay } from 'core/notes/dailyNotes'
	import {
		answerLabels,
		describeAnswer,
		describeRing,
		describeSuggestedTarget,
		goalLabel,
		goalCards,
		GOAL_GROUPING_NAMES,
		groupGoalCards,
		isDayOver,
		isGoalGrouping,
		placeTagGoals,
		tagGoalCards,
		type GoalCard,
		type GoalSuggestion,
	} from 'core/goals/goalCards'
	import {
		countedInAllGoals,
		describeAllGoals,
		reachedBadges,
		describeGroupReached,
	} from 'core/goals/allGoals'
	import {
		dayAnswer,
		dayCounterHelp,
		describeDayAnswer,
		describePace,
		cardName,
		isOffPace,
		paceArc,
		periodCounter,
		periodName,
		periodTitle,
		ringSplit,
		suggestionTitle,
		streakSkipLabel,
	} from 'core/goals/periodCards'
	import { filterGoals } from 'core/goals/goalFilter'
	import type { GoalPeriod } from 'core/model/types/goals'
	import { allGoalsStreak } from 'core/goals/allGoalsStreak'
	import { describeGoalStreak, isRecord, type Streak } from 'core/goals/streaks'
	import {
		cardsReached,
		goalCrossings,
		goalStates,
		type GoalStates,
	} from 'core/goals/goalCrossings'
	import {
		achievedField,
		hasGoalKey,
		offeredTarget,
		targetField,
		stepTypedTarget,
		stepTypedTimeTarget,
		stepTypedValue,
		typedFieldValue,
		type GoalField,
	} from 'core/goals/goalEdits'
	import { formatGoalMinutes, isLimit } from 'core/model/goals'
	import {
		cardColor,
		cardIcon,
		canChangeCardIcon,
		FIXED_CARD_ICON_HELP,
		goalBarHidden,
		goalStreak,
		latestTarget,
		metricColorOrigin,
		tagGoalStreak,
	} from 'core/goals/goalStyle'
	import {
		cardSpeed,
		describeDaySpeed,
		describePeriodSpeed,
		formatShortSpeed,
		speedHistory,
	} from 'core/goals/goalSpeed'
	import type { TaskIssue } from 'core/index/issues'
	import type { IssuesByName } from 'core/manage/vaultIssues'
	import { formatLocalDate } from 'core/model/time'
	import {
		colorChoices,
		forGoals,
		tagColor,
		tagColorTitle,
	} from 'core/model/chartColors'
	import { clickPoint } from 'app/kit/clickPoint'
	import { openColorMenu } from 'app/kit/colorMenu'
	import { icon, iconAvailable } from 'app/kit/icon'
	import { afterLastInput } from 'app/kit/lastInput'
	import { arrowStep } from 'app/kit/stepper'
	import { searchField } from 'app/kit/searchField.svelte'
	import { suggestionFlight } from 'app/kit/suggestionFlight'
	import { selectOnFocus } from 'app/kit/selectOnFocus'
	import { instantTooltip } from 'app/kit/tooltip'
	import IssueButton from 'app/manage/IssueButton.svelte'
	import {
		changeMetricUnit,
		updateMetricSettings,
	} from 'app/manage/metricActions'
	import { setTagColors } from 'app/manage/tagActions'
	import { openMetricManager } from 'app/manage/TaskManagerModal'
	import type TaskTimeTracker from 'main'
	import AllGoalsBanner from './AllGoalsBanner.svelte'
	import { chooseGoalWarnings } from './GoalWarningsModal'

	type Props = {
		plugin: TaskTimeTracker
		/** Null until the note's first write creates it. */
		log: DailyLog | null
		/** What the goal manager flags, by metric. */
		issues: IssuesByName
		loading: boolean
		/** The view's clock, ticking each minute. */
		now: Date
		/** A goal (by id) to edit as the tab opens, from a tracker bar. */
		focusGoal?: string | null
		onfocused?: () => void
	}

	const {
		plugin,
		log,
		issues,
		loading,
		now,
		focusGoal = null,
		onfocused,
	}: Props = $props()

	/** The card elements by goal id, to focus one asked for. */
	const cardElements = new Map<string, HTMLElement>()
	function registerCard(node: HTMLElement, id: string) {
		cardElements.set(id, node)
		return {
			destroy() {
				if (cardElements.get(id) === node) cardElements.delete(id)
			},
		}
	}

	/**
	 * The card opened from a tracker bar or just added, marked until the
	 * focus leaves it, so the eye lands on it among the others.
	 */
	let highlighted = $state<string | null>(null)

	/** The row last tapped, showing its controls: touch screens cannot hover. */
	let touched = $state<string | null>(null)

	/**
	 * On the tab's own element, and on pointerup rather than click: iOS sends
	 * no click for a tap on something that is not a control. A mouse has
	 * hover, and a row it clicked would keep its controls once it left.
	 */
	function trackTouched(node: HTMLElement) {
		const onPointerUp = ({ target, pointerType }: PointerEvent) => {
			if (pointerType === 'mouse') return
			const row = [...cardElements].find(
				([, element]) => target instanceof Node && element.contains(target)
			)
			touched = row?.[0] ?? null
		}
		node.addEventListener('pointerup', onPointerUp)
		return {
			destroy: () => node.removeEventListener('pointerup', onPointerUp),
		}
	}

	/** A goal just added from the tab, shown once its card renders. */
	let added = $state<string | null>(null)

	$effect(() => {
		const wanted = focusGoal ?? added
		if (!wanted || loading) return
		if (![...cards, ...tagCards].some((card) => card.id === wanted)) return
		if (![...shown.cards, ...shown.tagCards].some((c) => c.id === wanted)) {
			query = ''
			return
		}
		const card = cardElements.get(wanted)
		if (!card) return
		highlighted = wanted
		card.scrollIntoView({ block: 'center' })
		// The focus would scroll again, only to bring the field to the edge.
		card.querySelector('input')?.focus({ preventScroll: true })
		if (wanted === focusGoal) onfocused?.()
		else added = null
	})

	function unhighlight(event: FocusEvent, id: string) {
		const card = event.currentTarget
		const next = event.relatedTarget
		if (card instanceof Node && next instanceof Node && card.contains(next))
			return
		if (highlighted === id) highlighted = null
	}

	const tagMappings = $derived(plugin.liveSettings.current.tagMappings)
	const metricSettings = $derived(plugin.liveSettings.current.metricSettings)
	const streakSkips = $derived(
		plugin.liveSettings.current.streakSkipsMissingDays
	)
	const allGoalsLeftOut = $derived(plugin.liveSettings.current.allGoalsLeftOut)

	/** The days in a row the goal was met, for the streak flame. */
	function streak(card: GoalCard): Streak {
		if (!log || !indexReady) return { count: 0, previousBest: 0 }
		const skip = hasGoalKey(streakSkips, card.key)
		return card.tag === null
			? goalStreak(
					plugin.vaultTasks.occurrences(card.key.taskName),
					card.key,
					log.date,
					rules,
					skip
				)
			: tagGoalStreak(
					plugin.vaultTasks.notes(),
					card.tag,
					card.goal.period,
					log.date,
					rules,
					skip
				)
	}

	/** The metric card whose "Add target" was chosen, showing its field. */
	let addingTarget = $state<string | null>(null)

	/** What "Add target" fills its field with: the goal's latest target. */
	function offered(card: GoalCard): string {
		if (card.goal.kind !== 'metric' || !log || !indexReady) return ''
		const occurrences = plugin.vaultTasks.occurrences(card.key.taskName)
		return offeredTarget(
			card.goal,
			latestTarget(occurrences, card.key, log.date)
		)
	}

	/** Leave the field "Add target" opened: Enter writes, Esc leaves none. */
	function commitAdded(
		event: FocusEvent & { currentTarget: HTMLInputElement },
		card: GoalCard
	) {
		addingTarget = null
		const value = event.currentTarget.value.trim()
		if (value !== '' && log) void writeTarget(card, log.file, value)
	}

	function focusAdded(input: HTMLInputElement) {
		input.focus()
		input.select()
	}

	// A suggestion and the goal card it becomes share their id (the goal key).
	const flight = suggestionFlight()
	// svelte-ignore state_referenced_locally -- the plugin never changes
	let indexReady = $state(plugin.vaultTasks.isReady)
	/** Bumped when suggestions are rejected or brought back. */
	let dismissals = $state(0)

	const dayOver = $derived(log !== null && isDayOver(log, now))
	const weekStart = $derived(plugin.liveSettings.current.firstDayOfWeek)
	const rules = $derived(
		periodRules({ firstDayOfWeek: weekStart, metricSettings })
	)
	/** Bumped when any note changes: a period goal reads the other notes. */
	let notesVersion = $state(0)
	const periods = $derived.by(() => {
		void notesVersion
		return {
			...rules,
			date: log?.date ?? now,
			notes: indexReady ? plugin.vaultTasks.notes() : [],
		}
	})
	const cards = $derived(goalCards(log?.tasks ?? [], now, dayOver, periods))

	/** The card's speed, its tooltip comparing it with other days. */
	function speedOf(card: GoalCard) {
		const speed = cardSpeed(log?.tasks ?? [], card, periods, now)
		if (!speed) return null
		const { goal, days } = speed
		return {
			text: formatShortSpeed(speed.perHour, goal),
			details: () => {
				const [day] = days
				if (goal.period !== 'day' || !day) return describePeriodSpeed(speed)
				const { notes, ruleOf, date } = periods
				const history = speedHistory(
					notes,
					card.key.taskName,
					goal,
					ruleOf,
					date,
					now
				)
				return describeDaySpeed(goal, day, history, date, now)
			},
		}
	}
	const daySuggestions = $derived.by(() => {
		void dismissals
		if (!log || !indexReady) return { offered: [], rejected: [] }
		return suggestionsOf(plugin, log.tasks, log.tagGoals, log.date)
	})
	const suggestions = $derived(daySuggestions.offered)
	const tagCards = $derived(
		tagGoalCards(log?.tagGoals ?? [], log?.tasks ?? [], now, dayOver, periods)
	)
	const celebrates = $derived(plugin.liveSettings.current.celebrateAllGoals)
	let tabElement = $state<HTMLElement | null>(null)
	const shownNote = $derived(log?.file.path ?? null)
	/** The banner waits for the celebration to start (see GoalCelebration). */
	let bannerHeld = $state(false)
	let bannerPlaying = $state(false)
	let bannerElement = $state<HTMLElement | null>(null)
	let bannerHeight = $state(0)
	/** The cards taking part in "All goals reached". */
	const countedCards = $derived(
		countedInAllGoals([...cards, ...tagCards], allGoalsLeftOut)
	)
	const banner = $derived(
		celebrates && !bannerHeld ? describeAllGoals(countedCards) : null
	)
	const allStreak = $derived(
		banner && log && indexReady
			? allGoalsStreak(
					plugin.vaultTasks.notes(),
					{ date: log.date, cards: countedCards, dayOver },
					now,
					rules,
					allGoalsLeftOut
				)
			: null
	)
	/** The note whose banner just went, its space kept until the last click. */
	let bannerGap = $state<string | null>(null)
	/** The kept space is closing: the cards below glide up instead of jumping. */
	let gapClosing = $state(false)

	const GAP_CLOSE_MS = 300
	function closeGap(node: HTMLElement): TransitionConfig {
		if (!gapClosing || !tabElement) return { duration: 0 }
		const height = node.offsetHeight
		// The tab's row gap goes with it, as the empty banner leaves the grid.
		const rowGap = parseFloat(getComputedStyle(tabElement).rowGap) || 0
		return {
			duration: GAP_CLOSE_MS,
			easing: cubicOut,
			css: (t) =>
				`overflow: hidden; height: ${t * height}px; margin-bottom: ${(t - 1) * rowGap}px`,
		}
	}

	const BANNER_PLAY_MS = 3000
	let bannerTimer: number | undefined
	async function playBanner() {
		window.clearTimeout(bannerTimer)
		bannerPlaying = false
		await tick()
		bannerPlaying = true
		await tick()
		const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
		bannerElement?.scrollIntoView({
			block: 'center',
			behavior: still ? 'auto' : 'smooth',
		})
		bannerTimer = window.setTimeout(
			() => (bannerPlaying = false),
			BANNER_PLAY_MS
		)
	}

	$effect(() => {
		if (!tabElement || shownNote === null) return
		return plugin.celebration.showsNote({
			path: shownNote,
			element: tabElement,
			hold: (held) => (bannerHeld = held),
			play: () => void playBanner(),
		})
	})

	$effect(() => {
		if (banner) {
			bannerGap = shownNote
			gapClosing = false
			return
		}
		if (!tabElement || bannerGap === null) return
		if (bannerGap !== shownNote) {
			gapClosing = false
			bannerGap = null
			return
		}
		return afterLastInput(tabElement, () => {
			gapClosing = !window.matchMedia('(prefers-reduced-motion: reduce)')
				.matches
			bannerGap = null
		})
	})

	const device = Platform.isMobile ? 'mobile' : 'desktop'
	// svelte-ignore state_referenced_locally -- read once, then owned here
	let grouping = $state(plugin.settings.goalGrouping[device])
	/** The period holding the note's day, as seen from today. */
	function periodLabel(period: GoalPeriod): string {
		return periodName(period, log?.date ?? now, now, weekStart)
	}
	let query = $state('')
	const nothingToFilter = $derived(
		!cards.length && !tagCards.length && !suggestions.length
	)
	const filtering = $derived(query.trim() !== '' && !nothingToFilter)
	/** What the lists show; the banner and the alerts follow every goal. */
	const shown = $derived(
		filterGoals(
			{ cards, tagCards, suggestions },
			query,
			log?.tasks ?? [],
			periodLabel
		)
	)
	const noMatch = $derived(
		filtering &&
			!shown.cards.length &&
			!shown.tagCards.length &&
			!shown.suggestions.length
	)
	const placed = $derived(
		placeTagGoals(
			groupGoalCards(log?.tasks ?? [], shown.cards, grouping, periodLabel),
			shown.tagCards,
			grouping,
			periodLabel
		)
	)
	const groups = $derived(placed.groups)
	const tagGroup = $derived(placed.tagGroup)
	/** By period, tag goals join their period's group. */
	const showsTagGroup = $derived(
		grouping !== 'period' && (!filtering || tagGroup.cards.length > 0)
	)
	let suggestionsOpen = $state(true)

	/** The metric alone under its task's heading, else with the task. */
	function cardLabel(item: { title: string; goal: GoalCard['goal'] }) {
		return grouping === 'task' ? goalLabel(item.goal) : item.title
	}

	/** A card's title, with its period unless grouped by it. */
	function cardTitle(card: GoalCard): string {
		return periodTitle(
			card.tag ?? cardLabel(card),
			card,
			periodLabel(card.goal.period),
			grouping === 'period'
		)
	}

	function setGrouping(event: Event & { currentTarget: HTMLSelectElement }) {
		const { value } = event.currentTarget
		if (!isGoalGrouping(value)) return
		grouping = value
		plugin.settings.goalGrouping = {
			...plugin.settings.goalGrouping,
			[device]: value,
		}
		void plugin.saveSettings()
	}

	/*
	 * The ring pops once when a goal is reached while the tab is open; the
	 * cards already done when it opened, or on another note, do not.
	 */
	let shownPath: string | null = null
	let shownStates: GoalStates = new Map()
	let popped = $state(new Set<string>())
	$effect(() => {
		const path = log?.file.path ?? null
		const all = [...cards, ...tagCards]
		if (path === shownPath) {
			const fresh = cardsReached(shownStates, all)
			if (fresh.length) popped = new Set([...popped, ...fresh])
		} else {
			popped = new Set()
		}
		shownPath = path
		shownStates = goalStates(all)
	})

	/*
	 * Goals reached or gone over while the window had no focus pulse when it
	 * gets it back, like a card opened from a tracker bar: their streak or red
	 * bar may have come unseen.
	 */
	let away: { path: string | null; states: GoalStates } | null = null
	let returned = $state(new Set<string>())

	function onWindowBlur() {
		away = { path: shownPath, states: shownStates }
	}

	function onWindowFocus() {
		const left = away
		away = null
		if (!left) return
		// The view reads its clock again on focus; let the cards follow.
		void tick().then(() => {
			if (left.path !== shownPath) return
			const crossed = goalCrossings(left.states, [...cards, ...tagCards])
			if (crossed.length)
				returned = new Set(crossed.map((crossing) => crossing.card.id))
		})
	}

	function endPulse(event: AnimationEvent, id: string) {
		if (event.target !== event.currentTarget || !returned.has(id)) return
		returned = new Set([...returned].filter((other) => other !== id))
	}

	function color(card: GoalCard): string {
		return cardColor(card, metricSettings, tagMappings)
	}

	function cardIconOf(card: GoalCard): string {
		return cardIcon(card, metricSettings, tagMappings, iconAvailable)
	}

	/**
	 * Commit a field on blur (Enter blurs it), unless left as it was. Not on
	 * change: a value stepped with the arrows is set by script, which some
	 * engines do not count as a change.
	 */
	function commit(
		event: FocusEvent & { currentTarget: HTMLInputElement },
		field: GoalField,
		write: (file: TFile, value: string) => Promise<void>
	) {
		const value = event.currentTarget.value
		if (value.trim() === field.value || !log) return
		void write(log.file, typedFieldValue(field, value))
	}

	function fieldKeys(
		event: KeyboardEvent & { currentTarget: HTMLInputElement },
		shown: string,
		step?: (typed: string, direction: 1 | -1) => string
	) {
		const direction = arrowStep(event)
		if (direction && step) {
			event.preventDefault()
			event.currentTarget.value = step(event.currentTarget.value, direction)
		}
		if (event.key === 'Enter') event.currentTarget.blur()
		if (event.key === 'Escape') {
			event.currentTarget.value = shown
			event.currentTarget.blur()
		}
	}

	/** Width in characters, for when `field-sizing` is not supported. */
	function size(value: string): number {
		return Math.max(2, value.length + 1)
	}

	/** Write a target typed in a card, to its goal line or `tag_goals` entry. */
	function writeTarget(card: GoalCard, file: TFile, value: string) {
		return card.tag === null
			? setGoalTarget(plugin, file, card.key, value)
			: setTagGoalTarget(
					plugin,
					file,
					{ tag: card.tag, period: card.goal.period },
					value
				)
	}

	/** The color is the metric's, or the tag's for a tag goal. */
	function openCardColorMenu(
		position: { x: number; y: number },
		metric: string,
		tag: string | null
	) {
		if (tag === null) {
			openColorMenu(
				position,
				forGoals(colorChoices(metricColorOrigin(metric, metricSettings))),
				(color) =>
					void updateMetricSettings(plugin, [metric], {
						color: color ?? undefined,
					})
			)
		} else {
			openColorMenu(
				position,
				forGoals(colorChoices({ own: tagColor(tag, tagMappings) })),
				(color) => void setTagColors(plugin, [tag], color)
			)
		}
	}

	function openMenu(event: MouseEvent, card: GoalCard) {
		if (!log) return
		const { file, date } = log
		const position = clickPoint(event)
		const menu = new Menu()
		const { tag } = card
		const metric = goalLabel(card.goal)

		// What every goal of the metric (or the tag) shares.
		menu.addItem((item) =>
			item
				.setTitle(
					tag === null ? `Color of ${metric} goals…` : tagColorTitle(tag)
				)
				.setIcon('palette')
				.onClick(() => openCardColorMenu(position, metric, tag))
		)
		if (card.goal.kind === 'metric') {
			menu.addItem((item) =>
				item
					.setTitle(`Change unit of ${metric} goals…`)
					.setIcon('ruler')
					.onClick(() => void changeMetricUnit(plugin, metric))
			)
		}
		if (tag === null) {
			menu.addItem((item) =>
				item
					.setTitle(`Manage ${metric} goals`)
					.setIcon('gauge')
					.onClick(() => openMetricManager(plugin, metric))
			)
		}
		menu.addSeparator()

		// This goal alone: first what holds on every day, then this note's line.
		menu.addItem((item) =>
			item
				.setTitle('Goal sound…')
				.setIcon('volume-2')
				.onClick(() => void chooseGoalSound(plugin, card))
		)
		if (card.goal.kind === 'time') {
			menu.addItem((item) =>
				item
					.setTitle('Goal warnings…')
					.setIcon('alarm-clock')
					.onClick(() => void chooseGoalWarnings(plugin, card))
			)
		}
		menu.addItem((item) =>
			item
				.setTitle(streakSkipLabel(card.goal.period))
				.setIcon('flame')
				.setChecked(hasGoalKey(streakSkips, card.key))
				.onClick(() => void toggleStreakSkip(plugin, card.key))
		)
		// A period's goal is never part of a day's: nothing to leave out.
		if (card.goal.period === 'day') {
			menu.addItem((item) =>
				item
					.setTitle('Leave out of perfect days')
					.setIcon('medal')
					.setChecked(hasGoalKey(allGoalsLeftOut, card.key))
					.onClick(() => void toggleAllGoalsLeftOut(plugin, card.key))
			)
		}
		if (tag === null && card.goal.kind !== 'check') {
			menu.addItem((item) =>
				item
					.setTitle('Hide goal bar in tracker')
					.setIcon('eye-off')
					.setChecked(
						goalBarHidden(
							card,
							plugin.settings.goalBarChoices,
							plugin.settings.metricSettings
						)
					)
					.onClick(() => void toggleGoalBar(plugin, card))
			)
		}
		if (card.goal.kind === 'metric' && card.target !== null) {
			menu.addItem((item) =>
				item
					.setTitle('Remove target')
					.setIcon('target')
					.onClick(() => void removeGoalTarget(plugin, file, card.key))
			)
		} else if (card.goal.kind === 'metric') {
			menu.addItem((item) =>
				item
					.setTitle('Add target')
					.setIcon('target')
					.onClick(() => (addingTarget = card.id))
			)
		}
		menu.addItem((item) =>
			item
				.setTitle('Delete goal (this note only)')
				.setIcon('trash-2')
				.setWarning(true)
				.onClick(() =>
					tag === null
						? void deleteGoal(plugin, file, date, card.key)
						: void deleteTagGoal(plugin, file, date, {
								tag,
								period: card.goal.period,
							})
				)
		)
		menu.showAtMouseEvent(event)
	}

	function addSuggestions(list: GoalSuggestion[]) {
		if (!log) return
		flight.depart(list.map((suggestion) => suggestion.id))
		void addSuggestedGoals(plugin, log.file, list)
	}

	function dismiss(suggestion: GoalSuggestion) {
		if (log) void dismissGoalSuggestions(plugin, log.date, [suggestion.key])
	}

	onMount(() => {
		const unsubscribe = plugin.onGoalDismissals(() => dismissals++)
		const stopNotes = plugin.dailyLogs.viewUpdates.onChange(
			() => notesVersion++
		)
		window.addEventListener('blur', onWindowBlur)
		window.addEventListener('focus', onWindowFocus)
		if (!indexReady) {
			void plugin.vaultTasks.ensureBuilt().then(() => (indexReady = true))
		}
		return () => {
			window.removeEventListener('blur', onWindowBlur)
			window.removeEventListener('focus', onWindowFocus)
			unsubscribe()
			stopNotes()
		}
	})

	const isToday = $derived(log ? isSameDay(log.date, now) : true)
</script>

<div
	class="goals-tab"
	aria-busy={loading}
	bind:this={tabElement}
	use:trackTouched
>
	<!-- Always there, for screen readers to be told when the banner comes. -->
	<div
		class="all-goals"
		class:is-empty={!banner && bannerGap === null && !gapClosing}
		role="status"
		bind:this={bannerElement}
	>
		{#if banner}
			<div bind:offsetHeight={bannerHeight}>
				<AllGoalsBanner
					text={banner}
					badges={reachedBadges(
						countedCards,
						metricSettings,
						tagMappings,
						iconAvailable
					)}
					streak={allStreak}
					playing={bannerPlaying}
				/>
			</div>
		{:else if bannerGap !== null}
			<div
				style:height="{bannerHeight}px"
				out:closeGap
				onoutroend={() => (gapClosing = false)}
			></div>
		{/if}
	</div>
	<div class="goals-header">
		<div class="list-controls">
			<div
				class="filter"
				role="group"
				aria-label={nothingToFilter
					? 'Nothing to filter yet: add a goal to this note first'
					: undefined}
				use:instantTooltip
				use:searchField={{
					placeholder: 'Filter by task, tag, goal or period',
					label: 'Filter goals',
					get: () => query,
					set: (value) => (query = value),
					disabled: () => nothingToFilter,
				}}
			></div>
			<label class="group-by">
				Group by
				<select
					class="dropdown"
					aria-label="Group goals by"
					value={grouping}
					onchange={setGrouping}
				>
					{#each Object.entries(GOAL_GROUPING_NAMES) as [value, name] (value)}
						<option {value}>{name}</option>
					{/each}
				</select>
			</label>
		</div>
	</div>

	<!-- One grid for every list: in a wide pane, rows flow into columns. -->
	<section class="cards" aria-label="Goals">
		<!-- First in every grouping, so adding never means scrolling past the goals. -->
		<div class="add-buttons">
			<button
				onclick={() => void setGoalFlow(plugin).then((id) => (added = id))}
			>
				<span class="add-icon" use:icon={'plus'}></span>Add goal
			</button>
			<button
				onclick={() => void setTagGoalFlow(plugin).then((id) => (added = id))}
			>
				<span class="add-icon" use:icon={'tags'}></span>Add tag goal
			</button>
		</div>

		{#if log && (suggestions.length || daySuggestions.rejected.length)}
			{@const date = log.date}
			<div class="suggestions-header">
				<h3 class="group-title">
					<button
						class="suggestions-fold"
						aria-expanded={suggestionsOpen}
						disabled={!suggestions.length}
						onclick={() => (suggestionsOpen = !suggestionsOpen)}
					>
						<span
							class="fold-icon"
							class:is-folded={!suggestionsOpen}
							use:icon={'chevron-down'}
						></span>
						Suggestions
						<span class="suggestions-count">{suggestions.length}</span>
					</button>
				</h3>
				<div
					class="suggestions-actions"
					role="toolbar"
					aria-label="Goal suggestions"
				>
					{#if suggestions.length}
						<button
							use:instantTooltip={() => [
								"Add every suggested goal to this day's note, targets only",
								controlHint(plugin, 'acceptSuggestions'),
							]}
							onclick={() => addSuggestions(suggestions)}
						>
							<span class="action-icon" use:icon={'check-check'}></span>Accept
							all
						</button>
						<button
							use:instantTooltip={() => [
								'Hide every suggestion for this day; Reset brings them back',
								controlHint(plugin, 'rejectSuggestions'),
							]}
							onclick={() =>
								void rejectGoalSuggestions(plugin, date, suggestions)}
						>
							<span class="action-icon" use:icon={'x'}></span>Reject all
						</button>
					{/if}
					{#if daySuggestions.rejected.length}
						<button
							use:instantTooltip={() => [
								'Bring back the suggestions rejected for this day',
								controlHint(plugin, 'resetSuggestions'),
							]}
							onclick={() =>
								void resetGoalSuggestions(
									plugin,
									date,
									daySuggestions.rejected.length
								)}
						>
							<span class="action-icon" use:icon={'rotate-ccw'}></span>Reset
						</button>
					{/if}
				</div>
			</div>
			{#if suggestionsOpen && shown.suggestions.length}
				<div class="card-list" role="list" aria-label="Suggested goals">
					{#each shown.suggestions as suggestion (suggestion.id)}
						{@render suggestionCard(suggestion)}
					{/each}
				</div>
			{/if}
		{/if}

		{#if noMatch}
			<p class="no-match">No goal matches the filter.</p>
		{/if}

		{#each groups as group (group.label)}
			{#if group.label !== null}
				<h3 class="group-title">
					{grouping === 'period'
						? describeGroupReached(group.label, group.cards)
						: group.label}
				</h3>
			{/if}
			<div
				class="card-list"
				role="list"
				aria-label={group.label ?? 'Task goals'}
			>
				{#each group.cards as card (card.id)}
					{@render goalCard(card)}
				{/each}
			</div>
		{/each}

		{#if showsTagGroup}
			<h3 class="group-title">{tagGroup.label}</h3>
			<div class="card-list" role="list" aria-label={tagGroup.label}>
				{#each tagGroup.cards as card (card.id)}
					{@render goalCard(card)}
				{/each}
			</div>
		{/if}
	</section>
</div>

{#snippet goalCard(card: GoalCard)}
	{@const counter = periodCounter(
		card,
		card.goal.kind === 'metric'
			? rules.ruleOf(card.goal.metric, card.goal.unit)
			: null,
		periodLabel(card.goal.period)
	)}
	{@const pace = describePace(card)}
	{@const offPace = isOffPace(card)}
	{@const split = ringSplit(card)}
	{@const arc = paceArc(card)}
	{@const segments =
		card.goal.kind === 'check' &&
		card.goal.period !== 'day' &&
		card.target !== null &&
		card.target > 1
			? card.target
			: null}
	{@const untargeted = card.goal.kind !== 'time' && card.target === null}
	{@const check = card.goal.kind === 'check' ? card.goal : null}
	{@const labels =
		check && check.target !== null
			? answerLabels(check)
			: { met: 'Yes', missed: 'No' }}
	{@const found = issues.get(goalLabel(card.goal)) ?? []}
	<div
		class="goal-card"
		class:is-done={card.state === 'done'}
		class:is-over={card.state === 'over'}
		class:is-at-most={isLimit(card.goal)}
		class:is-neutral={untargeted}
		class:has-entry={untargeted && card.dayValue !== null}
		class:is-highlighted={highlighted === card.id}
		class:is-returned={returned.has(card.id)}
		class:pops={popped.has(card.id)}
		class:is-touched={touched === card.id}
		role="listitem"
		aria-label={cardName(card, periodLabel(card.goal.period))}
		aria-current={highlighted === card.id ? 'true' : undefined}
		onfocusout={(event) => unhighlight(event, card.id)}
		onanimationend={(event) => endPulse(event, card.id)}
		oncontextmenu={(event) => {
			// A touch held a moment on a field is a long press: it belongs to
			// the field (text selection), not to the row's menu.
			if (event.target instanceof HTMLInputElement) return
			event.preventDefault()
			openMenu(event, card)
		}}
		use:flight.arrive={card.id}
		use:registerCard={card.id}
		style:--goal-color={color(card)}
		style:--progress={card.progress}
	>
		{#if !untargeted}
			<!-- The row's background, under its text: hovering the text shows the
			     tooltip. Labelled by its tooltip's lines, so it shows them once. -->
			<div
				class="bar"
				class:is-segmented={segments !== null}
				class:is-full={card.progress >= 1}
				class:has-earlier={split !== null && 'earlier' in split}
				class:has-spent={split !== null && 'spent' in split}
				style:--segments={segments}
				style:--earlier={split && 'earlier' in split ? split.earlier : null}
				style:--spent={split && 'spent' in split ? split.spent : null}
				role="img"
				aria-label={[describeRing(card), pace]
					.filter((line) => line !== null)
					.join(', ')}
				use:instantTooltip={() => [
					[
						{
							text: cardName(card, periodLabel(card.goal.period)),
							strong: true,
						},
					],
					describeRing(card),
					pace,
				]}
			></div>
			{#if arc !== null}
				<span class="pace" style:--pace={arc} aria-hidden="true"></span>
			{/if}
		{/if}
		{#if canChangeCardIcon(card)}
			<button
				class="row-icon"
				aria-label="Icon of {cardName(card, periodLabel(card.goal.period))}"
				use:instantTooltip={() => ['Click to change it']}
				use:icon={cardIconOf(card)}
				onclick={() => void chooseGoalIcon(plugin, card)}
			></button>
		{:else}
			<span
				class="row-icon"
				role="img"
				aria-label={FIXED_CARD_ICON_HELP}
				use:instantTooltip
				use:icon={cardIconOf(card)}
			></span>
		{/if}
		<span class="title">{cardTitle(card)}</span>
		<!-- Right of the title, which gives them room: as they come and go,
		     nothing at their right moves. -->
		{@render speedText(card)}
		{@render steppers(card, check, labels)}
		{@render marks(card, found)}
		{#if counter}
			<span class="counter-line">
				<span
					class="counter-icon"
					role="img"
					aria-label={dayCounterHelp(periodLabel('day'))}
					use:instantTooltip
					use:icon={'sun'}
				></span>
				{@render dayField(card)}
			</span>
			<span class="counter-line" class:is-off-pace={offPace}>
				<span
					class="counter-icon"
					role="img"
					aria-label={counter.help}
					use:instantTooltip={() => [
						pace && offPace ? { warning: pace } : pace,
					]}
					use:icon={'calendar-range'}
				></span>
				<span class="period-total">{counter.total}</span>
				{@render targetFields(card)}
			</span>
		{:else}
			<span class="values">
				{#if check}
					<span
						class="answer"
						aria-label="Answer of {cardName(
							card,
							periodLabel(card.goal.period)
						)}"
						>{check.period === 'day'
							? describeAnswer(card)
							: describeDayAnswer(card)}</span
					>
				{:else}
					{@render dayField(card)}
				{/if}
				{@render targetFields(card)}
			</span>
		{/if}
		<button
			class="menu-button"
			aria-label="Actions for {cardName(card, periodLabel(card.goal.period))}"
			use:icon={'more-horizontal'}
			onclick={(event) => openMenu(event, card)}
		></button>
	</div>
{/snippet}

<!-- How the goal stands, before its values. -->
{#snippet marks(card: GoalCard, found: TaskIssue[])}
	{#if card.state === 'done'}
		{@const run = streak(card)}
		{#if run.count > 0}
			{@const record = isRecord(run)}
			<span
				class="streak"
				class:is-record={record}
				class:stamps={popped.has(card.id)}
				role="img"
				aria-label={describeGoalStreak(run, card.goal.period)}
			>
				<span class="flame" use:icon={record ? 'crown' : 'flame'}
				></span>{run.count}
			</span>
		{/if}
	{/if}
	<IssueButton
		name={cardName(card, periodLabel(card.goal.period))}
		issues={found}
		opens="the goal manager"
		onclick={() => openMetricManager(plugin, goalLabel(card.goal))}
	/>
{/snippet}

<!-- A yes/no goal's ✕ and ✓, or a metric's − and +, after the day's value. -->
{#snippet steppers(
	card: GoalCard,
	check: GoalCard['goal'] | null,
	labels: { met: string; missed: string }
)}
	{#if check}
		{@render answerButton(card, false, labels.missed)}
		{@render answerButton(card, true, labels.met)}
	{:else if card.goal.kind === 'metric'}
		<button
			class="step"
			aria-label="Decrease {cardName(card, periodLabel(card.goal.period))}"
			disabled={!log}
			use:icon={'minus'}
			onclick={() => log && void stepGoal(plugin, log.file, card.key, -1)}
		></button>
		<button
			class="step"
			aria-label="Increase {cardName(card, periodLabel(card.goal.period))}"
			disabled={!log}
			use:icon={'plus'}
			onclick={() => log && void stepGoal(plugin, log.file, card.key, 1)}
		></button>
	{/if}
{/snippet}

<!-- Results per hour, on the values' line: a line of its own would make every
     card of the row taller. -->
{#snippet speedText(card: GoalCard)}
	{@const speed = speedOf(card)}
	{#if speed}
		<span
			class="speed"
			aria-label="Speed of {cardName(card, periodLabel(card.goal.period))}"
			use:instantTooltip={speed.details}
		>
			{speed.text}
		</span>
	{/if}
{/snippet}

{#snippet dayField(card: GoalCard)}
	{@const achieved =
		card.goal.kind === 'metric'
			? achievedField({ ...card.goal, achieved: card.dayValue })
			: null}
	{#if achieved}
		<input
			class="field"
			aria-label="Result of {cardName(card, periodLabel(card.goal.period))}"
			type="text"
			inputmode="decimal"
			value={achieved.value}
			placeholder="–"
			size={size(achieved.value)}
			use:selectOnFocus
			onblur={(event) =>
				commit(event, achieved, (file, value) =>
					setGoalAchieved(plugin, file, card.key, value)
				)}
			onkeydown={(event) =>
				fieldKeys(event, achieved.value, (typed, direction) =>
					card.goal.kind === 'metric'
						? stepTypedValue(card.goal, 'achieved', typed, direction)
						: typed
				)}
		/>
	{:else}
		<span
			class="field is-readonly"
			aria-label="Time spent on {cardName(card, periodLabel(card.goal.period))}"
			use:instantTooltip={() => ['Value collected from your trackers']}
			>{formatGoalMinutes(card.dayValue ?? 0)}</span
		>
	{/if}
{/snippet}

{#snippet targetFields(card: GoalCard)}
	{@const target = targetField(card.goal)}
	{@const untargeted = card.goal.kind !== 'time' && card.target === null}
	{@const check = card.goal.kind === 'check' ? card.goal : null}
	{@const adding = untargeted && addingTarget === card.id}
	{#if adding}
		<span aria-hidden="true">/</span>
		<input
			class="field"
			aria-label="Target of {cardName(card, periodLabel(card.goal.period))}"
			type="text"
			inputmode="decimal"
			value={offered(card)}
			size={size(offered(card))}
			use:focusAdded
			onblur={(event) => commitAdded(event, card)}
			onkeydown={(event) =>
				fieldKeys(event, '', (typed, direction) =>
					card.goal.kind === 'metric'
						? stepTypedTarget(card.goal, typed, direction)
						: typed
				)}
		/>
	{:else if !untargeted && target.type === 'number'}
		<span aria-hidden="true">/</span>
		{#if target.atMost}
			<span class="at-most" use:instantTooltip={() => ['At most']}>&lt;</span>
		{/if}
		<input
			class="field"
			aria-label="Target of {cardName(card, periodLabel(card.goal.period))}"
			type="text"
			inputmode="decimal"
			value={target.value}
			size={size(target.value)}
			use:selectOnFocus
			onblur={(event) =>
				commit(event, target, (file, value) => writeTarget(card, file, value))}
			onkeydown={(event) =>
				fieldKeys(event, target.value, (typed, direction) =>
					card.goal.kind === 'metric'
						? stepTypedValue(card.goal, 'target', typed, direction)
						: typed
				)}
		/>
	{:else if !untargeted && !check}
		<span aria-hidden="true">/</span>
		<input
			class="field"
			aria-label="Target of {cardName(card, periodLabel(card.goal.period))}"
			type="text"
			value={target.value}
			size={size(target.value)}
			onblur={(event) =>
				commit(event, target, (file, value) => writeTarget(card, file, value))}
			onkeydown={(event) =>
				fieldKeys(event, target.value, (typed, direction) =>
					card.goal.kind === 'time'
						? stepTypedTimeTarget(card.goal, typed, direction)
						: typed
				)}
		/>
	{/if}
	{#if card.goal.kind === 'metric' && card.goal.unit}
		<span class="unit">{card.goal.unit}</span>
	{/if}
{/snippet}

<!-- A yes/no goal's answer: `met` the outcome it wants. Pressed while it is
     the answer written; clicking it again clears it. -->
{#snippet answerButton(card: GoalCard, met: boolean, label: string)}
	{@const answer =
		card.goal.kind !== 'check'
			? null
			: card.goal.period === 'day'
				? card.goal.achieved
				: dayAnswer(card)}
	{@const pressed =
		card.goal.kind === 'check' &&
		answer !== null &&
		answer === (met ? (card.goal.target ?? true) : !(card.goal.target ?? true))}
	<button
		class="step answer-button"
		class:is-met={met}
		aria-label={label}
		aria-pressed={pressed}
		disabled={!log}
		use:icon={met ? 'check' : 'x'}
		use:instantTooltip
		onclick={() => log && void answerCheckGoal(plugin, log.file, card.key, met)}
	></button>
{/snippet}

{#snippet suggestionCard(suggestion: GoalSuggestion)}
	{@const period = periodLabel(suggestion.goal.period)}
	{@const name = cardName(suggestion, period)}
	<div
		class="goal-card is-suggested"
		role="listitem"
		aria-label="Suggested {name}"
		use:flight.suggestion={suggestion.id}
	>
		<button
			class="add-suggestion"
			aria-label="Add {name} to {isToday ? 'today' : 'this day'}"
			use:icon={'plus'}
			onclick={() => addSuggestions([suggestion])}
		></button>
		<span class="title"
			>{suggestionTitle(suggestion.title, suggestion.goal.period, period)}</span
		>
		<span class="suggested-target">
			{describeSuggestedTarget(suggestion.goal)}
		</span>
		<button
			class="menu-button"
			aria-label="Dismiss {name} for this day"
			use:icon={'x'}
			onclick={() => dismiss(suggestion)}
		></button>
	</div>
{/snippet}

<style>
	.goals-tab {
		display: grid;
		gap: var(--size-4-3);
	}

	.goals-header {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--size-4-2);
	}

	.list-controls {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--size-4-2) var(--size-4-3);
		width: 100%;
	}

	/* Beside Group by in the sidebar, above it once too narrow to type in. */
	.filter {
		flex: 1 1 130px;
		max-width: 320px;
	}

	/* The pointer goes to the field's container, which holds the tooltip. */
	.filter :global(input:disabled) {
		pointer-events: none;
	}

	.no-match {
		grid-column: 1 / -1;
		margin: var(--size-4-2) 0 0;
		color: var(--text-muted);
		font-size: var(--font-ui-small);
	}

	.group-by {
		display: flex;
		align-items: center;
		gap: var(--size-4-2);
		color: var(--text-muted);
		font-size: var(--font-ui-small);
	}

	/* Out of the grid, which would give it a gap. */
	.all-goals.is-empty {
		position: absolute;
	}

	/* The suggestions lead the goals, folded away with their heading. */
	.suggestions-header {
		grid-column: 1 / -1;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--size-4-1) var(--size-4-2);
		margin-top: var(--size-4-2);
	}

	.suggestions-header .group-title {
		margin: 0;
	}

	.goals-tab .suggestions-fold {
		display: flex;
		align-items: center;
		gap: var(--size-4-1);
		height: auto;
		padding: 0;
		background: none;
		box-shadow: none;
		color: inherit;
		font: inherit;
	}

	.suggestions-fold:enabled {
		cursor: pointer;
	}

	.fold-icon {
		display: flex;
		--icon-size: 14px;
		transition: transform 150ms ease;
	}

	.fold-icon.is-folded {
		transform: rotate(-90deg);
	}

	.suggestions-count {
		padding: 0 var(--size-4-1);
		border-radius: var(--radius-s);
		background: var(--background-modifier-hover);
		font-variant-numeric: tabular-nums;
	}

	.suggestions-actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--size-4-1);
		margin-inline-start: auto;
	}

	/* Quiet, like the heading they act on: not the size of Add goal. */
	.goals-tab .suggestions-actions button {
		gap: var(--size-2-2);
		height: auto;
		padding: var(--size-2-1) var(--size-4-2);
		background: none;
		box-shadow: none;
		color: var(--text-muted);
		font-size: var(--font-ui-smaller);
		cursor: pointer;
	}

	.goals-tab .suggestions-actions button:hover {
		background: var(--background-modifier-hover);
		color: var(--text-normal);
	}

	.action-icon {
		display: flex;
		--icon-size: 12px;
	}

	/* One column in the sidebar, more in a wide pane. */
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr));
		gap: 4px 12px;
	}

	.card-list {
		display: contents;
	}

	.group-title {
		grid-column: 1 / -1;
		margin: var(--size-4-2) 0 0;
		color: var(--text-muted);
		font-size: var(--font-ui-small);
		font-weight: var(--font-semibold);
	}

	.add-buttons {
		grid-column: 1 / -1;
		display: flex;
		flex-wrap: wrap;
		gap: var(--size-4-2);
	}

	.add-buttons button {
		gap: var(--size-4-1);
		cursor: pointer;
	}

	.add-icon {
		display: flex;
		--icon-size: 14px;
	}

	/*
	 * A goal's row is its progress bar: the bar is the row's background, its
	 * fill pale enough for the text on it. Always one line: the title gives
	 * way to the values, cut short rather than wrapped.
	 */
	.goal-card {
		--row-track: color-mix(
			in srgb,
			var(--text-normal) 6%,
			var(--background-primary)
		);
		--row-fill: color-mix(
			in srgb,
			var(--goal-color) 34%,
			var(--background-primary)
		);
		--row-fill-faint: color-mix(
			in srgb,
			var(--goal-color) 16%,
			var(--background-primary)
		);
		position: relative;
		container: goal-row / inline-size;
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		min-height: 34px;
		box-sizing: border-box;
		padding: 4px 6px 4px 8px;
		border: 1px solid transparent;
		border-radius: 8px;
		background: var(--row-track);
		font-size: var(--font-ui-small);
		font-variant-numeric: tabular-nums;
	}

	.goal-card > :not(.bar, .pace) {
		position: relative;
	}

	/*
	 * Not Obsidian's tooltip of the row's label, which takes over from the
	 * bar's (its first line names the goal, a cut title included) whenever
	 * the pointer moves between the row's parts.
	 */
	.goal-card {
		--no-tooltip: true;
	}

	.goal-card > :not(:global(.task-time-tracker-own-tooltip)) {
		--no-tooltip: initial;
	}

	/*
	 * `--task-time-tracker-ring` is a registered number (styles.css), so it
	 * transitions: the bar fills or empties itself when the value changes,
	 * and fills up from empty when the row appears.
	 */
	.bar {
		--task-time-tracker-ring: var(--progress);
		position: absolute;
		/* Over the row's transparent border too, or its track rims a full bar. */
		inset: -1px;
		border-radius: inherit;
		background: linear-gradient(
			to right,
			var(--row-fill) calc(var(--task-time-tracker-ring) * 100%),
			transparent 0
		);
		transition: --task-time-tracker-ring 700ms cubic-bezier(0.2, 0.8, 0.2, 1);
	}

	/* An "at most" bar shows the limit left: it starts full and empties. */
	@starting-style {
		.bar {
			--task-time-tracker-ring: 0;
		}

		.goal-card.is-at-most .bar {
			--task-time-tracker-ring: 1;
		}
	}

	/* The used part of an "at most" bar is pale red, short of a limit broken. */
	.goal-card.is-at-most {
		--row-track: color-mix(
			in srgb,
			var(--color-red) 14%,
			var(--background-primary)
		);
	}

	.goal-card.is-over {
		--row-track: color-mix(
			in srgb,
			var(--color-red) 30%,
			var(--background-primary)
		);
	}

	.goal-card.is-over .bar {
		background: none;
	}

	/*
	 * Recorded, never judged: no bar to fill, an outline instead, in the
	 * goal's color once the day has an entry.
	 */
	.goal-card.is-neutral {
		background: none;
		border-color: var(--background-modifier-border);
	}

	.goal-card.is-neutral.has-entry {
		border-color: var(--goal-color);
	}

	/* One segment per day to answer, gaps between them. */
	.bar.is-segmented {
		mask: repeating-linear-gradient(
			to right,
			#000 0 calc(100% / var(--segments) - 3px),
			transparent 0 calc(100% / var(--segments))
		);
	}

	/*
	 * A period total in two tones: the earlier days' part faint, the note's
	 * day in the goal's color. min() keeps the faint part inside the fill
	 * while it grows from empty.
	 */
	.bar.has-earlier {
		background: linear-gradient(
			to right,
			var(--row-fill-faint)
				calc(min(var(--earlier), var(--task-time-tracker-ring)) * 100%),
			var(--row-fill) 0 calc(var(--task-time-tracker-ring) * 100%),
			transparent 0
		);
	}

	/* A limit's bar: what the note's day used up, faint, past what is left. */
	.bar.has-spent {
		background: linear-gradient(
			to right,
			var(--row-fill) calc(var(--task-time-tracker-ring) * 100%),
			var(--row-fill-faint) 0
				calc((var(--task-time-tracker-ring) + var(--spent)) * 100%),
			transparent 0
		);
	}

	/* Where an even pace would be: a tick across the bar. */
	.pace {
		position: absolute;
		top: 3px;
		bottom: 3px;
		left: calc(var(--pace) * 100% - 1px);
		width: 2px;
		border-radius: 1px;
		background: var(--text-faint);
		pointer-events: none;
	}

	@media (prefers-reduced-motion: reduce) {
		.bar {
			transition: none;
		}
	}

	/*
	 * Whatever has the keyboard's focus inside (a field, a stepper, ⋯). Not
	 * :focus-within: Chromium leaves it set on a row whose focused control was
	 * hidden as the focus moved on, every row tabbed through keeping its
	 * outline (2026-12-17).
	 */
	.goal-card:has(:focus-visible) {
		outline: 2px solid var(--interactive-accent);
		outline-offset: 2px;
	}

	.goal-card.pops {
		animation: goal-row-pop 600ms ease-out 1;
	}

	@keyframes goal-row-pop {
		40% {
			scale: 1.02;
		}
	}

	/* Opened from a tracker bar, added, or reached while away: pulses draw the eye. */
	.goal-card.is-highlighted,
	.goal-card.is-returned {
		animation: goal-card-highlight 1s ease-out 3;
	}

	/* A solid accent ring that swells out and fades, the row bumping with it. */
	@keyframes goal-card-highlight {
		0% {
			box-shadow: 0 0 0 0
				color-mix(in srgb, var(--interactive-accent) 85%, transparent);
			scale: 1;
		}

		25% {
			scale: 1.02;
		}

		60% {
			scale: 1;
		}

		100% {
			box-shadow: 0 0 0 14px transparent;
			scale: 1;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.goal-card.pops,
		.goal-card.is-highlighted,
		.goal-card.is-returned {
			animation: none;
		}
	}

	/* The bar under it shows its tooltip. */
	.title {
		flex: 1 1 0;
		min-width: 0;
		overflow: hidden;
		color: var(--text-normal);
		line-height: 1.35;
		text-overflow: ellipsis;
		white-space: nowrap;
		pointer-events: none;
	}

	/*
	 * At rest a row says how far along the goal is; under the mouse, with
	 * the keyboard's focus or once tapped, it shows the controls, the boxes
	 * of its fields and the speed. Not with any focus: a menu closing gives
	 * it back to ⋯, which would keep a row open the mouse has left.
	 */
	.goals-tab
		.goal-card:not(:hover, :has(:focus-visible), .is-touched)
		:is(button.step, .speed) {
		display: none;
	}

	/* Keeping its place, so the values never move when it shows. */
	.goals-tab
		.goal-card:not(:hover, :has(:focus-visible), .is-touched)
		.menu-button {
		visibility: hidden;
	}

	/*
	 * A narrow period row has no room for its speed, nor for its unit (its
	 * day's value has none); a narrow row gives the streak's to the controls.
	 */
	@container goal-row (width < 360px) {
		.goal-card:has(.counter-line) .speed,
		.counter-line .unit {
			display: none;
		}

		.goal-card:is(:hover, :has(:focus-visible), .is-touched) .streak {
			display: none;
		}
	}

	.goals-tab .goal-card:not(:hover, :has(:focus-visible), .is-touched) .field {
		border-color: transparent;
		background: none;
		box-shadow: none;
	}

	/*
	 * Themes restyle every button (radius, height, padding), some with
	 * selectors like `.theme-dark button:not(.mod-cta):not(.clickable-icon)`:
	 * the long selector outranks them and the pinned box keeps these round.
	 * Obsidian also gives buttons `corner-shape: var(--button-corner-shape)`,
	 * a squircle that squares off even a 50% radius: its variable is reset.
	 */
	.goals-tab .goal-card .row-icon,
	.goals-tab .goal-card button.step,
	.goals-tab .goal-card .add-suggestion {
		display: grid;
		place-items: center;
		flex-shrink: 0;
		box-sizing: border-box;
		width: 22px;
		min-width: 22px;
		max-width: 22px;
		height: 22px;
		min-height: 22px;
		max-height: 22px;
		padding: 0;
		border: none;
		border-radius: 50%;
		--button-corner-shape: round;
		box-shadow: none;
		background: none;
	}

	.goals-tab .goal-card .row-icon {
		color: var(--goal-color);
		--icon-size: 16px;
	}

	.goals-tab .goal-card.is-neutral:not(.has-entry) .row-icon {
		color: var(--text-faint);
	}

	.goals-tab .goal-card button.row-icon {
		cursor: pointer;
	}

	.goals-tab .goal-card button.row-icon:hover {
		background: var(--background-modifier-hover);
	}

	.goals-tab .goal-card button.step {
		border: 1px solid var(--background-modifier-border);
		background: var(--background-primary);
		color: var(--text-muted);
		--icon-size: 13px;
	}

	.goals-tab .goal-card button.step:hover:enabled {
		background: var(--background-modifier-hover);
		color: var(--text-normal);
	}

	/* The answer written: green for the outcome wanted, red for the other. */
	.goals-tab .goal-card button.answer-button[aria-pressed='true'] {
		border-color: var(--color-red);
		background: var(--color-red);
		color: var(--text-on-accent);
	}

	.goals-tab .goal-card button.answer-button.is-met[aria-pressed='true'] {
		border-color: var(--color-green);
		background: var(--color-green);
	}

	.menu-button {
		all: unset;
		display: inline-flex;
		cursor: pointer;
		color: var(--text-faint);
		border-radius: var(--radius-s);
	}

	.menu-button:hover {
		color: var(--text-normal);
	}

	.menu-button:focus-visible {
		outline: 2px solid var(--interactive-accent);
		outline-offset: 2px;
	}

	.menu-button :global(svg) {
		width: var(--icon-s);
		height: var(--icon-s);
	}

	.values,
	.counter-line {
		display: flex;
		align-items: center;
		flex: none;
		gap: 4px;
		white-space: nowrap;
		/*
		 * Whole pixels: at 1.5 of 13px, the text of a field and the one beside
		 * it round half a pixel apart.
		 */
		--values-line: 20px;
		line-height: var(--values-line);
	}

	.speed {
		color: var(--text-muted);
	}

	.counter-icon {
		display: grid;
		place-items: center;
		color: var(--text-faint);
		--icon-size: 14px;
	}

	/* Behind an even pace: the period's line, its icon included, warns. */
	.counter-line.is-off-pace,
	.counter-line.is-off-pace .counter-icon {
		color: var(--text-warning);
	}

	.values .answer {
		/* Labelled for screen readers; on screen it says it already. */
		--no-tooltip: true;
		color: var(--text-muted);
	}

	.field {
		field-sizing: content;
		min-width: 2ch;
		height: auto;
		padding: 0 4px;
		border-radius: 5px;
		font-size: var(--font-ui-small);
		line-height: var(--values-line);
		text-align: center;
		font-variant-numeric: tabular-nums;
	}

	/* Obsidian makes text inputs full width on mobile. */
	.goal-card .field {
		width: auto;
	}

	.field.is-readonly {
		border: 1px dashed var(--background-modifier-border);
		color: var(--text-muted);
	}

	.unit,
	.at-most {
		color: var(--text-muted);
	}

	/* The streak of a reached goal, before its values. */
	.streak {
		display: inline-flex;
		flex-shrink: 0;
		align-items: center;
		gap: 2px;
		height: 18px;
		padding: 0 6px 0 4px;
		border-radius: 9px;
		background: color-mix(in srgb, var(--color-orange) 22%, transparent);
		color: var(--text-normal);
		font-size: var(--font-ui-smaller);
		font-weight: var(--font-semibold);
		line-height: 1;
		pointer-events: none;
	}

	.streak.stamps {
		animation: goal-streak-stamp 500ms cubic-bezier(0.2, 0.9, 0.3, 1.3) both;
	}

	@keyframes goal-streak-stamp {
		0% {
			scale: 1.8;
			opacity: 0;
		}
		60% {
			scale: 0.92;
			opacity: 1;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.streak.stamps {
			animation: none;
		}
	}

	.flame {
		--icon-size: 12px;
		--icon-stroke: 2.25px;
		display: flex;
		color: var(--color-orange);
	}

	/*
	 * Lucide's crown fills its box edge to edge where the flame leaves about
	 * 2.5px on each side: the crown's pill adds that space around it, so both
	 * look as roomy.
	 */
	.streak.is-record {
		padding-left: 6px;
		gap: 4px;
	}

	.goal-card.is-suggested {
		border: 1.5px dashed var(--interactive-accent);
		background: color-mix(
			in srgb,
			var(--interactive-accent) 5%,
			var(--background-primary)
		);
	}

	.suggested-target {
		margin-inline-start: auto;
		color: var(--text-muted);
	}

	.goals-tab .goal-card .add-suggestion {
		border: 1.5px dashed var(--interactive-accent);
		color: var(--interactive-accent);
		cursor: pointer;
		--icon-size: 14px;
		transition:
			background-color 150ms ease,
			transform 100ms ease;
	}

	.goals-tab .goal-card .add-suggestion:hover {
		border-style: solid;
		background: color-mix(in srgb, var(--interactive-accent) 14%, transparent);
	}

	.goals-tab .goal-card .add-suggestion:active {
		background: color-mix(in srgb, var(--interactive-accent) 26%, transparent);
		transform: scale(0.94);
	}

	.add-suggestion:focus-visible {
		outline: 2px solid var(--interactive-accent);
		outline-offset: 2px;
	}

	@media (prefers-reduced-motion: reduce) {
		.goals-tab .goal-card .add-suggestion {
			transition: none;
		}

		.goals-tab .goal-card .add-suggestion:active {
			transform: none;
		}
	}
</style>
