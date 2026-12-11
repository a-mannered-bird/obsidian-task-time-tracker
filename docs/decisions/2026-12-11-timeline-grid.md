# Timeline grid

Decided on 2026-12-11. Built in [Phase 38: Timeline grid](../../PLAN.md#phase-38-timeline-grid).

The timeline drew one faint line per hour and nothing else. Zoomed in (up to 600 px an hour), a view could hold no line and no label at all, and an empty stretch read as a blank page rather than as a calendar. Builds on [Timeline tab](2026-11-11-timeline-tab.md).

- **Lines get finer with the zoom:** hours, half hours, quarters, 5 minutes: the finest step whose lines stay at least 20 px apart. Labels go on the hours, half hours or quarters, the finest at least 48 px apart. Hours are solid with a tick into the labels, half hours dashed, the rest dotted. The lines follow the zoom rather than the snap step: at the closest zoom the snap is one minute, 10 px apart, which reads as a texture.
- **The label above the view stays pinned** under the toolbar until the next label pushes it away (CSS `position: sticky` in a band from each label to the next, no scroll code), so every view shows its time of day.
- **The grid is a sheet:** its own background (the main background in a side panel, the alternate one in the main area), set apart from the label column by a line. Changed 2026-12-11: in dark themes, whose main background is the darkest, the sheet is the page lifted by 4% of the text color, so it never sits darker than the page.
- **An empty view says how to add a clock**, in its middle: click or drag, tap or hold on touch screens, since the dashed outline of the click shows only under a resting mouse. It hides while a clock is drawn or its outline shows.
