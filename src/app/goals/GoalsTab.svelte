<script lang="ts">
	import { periodRules } from 'app/kit/periodNotes'
	import { Menu, Platform, type TFile } from 'obsidian'
	import { onMount, tick } from 'svelte'
	import { cubicOut } from 'svelte/easing'
	import type { TransitionConfig } from 'svelte/transition'
	import {
		addSuggestedGoals,
		answerCheckGoal,
		chooseGoalBadge,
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
		isUnderWay,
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
		doneBadgeOf,
		goalBarHidden,
		goalStreak,
		latestTarget,
		metricColorOrigin,
		ownGoalBadge,
		stampText,
		tagGoalStreak,
	} from 'core/goals/goalStyle'
	import {
		cardSpeed,
		describeDaySpeed,
		describePeriodSpeed,
		formatShortSpeed,
		speedHistory,
	} from 'core/goals/goalSpeed'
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

	// svelte-ignore state_referenced_locally -- settings apply on a view reload
	const { doneBadge, stampTexts } = plugin.settings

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

	/** The card last tapped, showing its details: touch screens cannot hover. */
	let touched = $state<string | null>(null)

	/**
	 * On the tab's own element: iOS sends no click to the document for a tap
	 * on something that is not a control.
	 */
	function trackTouched(node: HTMLElement) {
		const onClick = ({ target }: MouseEvent) => {
			const card = [...cardElements].find(
				([, element]) => target instanceof Node && element.contains(target)
			)
			touched = card?.[0] ?? null
		}
		node.addEventListener('click', onClick)
		return {
			destroy: () => node.removeEventListener('click', onClick),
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
	const goalBadges = $derived(plugin.liveSettings.current.goalBadges)
	const streakSkips = $derived(
		plugin.liveSettings.current.streakSkipsMissingDays
	)
	const allGoalsLeftOut = $derived(plugin.liveSettings.current.allGoalsLeftOut)

	/** The days in a row the goal was met, for the streak flame. */
	function streak(card: GoalCard): number {
		if (!log || !indexReady) return 0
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

	/** The badge of a done card: its own, else the setting's. */
	function badgeOf(card: GoalCard) {
		const choice = ownGoalBadge(goalBadges, card.key) ?? doneBadge
		const day = formatLocalDate(log?.date ?? now)
		return doneBadgeOf(choice, day, card.id, stampTexts)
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
			groupGoalCards(
				log?.tasks ?? [],
				shown.cards,
				shown.suggestions,
				grouping,
				periodLabel
			),
			shown.tagCards,
			shown.suggestions.filter((s) => s.tag !== null),
			grouping,
			periodLabel
		)
	)
	const groups = $derived(placed.groups)
	const tagGroup = $derived(placed.tagGroup)
	/** By period, tag goals join their period's group. */
	const showsTagGroup = $derived(
		grouping !== 'period' &&
			(!filtering ||
				tagGroup.cards.length > 0 ||
				tagGroup.suggestions.length > 0)
	)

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
	 * gets it back, like a card opened from a tracker bar: their badge or red
	 * ring may have come unseen.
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
				.setTitle('Goal done badge…')
				.setIcon('award')
				.onClick(() => void chooseGoalBadge(plugin, card.key))
		)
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
		{#if log && (suggestions.length || daySuggestions.rejected.length)}
			{@const date = log.date}
			<div class="goals-toolbar" role="toolbar" aria-label="Goal suggestions">
				<span class="toolbar-label">Suggestions:</span>
				{#if suggestions.length}
					<button
						class="mod-cta"
						use:instantTooltip={() => [
							"Add every suggested goal to this day's note, targets only",
							controlHint(plugin, 'acceptSuggestions'),
						]}
						onclick={() => addSuggestions(suggestions)}
					>
						Accept all
					</button>
					<button
						use:instantTooltip={() => [
							'Hide every suggestion for this day; Reset brings them back',
							controlHint(plugin, 'rejectSuggestions'),
						]}
						onclick={() =>
							void rejectGoalSuggestions(plugin, date, suggestions)}
					>
						Reject all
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
						Reset
					</button>
				{/if}
			</div>
		{/if}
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

	<!-- One grid for every list, so each task's cards fill the row after the last. -->
	<section class="cards" aria-label="Goals">
		<!-- First in every grouping, side by side, so adding never means scrolling past the goals. -->
		<div class="new-slot">
			<button
				class="goal-card is-new"
				onclick={() => void setGoalFlow(plugin).then((id) => (added = id))}
			>
				<span class="plus" use:icon={'plus'}></span>
				<span>Add goal</span>
			</button>
		</div>
		<div class="new-slot">
			<button
				class="goal-card is-new"
				onclick={() => void setTagGoalFlow(plugin).then((id) => (added = id))}
			>
				<span class="plus" use:icon={'tags'}></span>
				<span>Add tag goal</span>
			</button>
		</div>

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
				{#each group.suggestions as suggestion (suggestion.id)}
					{@render suggestionCard(suggestion)}
				{/each}
			</div>
		{/each}

		{#if showsTagGroup}
			<h3 class="group-title">{tagGroup.label}</h3>
			<div class="card-list" role="list" aria-label={tagGroup.label}>
				{#each tagGroup.cards as card (card.id)}
					{@render goalCard(card)}
				{/each}
				{#each tagGroup.suggestions as suggestion (suggestion.id)}
					{@render suggestionCard(suggestion)}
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
		class:is-under-way={isUnderWay(card)}
		class:is-at-most={isLimit(card.goal)}
		class:is-highlighted={highlighted === card.id}
		class:is-touched={touched === card.id}
		class:awaits-answer={check !== null && card.dayValue === null}
		class:has-issues={found.length > 0}
		class:is-returned={returned.has(card.id)}
		role="listitem"
		aria-label={cardName(card, periodLabel(card.goal.period))}
		aria-current={highlighted === card.id ? 'true' : undefined}
		onfocusout={(event) => unhighlight(event, card.id)}
		onanimationend={(event) => endPulse(event, card.id)}
		use:flight.arrive={card.id}
		use:registerCard={card.id}
		style:--goal-color={color(card)}
		style:--progress={card.progress}
	>
		<span class="title">{cardTitle(card)}</span>
		<button
			class="menu-button"
			aria-label="Actions for {cardName(card, periodLabel(card.goal.period))}"
			use:icon={'more-horizontal'}
			onclick={(event) => openMenu(event, card)}
		></button>
		<span class="card-issues">
			<IssueButton
				name={cardName(card, periodLabel(card.goal.period))}
				issues={found}
				opens="the goal manager"
				onclick={() => openMetricManager(plugin, goalLabel(card.goal))}
			/>
		</span>
		<div class="ring-row">
			{#if check}
				{@render answerButton(card, false, labels.missed)}
			{:else if card.goal.kind === 'metric'}
				<button
					class="step"
					aria-label="Decrease {cardName(card, periodLabel(card.goal.period))}"
					disabled={!log}
					use:icon={'minus'}
					onclick={() => log && void stepGoal(plugin, log.file, card.key, -1)}
				></button>
			{/if}
			<div
				class="ring-stack"
				class:is-unringed={untargeted}
				class:pops={popped.has(card.id)}
			>
				{#if !untargeted}
					<!-- Labelled by its tooltip's lines, so it shows them once. -->
					<div
						class="ring"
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
						use:instantTooltip={() => [describeRing(card), pace]}
					></div>
				{/if}
				{#if canChangeCardIcon(card)}
					<button
						class="ring-icon"
						aria-label="Icon of {cardName(card, periodLabel(card.goal.period))}"
						use:instantTooltip={() => ['Click to change it']}
						use:icon={cardIconOf(card)}
						onclick={() => void chooseGoalIcon(plugin, card)}
					></button>
				{:else}
					<span
						class="ring-icon"
						role="img"
						aria-label={FIXED_CARD_ICON_HELP}
						use:instantTooltip
						use:icon={cardIconOf(card)}
					></span>
				{/if}
				{#if arc !== null}
					<svg class="pace-arc" viewBox="0 0 54 54" aria-hidden="true">
						<circle
							cx="27"
							cy="27"
							r="18.75"
							pathLength="1"
							stroke-dasharray="{arc} 1"
						/>
					</svg>
				{/if}
			</div>
			{#if check}
				{@render answerButton(card, true, labels.met)}
			{:else if card.goal.kind === 'metric'}
				<button
					class="step"
					aria-label="Increase {cardName(card, periodLabel(card.goal.period))}"
					disabled={!log}
					use:icon={'plus'}
					onclick={() => log && void stepGoal(plugin, log.file, card.key, 1)}
				></button>
			{/if}
		</div>
		<div class="values" class:is-counter={counter !== null}>
			{#if counter}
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
					{@render speedText(card)}
				</span>
				<span class="counter-line counter-day">
					<span
						class="counter-icon"
						role="img"
						aria-label={dayCounterHelp(periodLabel('day'))}
						use:instantTooltip
						use:icon={'sun'}
					></span>
					{@render dayField(card)}
					{#if card.goal.kind === 'metric' && card.goal.unit}
						<span class="unit">{card.goal.unit}</span>
					{/if}
				</span>
			{:else}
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
				{@render speedText(card)}
			{/if}
		</div>
		{#if card.state === 'done'}
			{@const badge = badgeOf(card)}
			{#if badge !== 'none'}
				{@const days = badge === 'flame' ? streak(card) : 0}
				{@const stamp =
					badge === 'stamp' && log
						? stampText(stampTexts, formatLocalDate(log.date), card.id)
						: null}
				<span
					class="badge is-{badge}"
					class:stamps={popped.has(card.id)}
					role="img"
					aria-label={badge === 'flame'
						? `Met ${days} day${days === 1 ? '' : 's'} in a row`
						: (stamp ?? 'Done')}
				>
					{#if badge === 'tick'}<span class="badge-icon" use:icon={'check'}
						></span>{:else if badge === 'trophy'}<span
							class="badge-icon"
							use:icon={'trophy'}
						></span>{:else if badge === 'flame'}<span
							class="flame"
							use:icon={'flame'}
						></span>{days}{:else if badge === 'stamp'}{stamp}{/if}
				</span>
			{/if}
		{/if}
	</div>
{/snippet}

<!-- Results per hour, in place of the unit while the card shows its
     details: a line of its own would make every card of the row taller. -->
{#snippet speedText(card: GoalCard)}
	{@const speed = speedOf(card)}
	{#if speed}
		<span
			class="speed"
			aria-label="Speed of {cardName(card, periodLabel(card.goal.period))}"
			use:instantTooltip={speed.details}
		>
			<span class="speed-icon" aria-hidden="true" use:icon={'gauge'}
			></span>{speed.text}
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
		<span class="title"
			>{suggestionTitle(
				suggestion.tag ?? cardLabel(suggestion),
				suggestion.goal.period,
				period,
				grouping === 'period'
			)}</span
		>
		<button
			class="menu-button"
			aria-label="Dismiss {name} for this day"
			use:icon={'x'}
			onclick={() => dismiss(suggestion)}
		></button>
		<button
			class="add-suggestion"
			aria-label="Add {name} to {isToday ? 'today' : 'this day'}"
			use:icon={'plus'}
			onclick={() => addSuggestions([suggestion])}
		></button>
		<span class="suggested-target">
			{describeSuggestedTarget(suggestion.goal)}
		</span>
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

	.goals-toolbar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--size-4-2);
	}

	.goals-toolbar button:enabled {
		cursor: pointer;
	}

	.toolbar-label {
		color: var(--text-muted);
		font-size: var(--font-ui-small);
		margin-inline-end: var(--size-4-1);
	}

	/* Two columns in the sidebar, more in a wide pane, one below 310px. */
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(150px, 100%), 1fr));
		gap: 10px;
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

	/*
	 * Title, ring and values: three rows shared with the cards beside it, so
	 * a title wrapping on more lines leaves every ring of the row in line.
	 */
	.goal-card {
		position: relative;
		grid-row: span 3;
		display: grid;
		grid-template-rows: subgrid;
		justify-items: center;
		align-items: start;
		gap: 8px;
		min-width: 0;
		padding: 10px 10px 12px;
		border: 1px solid var(--background-modifier-border);
		border-radius: 10px;
		background: var(--background-primary);
		text-align: center;
		font-variant-numeric: tabular-nums;
	}

	/* Done badges, on the card's top-left corner. */
	.badge {
		position: absolute;
		/* Within the panel's 12px inline padding, which clips what passes it. */
		top: -8px;
		left: -8px;
		z-index: 1;
		display: grid;
		place-items: center;
		line-height: 1;
		pointer-events: none;
		rotate: -10deg;
	}

	.badge.stamps {
		animation: goal-badge-stamp 500ms cubic-bezier(0.2, 0.9, 0.3, 1.3) both;
	}

	@keyframes goal-badge-stamp {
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
		.badge.stamps {
			animation: none;
		}
	}

	.badge.is-tick {
		width: 26px;
		height: 26px;
		border: 2px solid var(--background-primary);
		border-radius: 50%;
		background: var(--color-green);
		color: var(--background-primary);
		--icon-size: 15px;
		--icon-stroke: 3px;
	}

	.badge-icon {
		display: flex;
	}

	.badge.is-star {
		top: -10px;
		left: -8px;
		width: 34px;
		height: 34px;
		background: linear-gradient(135deg, #ffe58a, var(--color-yellow) 70%);
		clip-path: polygon(
			50% 0%,
			61% 35%,
			98% 35%,
			68% 57%,
			79% 91%,
			50% 70%,
			21% 91%,
			32% 57%,
			2% 35%,
			39% 35%
		);
	}

	.badge.is-rosette {
		width: 30px;
		height: 30px;
		border-radius: 50%;
		background:
			radial-gradient(circle, var(--color-yellow) 0 52%, transparent 53%),
			repeating-conic-gradient(var(--color-yellow) 0 12deg, #f7dc7c 12deg 24deg);
	}

	.badge.is-rosette::before,
	.badge.is-rosette::after {
		content: '';
		position: absolute;
		top: 22px;
		z-index: -1;
		width: 10px;
		height: 15px;
		background: var(--color-red);
		clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 72%, 0 100%);
	}

	.badge.is-rosette::before {
		left: 4px;
		transform: rotate(18deg);
	}

	.badge.is-rosette::after {
		left: 16px;
		transform: rotate(-18deg);
	}

	.badge.is-stamp {
		top: -8px;
		left: -6px;
		padding: 2px 7px;
		border: 2px solid var(--color-red);
		border-radius: var(--radius-s);
		outline: 1px solid var(--color-red);
		outline-offset: 2px;
		background: var(--background-primary);
		color: var(--color-red);
		font-size: 0.62rem;
		font-weight: 800;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		rotate: -14deg;
		white-space: nowrap;
	}

	.badge.is-trophy {
		width: 32px;
		height: 32px;
		border: 2px solid var(--background-primary);
		border-radius: 50%;
		background: radial-gradient(
			circle at 35% 30%,
			#fff3c2,
			var(--color-yellow) 75%
		);
		color: #854f0b;
		--icon-size: 17px;
		--icon-stroke: 2.25px;
	}

	.badge.is-flame {
		display: flex;
		align-items: center;
		gap: 3px;
		padding: 3px 8px 3px 6px;
		border: 2px solid
			color-mix(in srgb, var(--color-orange) 55%, var(--background-primary));
		border-radius: 999px;
		background: color-mix(
			in srgb,
			var(--color-orange) 18%,
			var(--background-primary)
		);
		color: var(--text-normal);
		font-size: var(--font-ui-smaller);
		font-weight: 700;
		white-space: nowrap;
		rotate: -6deg;
	}

	.flame {
		--icon-size: 14px;
		--icon-stroke: 2.25px;
		display: flex;
		color: var(--color-orange);
	}

	.goal-card.is-done {
		border-color: var(--color-green);
		background: color-mix(
			in srgb,
			var(--color-green) 9%,
			var(--background-primary)
		);
		box-shadow: 0 0 0 3px
			color-mix(in srgb, var(--color-green) 14%, transparent);
	}

	.goal-card.is-over {
		border-color: var(--color-red);
		background: color-mix(
			in srgb,
			var(--color-red) 7%,
			var(--background-primary)
		);
	}

	/* Neither met nor missed: no halo, which is for goals reached. */
	.goal-card.is-under-way {
		border-color: color-mix(
			in srgb,
			var(--color-blue) 60%,
			var(--background-modifier-border)
		);
		background: color-mix(
			in srgb,
			var(--color-blue) 7%,
			var(--background-primary)
		);
	}

	/* Whatever has the focus inside (a field, a stepper, the ⋯ button). */
	.goal-card:focus-within {
		outline: 2px solid var(--interactive-accent);
		outline-offset: 2px;
	}

	/* Opened from a tracker bar, added, or reached while away: pulses draw the eye. */
	.goal-card.is-highlighted,
	.goal-card.is-returned {
		animation: goal-card-highlight 1s ease-out 3;
	}

	/* A solid accent ring that swells out and fades, the card bumping with it. */
	@keyframes goal-card-highlight {
		0% {
			box-shadow: 0 0 0 0
				color-mix(in srgb, var(--interactive-accent) 85%, transparent);
			scale: 1;
		}

		25% {
			scale: 1.04;
		}

		60% {
			scale: 1;
		}

		100% {
			box-shadow: 0 0 0 18px transparent;
			scale: 1;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.goal-card.is-highlighted,
		.goal-card.is-returned {
			animation: none;
		}
	}

	/* Clear of the corner button on both sides, so the text stays centered. */
	.title {
		max-width: 100%;
		padding: 2px 26px 0;
		color: var(--text-muted);
		font-size: var(--font-ui-smaller);
		line-height: 1.35;
		text-wrap: balance;
		overflow-wrap: break-word;
	}

	.menu-button {
		all: unset;
		position: absolute;
		top: 10px;
		right: 10px;
		display: inline-flex;
		cursor: pointer;
		color: var(--text-faint);
		border-radius: var(--radius-s);
	}

	.card-issues {
		position: absolute;
		bottom: 10px;
		right: 9px;
		display: inline-flex;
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

	.ring-row {
		align-self: center;
		display: flex;
		align-items: center;
		gap: 10px;
	}

	/*
	 * `--task-time-tracker-ring` is a registered number (styles.css), so it
	 * transitions: the ring fills or empties itself when the value changes,
	 * and fills up from empty when the card appears.
	 */
	.ring {
		--task-time-tracker-ring: var(--progress);
		--task-time-tracker-ring-track: var(--background-modifier-border);
		display: grid;
		place-items: center;
		flex-shrink: 0;
		width: 54px;
		height: 54px;
		border-radius: 50%;
		background: conic-gradient(
			var(--goal-color) calc(var(--task-time-tracker-ring) * 1turn),
			var(--task-time-tracker-ring-track) 0
		);
		transition: --task-time-tracker-ring 700ms cubic-bezier(0.2, 0.8, 0.2, 1);
	}

	/*
	 * The used part of an "at most" ring is a pale red, short of the full red
	 * of a limit broken, and paler than any goal color it borders.
	 */
	.goal-card.is-at-most .ring {
		--task-time-tracker-ring-track: color-mix(
			in srgb,
			var(--color-red) 35%,
			var(--background-modifier-border)
		);
	}

	/*
	 * A full ring's track in its own color: at fractional zoom levels the
	 * gradient's seam at the top shows a hairline of the track otherwise.
	 */
	.goal-card .ring.is-full {
		--task-time-tracker-ring-track: var(--goal-color);
	}

	/* An "at most" ring shows the limit left: it starts full and empties. */
	@starting-style {
		.ring {
			--task-time-tracker-ring: 0;
		}

		.goal-card.is-at-most .ring {
			--task-time-tracker-ring: 1;
		}
	}

	.goal-card.is-over .ring {
		background: var(--color-red);
	}

	/*
	 * A count of days: one segment per day to answer, gaps between them.
	 * Each gap is centered on a segment's end, where the fill stops: a gap
	 * starting right there left the fill's antialiased edge on the next
	 * segment, a pixel of color on an empty one (seen on mobile).
	 */
	.ring.is-segmented {
		mask: repeating-conic-gradient(
			from 2deg,
			#000 0 calc(1turn / var(--segments) - 4deg),
			transparent 0 calc(1turn / var(--segments))
		);
	}

	/*
	 * Where an even pace would be: a thin arc just inside the ring, over the
	 * icon's disc. Clicks go through it to the icon.
	 */
	.pace-arc {
		width: 54px;
		height: 54px;
		pointer-events: none;
		rotate: -90deg;
		/* Positioned, to paint above the positioned icon. */
		position: relative;
	}

	.pace-arc circle {
		fill: none;
		stroke: var(--text-faint);
		stroke-width: 1.5;
		stroke-linecap: round;
	}

	/*
	 * A period total's fill in two tones: the earlier days' part muted, the
	 * note's day in the goal's color. min() keeps the muted part inside the
	 * fill while it grows from empty.
	 */
	.ring.has-earlier {
		background: conic-gradient(
			color-mix(in srgb, var(--goal-color) 45%, var(--background-primary))
				calc(min(var(--earlier), var(--task-time-tracker-ring)) * 1turn),
			var(--goal-color) 0 calc(var(--task-time-tracker-ring) * 1turn),
			var(--task-time-tracker-ring-track) 0
		);
	}

	/* A limit's ring: what the note's day used up, faint, past what is left. */
	.ring.has-spent {
		background: conic-gradient(
			var(--goal-color) calc(var(--task-time-tracker-ring) * 1turn),
			color-mix(in srgb, var(--goal-color) 35%, var(--background-primary)) 0
				calc((var(--task-time-tracker-ring) + var(--spent)) * 1turn),
			var(--task-time-tracker-ring-track) 0
		);
	}

	.values.is-counter {
		flex-direction: column;
		gap: 2px;
	}

	/* As the counter's lines: a faint icon and a value. */
	.speed {
		display: flex;
		align-items: center;
		gap: 3px;
		white-space: nowrap;
		color: var(--text-muted);
	}

	.speed-icon {
		display: grid;
		place-items: center;
		color: var(--text-faint);
		--icon-size: 14px;
	}

	.counter-line {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		align-items: center;
		gap: 4px;
	}

	.counter-icon {
		display: grid;
		place-items: center;
		color: var(--text-faint);
		--icon-size: 14px;
	}

	.period-total {
		white-space: nowrap;
	}

	/* Behind an even pace: the period's line, its icon included, warns. */
	.counter-line.is-off-pace,
	.counter-line.is-off-pace .counter-icon {
		color: var(--text-warning);
	}

	/* The icon is a button laid over the ring, which stays a plain image. */
	.ring-stack {
		display: grid;
		place-items: center;
		flex-shrink: 0;
	}

	.ring-stack > * {
		grid-area: 1 / 1;
	}

	/* Without its ring, the icon keeps the ring's place: cards stay aligned. */
	.ring-stack.is-unringed {
		width: 54px;
		height: 54px;
	}

	/* Pinned against theme button styles, as the step buttons below are. */
	.goal-card .ring-stack .ring-icon {
		display: grid;
		place-items: center;
		box-sizing: border-box;
		width: 42px;
		min-width: 42px;
		max-width: 42px;
		height: 42px;
		min-height: 42px;
		max-height: 42px;
		padding: 0;
		border: none;
		border-radius: 50%;
		--button-corner-shape: round;
		box-shadow: none;
		background: var(--background-primary);
		color: var(--goal-color);
		/*
		 * Positioned, to paint above the ring: a segmented ring's mask makes
		 * it a stacking context, painted over the unpositioned icon.
		 */
		position: relative;
	}

	.goal-card .ring-stack button.ring-icon {
		cursor: pointer;
	}

	.goal-card .ring-stack .ring-icon :global(svg) {
		width: 22px;
		height: 22px;
	}

	/*
	 * An opaque gray rather than the translucent hover color, so neither the
	 * filled ring nor a done card's green tints it.
	 */
	.goal-card .ring-stack button.ring-icon:hover {
		background: color-mix(
			in srgb,
			var(--text-normal) 15%,
			var(--background-primary)
		);
	}

	.goal-card.is-done .ring-stack .ring-icon:not(button:hover) {
		background: color-mix(
			in srgb,
			var(--color-green) 9%,
			var(--background-primary)
		);
	}

	.goal-card.is-under-way .ring-stack .ring-icon:not(button:hover) {
		background: color-mix(
			in srgb,
			var(--color-blue) 7%,
			var(--background-primary)
		);
	}

	.ring-stack.pops {
		animation: goal-ring-pop 600ms ease-out 1;
	}

	@keyframes goal-ring-pop {
		40% {
			transform: scale(1.12);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.ring {
			transition: none;
		}

		.ring-stack.pops {
			animation: none;
		}
	}

	/*
	 * Themes restyle every button (radius, height, padding), some with
	 * selectors like `.theme-dark button:not(.mod-cta):not(.clickable-icon)`:
	 * the long selector outranks them and the pinned box keeps these round.
	 * Obsidian also gives buttons `corner-shape: var(--button-corner-shape)`,
	 * a squircle that squares off even a 50% radius: its variable is reset.
	 */
	.goal-card .ring-row button.step {
		display: grid;
		place-items: center;
		flex-shrink: 0;
		box-sizing: border-box;
		width: 24px;
		min-width: 24px;
		max-width: 24px;
		height: 24px;
		min-height: 24px;
		max-height: 24px;
		aspect-ratio: 1;
		padding: 0;
		border: 1px solid var(--background-modifier-border);
		border-radius: 50%;
		--button-corner-shape: round;
		background: var(--background-primary);
		box-shadow: none;
		color: var(--text-muted);
	}

	.goal-card .ring-row button.step :global(svg) {
		width: 14px;
		height: 14px;
	}

	.goal-card .ring-row button.step:hover:enabled {
		background: var(--background-modifier-hover);
		color: var(--text-normal);
	}

	/* The answer written: green for the outcome wanted, red for the other. */
	.goal-card .ring-row button.answer-button[aria-pressed='true'] {
		border-color: var(--color-red);
		background: var(--color-red);
		color: var(--text-on-accent);
	}

	.goal-card .ring-row button.answer-button.is-met[aria-pressed='true'] {
		border-color: var(--color-green);
		background: var(--color-green);
	}

	.values .answer {
		/* Labelled for screen readers; on screen it says it already. */
		--no-tooltip: true;
		padding: 2px 0;
		color: var(--text-muted);
	}

	.values {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		align-items: center;
		gap: 4px;
		font-size: var(--font-ui-small);
	}

	/* Clear of the warning in the corner; on both sides, to stay centered. */
	.goal-card.has-issues .values {
		box-sizing: border-box;
		max-width: 100%;
		padding-inline: 22px;
	}

	.goal-card.has-issues .unit {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.field {
		field-sizing: content;
		min-width: 2ch;
		height: auto;
		padding: 0 4px;
		border-radius: 5px;
		font-size: var(--font-ui-small);
		line-height: 1.5;
		text-align: center;
		font-variant-numeric: tabular-nums;
	}

	/* Obsidian makes text inputs full width on mobile. */
	.values .field {
		width: auto;
	}

	.field.is-readonly {
		border: 1px dashed var(--background-modifier-border);
		color: var(--text-muted);
	}

	/*
	 * At rest a card says how far along its goal is. Its details (the speed,
	 * the note's day of a period, the fields' boxes) show under the mouse, with
	 * the keyboard's focus, or once tapped; so do − and +, which touch screens
	 * always show. Nothing here changes the card's height.
	 */
	:global(body:not(.is-mobile))
		.goal-card:not(.is-suggested, :hover, :has(:focus-visible)),
	:global(body.is-mobile)
		.goal-card:not(.is-suggested, .is-touched, :has(:focus-visible)) {
		.speed,
		.counter-icon {
			display: none;
		}

		/* Kept in place, and in the keyboard's way; a tap goes to the card. */
		.counter-day {
			opacity: 0;
			pointer-events: none;
		}

		.values .field {
			padding-inline: 0;
			border-color: transparent;
			background: transparent;
			box-shadow: none;
		}

		.unit:has(+ .speed) {
			display: inline;
		}
	}

	/* The speed takes the place of the unit, which its tooltip tells. */
	.unit:has(+ .speed) {
		display: none;
	}

	.counter-day {
		transition: opacity 120ms;
	}

	:global(body:not(.is-mobile))
		.goal-card:not(.is-suggested, .awaits-answer, :hover, :has(:focus-visible))
		.ring-row
		.step {
		opacity: 0;
	}

	.unit,
	.at-most {
		color: var(--text-muted);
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
		color: var(--text-muted);
		font-size: var(--font-ui-small);
	}

	/* Unset: Obsidian's button styles (size, squircle corners) do not apply. */
	.add-suggestion {
		all: unset;
		box-sizing: border-box;
		align-self: center;
		display: grid;
		place-items: center;
		width: 54px;
		height: 54px;
		border: 1.5px dashed var(--interactive-accent);
		border-radius: 50%;
		color: var(--interactive-accent);
		cursor: pointer;
		transition:
			background-color 150ms ease,
			border-color 150ms ease,
			transform 100ms ease;
	}

	.add-suggestion:hover {
		border-style: solid;
		background: color-mix(in srgb, var(--interactive-accent) 14%, transparent);
	}

	.add-suggestion:active {
		background: color-mix(in srgb, var(--interactive-accent) 26%, transparent);
		transform: scale(0.94);
	}

	.add-suggestion:focus-visible {
		outline: 2px solid var(--interactive-accent);
		outline-offset: 2px;
	}

	@media (prefers-reduced-motion: reduce) {
		.add-suggestion {
			transition: none;
		}

		.add-suggestion:active {
			transform: none;
		}
	}

	.new-slot {
		grid-row: span 3;
		display: grid;
	}

	.goal-card.is-new {
		all: unset;
		box-sizing: border-box;
		display: grid;
		justify-items: center;
		align-content: center;
		gap: 8px;
		min-height: 150px;
		padding: 10px;
		border: 1.5px dashed var(--text-faint);
		border-radius: 10px;
		color: var(--text-muted);
		font-size: var(--font-ui-small);
		cursor: pointer;
	}

	.goal-card.is-new:hover {
		color: var(--text-normal);
		border-color: var(--text-muted);
	}

	.goal-card.is-new:focus-visible {
		outline: 2px solid var(--interactive-accent);
		outline-offset: 2px;
	}

	.plus {
		display: grid;
		place-items: center;
		width: 54px;
		height: 54px;
		border: 1.5px dashed var(--text-faint);
		border-radius: 50%;
		color: var(--text-faint);
	}
</style>
