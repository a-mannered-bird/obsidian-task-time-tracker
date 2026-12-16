import { intervalMinutes } from 'core/model/intervals'
import { formatTimeOfDay, type TimelineBlock } from 'core/tracking/timeline'
import type { DayPlanner } from './dayPlanner.svelte'
import type { LaneKind } from './laneKind'

/**
 * The plan's lane while Plan my day or Replan proposes slots: moving and
 * resizing them changes the proposal, and nothing writes to the note.
 */
export function proposalLane(plan: LaneKind, planner: DayPlanner): LaneKind {
	const isProposed = (block: TimelineBlock) => planner.isProposed(block.id)
	return {
		...plan,
		idOf: (_taskName, _start, id) => id,
		labelOf: (block) =>
			isProposed(block)
				? `Proposed: ${block.key.taskName}, ${formatTimeOfDay(block.start)} to ${formatTimeOfDay(block.end)}`
				: plan.labelOf(block),
		progressOf: (block) =>
			isProposed(block)
				? {
						slot: block,
						minutes: intervalMinutes(block),
						filledMinutes: 0,
						done: false,
					}
				: plan.progressOf(block),
		isProposed,
		isEditable: (block) => planner.candidate(block.id) !== null,
		emptyHint: null,
		// False: there is no written note to wait for.
		retime: (_key, { start, end }, id) => {
			if (end) planner.place(id, { start, end })
			return Promise.resolve(false)
		},
		add: null,
		copy: null,
		actions: (block) =>
			isProposed(block)
				? [
						{
							title:
								planner.candidate(block.id)?.kind === 'slot'
									? 'Keep where it was'
									: 'Remove from the plan',
							icon: 'x',
							run: () => planner.select(block.id, false),
						},
					]
				: [],
	}
}
