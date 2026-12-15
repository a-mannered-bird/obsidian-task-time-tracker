<script lang="ts">
	import { Menu } from 'obsidian'
	import { onMount } from 'svelte'
	import { dismissIssues } from './issueActions'
	import {
		chooseTagIcon,
		deleteTags,
		mergeTags,
		renameTag,
		setTagColors,
	} from './tagActions'
	import { ignoreKindLabel, issueKey, type TaskIssue } from 'core/index/issues'
	import {
		describeTagGoals,
		filterTagInfos,
		sortTagInfos,
		tagInfos,
		type TagInfo,
		type TagSortKey,
	} from 'core/manage/tagManager'
	import { exactQuery, exactQueryName } from 'core/manage/exactQuery'
	import { issueLines, tagIssues } from 'core/manage/vaultIssues'
	import { formatHoursMinutes, formatLocalDateTime } from 'core/model/time'
	import { metricColor, metricIcon } from 'core/goals/goalStyle'
	import { tagIcon } from 'core/model/icons'
	import type { TagMapping } from 'core/model/types/tags'
	import { bulkColorChoices, forGoals, tagColor } from 'core/model/chartColors'
	import ColorSwatch from './ColorSwatch.svelte'
	import EmptyTable from './EmptyTable.svelte'
	import { openColorMenu } from 'app/kit/colorMenu'
	import { icon, iconAvailable } from 'app/kit/icon'
	import { searchField } from 'app/kit/searchField.svelte'
	import { instantTooltip } from 'app/kit/tooltip'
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
		/** Show the Tasks tab filtered to the tag. */
		showTasks: (tag: string) => void
		/** The filter, bound so the Goals tab can point at tags with a goal. */
		query: string
		/** Only the rows with issues, also set by the opener. */
		issuesOnly: boolean
	}

	let {
		plugin,
		openToday,
		showTasks,
		query = $bindable(),
		issuesOnly = $bindable(),
	}: Props = $props()

	let infos = $state<TagInfo[] | null>(null)
	// A local mirror of the settings so the rows re-render on change.
	// svelte-ignore state_referenced_locally
	let mappings = $state<TagMapping[]>([...plugin.settings.tagMappings])
	// svelte-ignore state_referenced_locally
	let metricSettings = $state({ ...plugin.settings.metricSettings })
	let issues = $state<Map<string, TaskIssue[]>>(new Map())
	const noTags = $derived(infos?.length === 0)
	const filtering = $derived(query !== '' || issuesOnly)

	function clearFilters() {
		query = ''
		issuesOnly = false
	}
	let busy = $state(false)
	const sort = new TableSort<TagSortKey>('notes', (key) => key === 'tag')
	const selection = new RowSelection()

	const HEADERS: { key: TagSortKey; label: string; numeric?: boolean }[] = [
		{ key: 'tag', label: 'Tag' },
		{ key: 'tasks', label: 'Tasks', numeric: true },
		{ key: 'notes', label: 'Notes', numeric: true },
		{ key: 'lastUsed', label: 'Last used' },
		{ key: 'total', label: 'Total', numeric: true },
	]

	const rows = $derived.by(() => {
		if (infos === null) return null
		const matching = filterTagInfos(infos, query).filter(
			(info) => !issuesOnly || issues.has(info.tag)
		)
		return sortTagInfos(matching, sort.key, sort.ascending)
	})
	const rowTags = $derived(rows?.map((info) => info.tag) ?? [])
	const selected = $derived(selection.selected)
	const allSelected = $derived(selection.allOf(rowTags))
	const someSelected = $derived(selected.length > 0 && !allSelected)
	const singleSelected = $derived(
		selected.length === 1 ? (selected[0] ?? null) : null
	)

	function lastUsedLabel(info: TagInfo): string {
		return info.lastUsed
			? formatLocalDateTime(info.lastUsed).split('T')[0]!
			: '—'
	}

	async function load() {
		await plugin.vaultTasks.ensureBuilt()
		mappings = [...plugin.settings.tagMappings]
		metricSettings = { ...plugin.settings.metricSettings }
		infos = tagInfos(
			plugin.vaultTasks.notes(),
			mappings.map((mapping) => mapping.tag),
			new Date()
		)
		issues = tagIssues(infos, plugin.settings)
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

	function setColor(tags: string[], color: string | null) {
		void runAction(() => setTagColors(plugin, tags, color))
	}

	function openIssueMenu(event: MouseEvent, list: TaskIssue[]) {
		const menu = new Menu()
		for (const issue of list) {
			if (issue.kind !== 'similar-tag') continue
			menu.addItem((item) =>
				item
					.setTitle(`Merge with ${issue.other}…`)
					.setIcon('merge')
					.onClick(
						() =>
							void runAction(() => mergeTags(plugin, [issue.name, issue.other]))
					)
			)
			menu.addItem((item) =>
				item
					.setTitle(`Show ${issue.other}`)
					.setIcon('search')
					.onClick(() => (query = issue.other))
			)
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
		menu.addItem((item) =>
			item
				.setTitle(ignoreKindLabel('similar-tag'))
				.setIcon('bell-off')
				.onClick(
					() => void runAction(() => dismissIssues(plugin, [], 'similar-tag'))
				)
		)
		menu.showAtMouseEvent(event)
	}

	onMount(() => {
		void load()
		const stopRefreshing = refreshWithNotes(plugin, () => void load())
		// A filter on one tag follows its rename, rather than showing nothing.
		const stopFollowing = plugin.onTagsReplaced(({ sources, target }) => {
			const shown = exactQueryName(query)
			if (shown !== null && target !== null && sources.includes(shown))
				query = exactQuery(target)
		})
		return () => {
			stopRefreshing()
			stopFollowing()
		}
	})
</script>

<div class="toolbar">
	<div
		class="search"
		use:searchField={{
			placeholder: 'Filter tags',
			label: 'Filter tags',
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
		<span class="muted">{rows.length} of {infos.length} tags</span>
	{/if}
</div>

{#if !noTags}
	<div class="selection-bar" class:idle={selected.length === 0}>
		{#if selected.length === 0}
			<span class="muted">
				No tag selected. Tick tags to rename, merge, recolor or delete them
				together.
			</span>
		{:else}
			<span>{selected.length} selected</span>
			{#if singleSelected !== null}
				{@const tag = singleSelected}
				<button
					disabled={busy}
					use:instantTooltip={() => [
						'Rename the selected tag on every task line and tag goal',
					]}
					onclick={() => void runAction(() => renameTag(plugin, tag))}
				>
					Rename…
				</button>
			{:else}
				<button
					disabled={busy}
					use:instantTooltip={() => [
						'Merge the selected tags into one: pick the surviving tag, every note is rewritten',
					]}
					onclick={() => void runAction(() => mergeTags(plugin, selected))}
				>
					Merge…
				</button>
			{/if}
			<button
				disabled={busy}
				use:instantTooltip={() => [
					'Give the selected tags the same color (or remove their color)',
				]}
				onclick={(event) =>
					openColorMenu(
						event,
						forGoals(
							bulkColorChoices(selected.map((tag) => tagColor(tag, mappings)))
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
					'Remove the selected tags and their tag goals from every note; asks for confirmation, cannot be undone',
				]}
				onclick={() => void runAction(() => deleteTags(plugin, selected))}
			>
				Delete…
			</button>
			<button
				class="clear"
				use:instantTooltip={() => ['Untick every tag']}
				onclick={() => selection.clear()}
			>
				Clear
			</button>
		{/if}
	</div>
{/if}

{#if rows === null}
	<p class="muted">Scanning vault tags…</p>
{:else if noTags}
	<EmptyTable
		title="No tags yet"
		text="Tags group your tasks and give them an icon and a color. In the Tracker tab, type them before or after a new task's name, like Write report #work, or click the # next to a task."
		action={{ label: "Open today's tracker", run: () => openToday('tracker') }}
	/>
{:else if rows.length === 0}
	<div class="no-results">
		<span class="muted">No tag matches.</span>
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
							aria-label="Select every matching tag"
							checked={allSelected}
							indeterminate={someSelected}
							onchange={() => selection.toggleAll(rowTags)}
						/>
					</th>
					<th class="swatch-cell"></th>
					<th class="icon-cell"></th>
					{#each HEADERS as header (header.key)}
						<th
							class:numeric={header.numeric}
							aria-sort={sort.ariaSort(header.key)}
						>
							<button class="header" onclick={() => sort.set(header.key)}>
								{header.label}
								{#if sort.key === header.key}
									<span aria-hidden="true">{sort.ascending ? '▲' : '▼'}</span>
								{/if}
							</button>
						</th>
					{/each}
					<th>Issues</th>
				</tr>
			</thead>
			<tbody>
				{#each rows as info (info.tag)}
					{@const shown = tagIcon([info.tag], mappings, iconAvailable)}
					<tr>
						<td class="select-cell">
							<input
								type="checkbox"
								aria-label="Select {info.tag}"
								checked={selection.has(info.tag)}
								onclick={(event) =>
									selection.toggle(info.tag, event.shiftKey, rowTags)}
							/>
						</td>
						<td class="swatch-cell">
							<ColorSwatch
								forGoal
								name={info.tag}
								origin={{ own: tagColor(info.tag, mappings) }}
								onpick={(color) => setColor([info.tag], color)}
							/>
						</td>
						<td class="icon-cell">
							<button
								class="item-icon"
								class:unset={!shown}
								style:--icon-color={shown?.color}
								aria-label="Icon of {info.tag}"
								use:instantTooltip={() => [`Icon of ${info.tag}`]}
								disabled={busy}
								onclick={() =>
									void runAction(() => chooseTagIcon(plugin, info.tag))}
							>
								<span class="item-icon-glyph" use:icon={shown?.id ?? 'shapes'}
								></span>
							</button>
						</td>
						<td>
							<button
								class="name"
								class:muted={info.noteCount === 0}
								use:instantTooltip={() => ['Rename…']}
								aria-label="Rename {info.tag}"
								disabled={busy}
								onclick={() =>
									void runAction(() => renameTag(plugin, info.tag))}
							>
								{info.tag}
							</button>
							{#if info.goals.length > 0}
								<span
									class="tag-goal-marker muted"
									role="img"
									aria-label={describeTagGoals(info)}
									use:instantTooltip={() => [describeTagGoals(info)]}
									>{#each info.goals as goal, i (i)}<span
											class="item-icon-glyph"
											style:color={metricColor(goal.metric, metricSettings)}
											use:icon={metricIcon(
												goal.metric,
												metricSettings,
												iconAvailable
											)}
										></span>{/each}</span
								>
							{/if}
						</td>
						<td class="numeric">
							{#if info.taskCount > 0}
								<button
									class="link"
									use:instantTooltip={() => [
										`Show the tasks carrying ${info.tag}`,
									]}
									aria-label="Show the tasks of {info.tag}"
									onclick={() => showTasks(info.tag)}
								>
									{info.taskCount}
								</button>
							{:else}
								0
							{/if}
						</td>
						<td class="numeric">{info.noteCount}</td>
						<td class="nowrap">{lastUsedLabel(info)}</td>
						<td class="numeric">{formatHoursMinutes(info.totalMinutes)}</td>
						<td class="issues-cell">
							{#if issues.has(info.tag)}
								{@const list = issues.get(info.tag) ?? []}
								{@const lines = issueLines(list)}
								<button
									class="issue"
									aria-label={lines.join('. ')}
									use:instantTooltip={() => lines}
									onclick={(event) => openIssueMenu(event, list)}
								>
									<span use:icon={'spell-check'}></span>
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
	</div>
{/if}
