/** Ids of elements with no accessible name for the E2E specs to find, shared with them. */
export const TEST_IDS = {
	/** The outline of the clock a click on the timeline's empty space adds. */
	timelineClickSlot: 'timeline-click-slot',
	/** The timeline's empty space, where clocks are drawn. */
	timelineLanes: 'timeline-lanes',
	/** The same for the planned slots. */
	timelinePlanLane: 'timeline-plan-lane',
	/** The canvas drawing confetti once all goals are reached. */
	confetti: 'confetti',
} as const
