<script lang="ts">
	import { Menu } from 'obsidian'
	import { onMount } from 'svelte'
	import { dismissIssues } from './issueActions'
	import {
		changeMetricUnit,
		chooseMetricIcon,
		deleteMetrics,
		mergeMetrics,
		renameMetric,
		updateMetricSettings,
	} from './metricActions'
	import { TIME_GOAL_LABEL } from 'core/goals/goalCards'
	import { TOTAL_SHOWS_HELP } from 'core/goals/newGoal'
	import {
		metricColorOrigin,
		metricColor,
		metricIcon,
		hasFixedIcon,
		FIXED_ICON_HELP,
		metricRuleOf,
		type MetricSettings,
	} from 'core/goals/goalStyle'
	import {
		ignoreKindLabel,
		issueKey,
		type IssueKind,
		type TaskIssue,
	} from 'core/index/issues'
	import {
		describeMetricPeriods,
		describeMetricTags,
		describeMetricTotal,
		isCheckMetric,
		filterMetricInfos,
		metricInfos,
		sortMetricInfos,
		totalShowsOptions,
		type MetricInfo,
		type MetricSortKey,
		type NamedMetricInfo,
		type TotalShowsOption,
	} from 'core/manage/metricManager'
	import { issueLines, metricIssues } from 'core/manage/vaultIssues'
	import { metricQuery } from 'core/manage/goalQuery'
	import { bulkColorChoices, forGoals } from 'core/model/chartColors'
	import ColorSwatch from './ColorSwatch.svelte'
	import EmptyTable from './EmptyTable.svelte'
	import { openColorMenu } from 'app/kit/colorMenu'
	import { icon, iconAvailable } from 'app/kit/icon'
	import { searchField } from 'app/kit/searchField.svelte'
	import { instantTooltip } from 'app/kit/tooltip'
	import type { IconName } from 'obsidian'
	import type { DailyViewTab } from 'core/tracking/dailyViewTabs'
	import type TaskTimeTracker from 'main'
	import {
		refreshWithNotes,
		RowSelection,
		TableSort,
	} from './managerTable.svelte'

	type Props = {
		plugin: TaskTimeTracker
		/** Leave for today's note on a tab of the daily view. */
		openToday: (tab: DailyViewTab) => void
		/** Show the Tasks tab with this filter. */
		showTasks: (query: string) => void
		/** Show the Tags tab with this filter. */
		showTags: (query: string) => void
		/** The filter, bound so an opener can point at one metric. */
		query: string
		/** Only the rows with issues, also set by the opener. */
		issuesOnly: boolean
	}

	let {
		plugin,
		openToday,
		showTasks,
		showTags,
		query = $bindable(),
		issuesOnly = $bindable(),
	}: Props = $props()

	let infos = $state<MetricInfo[] | null>(null)
	// A local mirror of the settings so the rows re-render on change.
	// svelte-ignore state_referenced_locally
	let settings = $state<MetricSettings>({ ...plugin.settings.metricSettings })
	let issues = $state<Map<string, TaskIssue[]>>(new Map())
	/** The time goals' row is always there. */
	const onlyTimeGoals = $derived(
		infos?.every((info) => info.kind === 'time') ?? false
	)
	const filtering = $derived(query !== '' || issuesOnly)

	function clearFilters() {
		query = ''
		issuesOnly = false
	}
	let busy = $state(false)
	const sort = new TableSort<MetricSortKey>('tasks', (key) => key === 'metric')
	const selection = new RowSelection()

	type Header = { key: MetricSortKey; label: string; numeric?: boolean }
	const TIME_GOALS_HELP = [
		'All the goals on time spent, like 2h of reading or less than 1h of email, whatever the task.',
		'They are built in: you can change their color, but not their icon for tasks, and not rename, merge or delete them.',
	]
	const YES_NO_TOTAL_HELP =
		'A yes/no goal counts its yes answers out of its goal lines. Two answers on one day combine as yes if either says yes.'
	const NAME_HEADER: Header = { key: 'metric', label: 'Goal' }
	const COUNT_HEADERS: Header[] = [
		{ key: 'tasks', label: 'Tasks', numeric: true },
		{ key: 'total', label: 'Total', numeric: true },
	]

	const ISSUE_ICON: Partial<Record<IssueKind, IconName>> = {
		'similar-metric': 'spell-check',
		'metric-units': 'ruler',
		'metric-kinds': 'circle-check',
	}

	const rows = $derived.by(() => {
		if (infos === null) return null
		const matching = filterMetricInfos(infos, query).filter(
			(info) => !issuesOnly || issues.has(info.metric)
		)
		return sortMetricInfos(matching, sort.key, sort.ascending)
	})
	// The time row takes no action, so it is never selected.
	const selectable = $derived(
		rows?.filter((info) => info.kind === 'metric').map((info) => info.metric) ??
			[]
	)
	const selected = $derived(selection.selected)
	const allSelected = $derived(selection.allOf(selectable))
	const someSelected = $derived(selected.length > 0 && !allSelected)
	const singleSelected = $derived(
		selected.length === 1 ? (selected[0] ?? null) : null
	)

	function isShown(info: NamedMetricInfo, option: TotalShowsOption): boolean {
		return option.rule === (settings[info.metric]?.rule ?? null)
	}

	function shownOption(info: NamedMetricInfo): TotalShowsOption | undefined {
		return totalShowsOptions(info).find((option) => isShown(info, option))
	}

	async function load() {
		await plugin.vaultTasks.ensureBuilt()
		settings = { ...plugin.settings.metricSettings }
		infos = metricInfos(
			plugin.vaultTasks.notes(),
			Object.keys(settings).filter((name) => name !== TIME_GOAL_LABEL),
			metricRuleOf(settings)
		)
		issues = metricIssues(infos, plugin.settings)
	}

	/** Run an operation, then refresh from the settings and the index. */
	async function runAction(action: () => Promise<unknown>) {
		busy = true
		try {
			await action()
		} finally {
			busy = false
			selection.clear()
			await load()
		}
	}

	function setColor(metrics: string[], color: string | null) {
		void runAction(() =>
			updateMetricSettings(plugin, metrics, { color: color ?? undefined })
		)
	}

	/** A menu, not a select: a select's closed label repeats its option's text. */
	function openTotalShowsMenu(
		event: MouseEvent & { currentTarget: HTMLElement },
		info: NamedMetricInfo
	) {
		const menu = new Menu()
		for (const option of totalShowsOptions(info)) {
			menu.addItem((item) =>
				item
					.setTitle(option.preview)
					.setChecked(isShown(info, option))
					.onClick(
						() =>
							void runAction(() =>
								updateMetricSettings(plugin, [info.metric], {
									rule: option.rule ?? undefined,
								})
							)
					)
			)
		}
		const button = event.currentTarget
		const rect = button.getBoundingClientRect()
		menu.showAtPosition({ x: rect.left, y: rect.bottom }, button.ownerDocument)
	}

	function openIssueMenu(event: MouseEvent, metric: string, list: TaskIssue[]) {
		const menu = new Menu()
		for (const issue of list) {
			if (issue.kind === 'similar-metric') {
				menu.addItem((item) =>
					item
						.setTitle(`Merge with ${issue.other}…`)
						.setIcon('merge')
						.onClick(
							() =>
								void runAction(() =>
									mergeMetrics(plugin, [issue.name, issue.other])
								)
						)
				)
				menu.addItem((item) =>
					item
						.setTitle(`Show ${issue.other}`)
						.setIcon('search')
						.onClick(() => (query = issue.other))
				)
			} else if (issue.kind === 'metric-kinds') {
				menu.addItem((item) =>
					item
						.setTitle(`Show the tasks with a "${metric}" goal`)
						.setIcon('search')
						.onClick(() => showTasks(metricQuery(metric)))
				)
			} else if (issue.kind === 'metric-units') {
				menu.addItem((item) =>
					item
						.setTitle(`Use one unit for every "${metric}" goal…`)
						.setIcon('ruler')
						.onClick(
							() => void runAction(() => changeMetricUnit(plugin, metric))
						)
				)
				menu.addItem((item) =>
					item
						.setTitle(`Show the tasks with a "${metric}" goal`)
						.setIcon('search')
						.onClick(() => showTasks(metricQuery(metric)))
				)
			}
		}
		menu.addSeparator()
		menu.addItem((item) =>
			item
				.setTitle(
					list.length === 1 ? 'Ignore this warning' : 'Ignore these warnings'
				)
				.setIcon('bell-off')
				.onClick(
					() => void runAction(() => dismissIssues(plugin, list.map(issueKey)))
				)
		)
		for (const kind of new Set(list.map((issue) => issue.kind))) {
			menu.addItem((item) =>
				item
					.setTitle(ignoreKindLabel(kind))
					.setIcon('bell-off')
					.onClick(() => void runAction(() => dismissIssues(plugin, [], kind)))
			)
		}
		menu.showAtMouseEvent(event)
	}

	onMount(() => {
		void load()
		return refreshWithNotes(plugin, () => void load())
	})
</script>

<div class="toolbar">
	<div
		class="search"
		use:searchField={{
			placeholder: 'Filter goals',
			label: 'Filter goals',
			get: () => query,
			set: (value) => (query = value),
		}}
	></div>
	<button
		class="facet"
		aria-pressed={issuesOnly}
		onclick={() => (issuesOnly = !issuesOnly)}
	>
		<span use:icon={'triangle-alert'}></span>
		Issues only
	</button>
	{#if rows !== null && infos !== null && rows.length !== infos.length}
		<span class="muted">{rows.length} of {infos.length} goals</span>
	{/if}
</div>

{#if !onlyTimeGoals}
	<div class="selection-bar" class:idle={selected.length === 0}>
		{#if selected.length === 0}
			<span class="muted">
				No goal selected. Tick goals to rename, merge, recolor or delete them
				together.
			</span>
		{:else}
			<span>{selected.length} selected</span>
			{#if singleSelected !== null}
				{@const metric = singleSelected}
				<button
					disabled={busy}
					use:instantTooltip={() => [
						'Rename the selected goal on every goal line',
					]}
					onclick={() => void runAction(() => renameMetric(plugin, metric))}
				>
					Rename…
				</button>
				<button
					disabled={busy}
					use:instantTooltip={() => [
						"Change the unit written on the selected goal's lines; values are not converted",
					]}
					onclick={() => void runAction(() => changeMetricUnit(plugin, metric))}
				>
					Change unit…
				</button>
			{:else}
				<button
					disabled={busy}
					use:instantTooltip={() => [
						'Merge the selected goals into one: pick the surviving goal, every note is rewritten',
					]}
					onclick={() => void runAction(() => mergeMetrics(plugin, selected))}
				>
					Merge…
				</button>
			{/if}
			<button
				disabled={busy}
				use:instantTooltip={() => [
					'Give the selected goals the same color (or remove their color)',
				]}
				onclick={(event) =>
					openColorMenu(
						event,
						forGoals(
							bulkColorChoices(
								selected.map((metric) => settings[metric]?.color)
							)
						),
						(color) => setColor(selected, color)
					)}
			>
				Color…
			</button>
			<button
				class="mod-warning"
				disabled={busy}
				use:instantTooltip={() => [
					'Delete every line of the selected goals and their settings; asks for confirmation, cannot be undone',
				]}
				onclick={() => void runAction(() => deleteMetrics(plugin, selected))}
			>
				Delete…
			</button>
			<button
				class="clear"
				use:instantTooltip={() => ['Untick every goal']}
				onclick={() => selection.clear()}
			>
				Clear
			</button>
		{/if}
	</div>
{/if}

{#snippet sortHeader(header: Header)}
	<th class:numeric={header.numeric} aria-sort={sort.ariaSort(header.key)}>
		<button class="header" onclick={() => sort.set(header.key)}>
			{header.label}
			{#if sort.key === header.key}
				<span aria-hidden="true">{sort.ascending ? '▲' : '▼'}</span>
			{/if}
		</button>
	</th>
{/snippet}

{#if rows === null}
	<p class="muted">Scanning vault goals…</p>
{:else if rows.length === 0 && !onlyTimeGoals}
	<div class="no-results">
		<span class="muted">No goal matches.</span>
		{#if filtering}
			<button onclick={clearFilters}>Clear filters</button>
		{/if}
	</div>
{:else}
	<div class="table-wrapper">
		<table>
			<thead>
				<tr>
					<th class="select-cell">
						<input
							type="checkbox"
							aria-label="Select every matching goal"
							checked={allSelected}
							indeterminate={someSelected}
							onchange={() => selection.toggleAll(selectable)}
						/>
					</th>
					<th class="swatch-cell"></th>
					<th class="icon-cell"></th>
					{@render sortHeader(NAME_HEADER)}
					<th>Unit</th>
					<th>
						<span
							class="task-time-tracker-has-tooltip"
							use:instantTooltip={() => TOTAL_SHOWS_HELP}>Total shows</span
						>
					</th>
					{#each COUNT_HEADERS as header (header.key)}
						{@render sortHeader(header)}
					{/each}
					<th>Issues</th>
				</tr>
			</thead>
			<tbody>
				{#each rows as info (info.metric)}
					{@const own = settings[info.metric]}
					{@const isTime = info.kind === 'time'}
					{@const label = isTime ? 'Time goals' : info.metric}
					{@const periods = describeMetricPeriods(info)}
					{@const total = describeMetricTotal(info)}
					<tr>
						<td class="select-cell">
							{#if !isTime}
								<input
									type="checkbox"
									aria-label="Select {label}"
									checked={selection.has(info.metric)}
									onclick={(event) =>
										selection.toggle(info.metric, event.shiftKey, selectable)}
								/>
							{/if}
						</td>
						<td class="swatch-cell">
							<ColorSwatch
								forGoal
								name={label}
								origin={metricColorOrigin(info.metric, settings)}
								onpick={(color) => setColor([info.metric], color)}
							/>
						</td>
						<td class="icon-cell">
							{#if hasFixedIcon(info.metric)}
								<span
									class="item-icon"
									style:--icon-color={metricColor(info.metric, settings)}
									role="img"
									aria-label={FIXED_ICON_HELP}
									use:instantTooltip
								>
									<span
										class="item-icon-glyph"
										use:icon={metricIcon(info.metric, settings, iconAvailable)}
									></span>
								</span>
							{:else}
								<button
									class="item-icon"
									style:--icon-color={metricColor(info.metric, settings)}
									aria-label="Icon of {label}"
									use:instantTooltip={() => [`Icon of ${label}`]}
									disabled={busy}
									onclick={() =>
										void runAction(() => chooseMetricIcon(plugin, info.metric))}
								>
									<span
										class="item-icon-glyph"
										use:icon={metricIcon(info.metric, settings, iconAvailable)}
									></span>
								</button>
							{/if}
						</td>
						<td class="nowrap">
							{#if info.kind === 'time'}
								<span
									class="muted task-time-tracker-has-tooltip"
									use:instantTooltip={() => TIME_GOALS_HELP}>{label}</span
								>
							{:else}
								<button
									class="name"
									class:muted={info.noteCount === 0}
									use:instantTooltip={() => ['Rename…']}
									aria-label="Rename {info.metric}"
									disabled={busy}
									onclick={() =>
										void runAction(() => renameMetric(plugin, info.metric))}
								>
									{info.metric}
								</button>
							{/if}
							{#if periods}
								<span
									class="muted periods task-time-tracker-has-tooltip"
									use:instantTooltip={() => [
										'Periods its goals are set for. Rename, merge, delete and Change unit act on all of them.',
									]}>{periods}</span
								>
							{/if}
						</td>
						<td class="nowrap">
							{#if info.kind === 'time'}
								<span class="muted">h, m</span>
							{:else if isCheckMetric(info)}
								<span class="muted">yes/no</span>
							{:else if info.noteCount > 0}
								<button
									class="name"
									use:instantTooltip={() => ['Change unit…']}
									aria-label="Change unit of {info.metric}"
									disabled={busy}
									onclick={() =>
										void runAction(() => changeMetricUnit(plugin, info.metric))}
								>
									{info.unit || '—'}
								</button>
							{:else}
								<span class="muted">—</span>
							{/if}
						</td>
						<td>
							{#if info.kind === 'time'}
								<span class="muted">—</span>
							{:else if isCheckMetric(info)}
								<span
									class="muted task-time-tracker-has-tooltip"
									use:instantTooltip={() => [YES_NO_TOTAL_HELP]}>Yes count</span
								>
							{:else}
								{@const shown = shownOption(info)}
								<button
									class="dropdown rule"
									aria-haspopup="menu"
									aria-label="What the total of {info.metric} shows: {shown?.label}"
									disabled={busy}
									onclick={(event) => openTotalShowsMenu(event, info)}
								>
									{shown?.label}
								</button>
							{/if}
						</td>
						<td class="numeric nowrap">
							{#if info.tags.length > 0}
								<button
									class="link tag-goals"
									use:instantTooltip={() => [describeMetricTags(info)]}
									aria-label="Show the tags of {label}"
									onclick={() => showTags(metricQuery(info.metric))}
								>
									<span use:icon={'tag'}></span>{info.tags.length}
								</button>
								<span class="muted">·</span>
							{/if}
							{#if info.taskCount > 0}
								<button
									class="link"
									use:instantTooltip={() => [
										isTime
											? 'Show the tasks with a time goal'
											: `Show the tasks with a "${info.metric}" goal`,
									]}
									aria-label="Show the tasks of {label}"
									onclick={() => showTasks(metricQuery(info.metric))}
								>
									{info.taskCount}
								</button>
							{:else}
								0
							{/if}
						</td>
						<td class="numeric">
							{#if total.title}
								<!-- Keyed: the tooltip takes its label from the text once. -->
								{#key total.text}
									<span
										class="task-time-tracker-has-tooltip"
										use:instantTooltip={() => [total.title]}>{total.text}*</span
									>
								{/key}
							{:else}
								{total.text}
							{/if}
						</td>
						<td class="issues-cell">
							{#if issues.has(info.metric)}
								{@const list = issues.get(info.metric) ?? []}
								{@const lines = issueLines(list)}
								{@const kind = list[0]!.kind}
								<button
									class="issue"
									aria-label={lines.join('\n')}
									use:instantTooltip={() => lines}
									onclick={(event) => openIssueMenu(event, info.metric, list)}
								>
									<span use:icon={ISSUE_ICON[kind] ?? 'triangle-alert'}></span>
									{#if list.length > 1}<span class="count">{list.length}</span
										>{/if}
								</button>
							{:else}
								<span class="no-issue" role="img" aria-label="No issues">—</span
								>
							{/if}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
		{#if onlyTimeGoals}
			<EmptyTable
				title="No custom goals yet"
				text="Give a task a target to reach, such as 5 km or 20 pages. Time goals are built in."
				action={{ label: "Open today's goals", run: () => openToday('goals') }}
			/>
		{/if}
	</div>
{/if}

<style>
	.periods {
		margin-inline-start: var(--size-4-2);
		font-size: var(--font-ui-smaller);
	}
</style>
