<!--
@component
Layers › Distance lines for the selected viewport: one row per line on this image or B-scan, the selected line marked. A line just deleted keeps its row, struck through, with Undo.
-->
<script lang="ts">
    import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
    import type { MainViewerContext } from "$lib/viewer/overlays/MainViewerContext.svelte";
    import LineRow from "$lib/viewer-window/panelMeasure/Line.svelte";
    import type { Workspace } from "$lib/workspace/workspace.svelte";
    import { toggleInSet } from "$lib/utils";
    import { getContext } from "svelte";
    import {
        lengthText,
        type DistanceLines,
        type Line,
    } from "./distanceLines.svelte";
    import type { Scale } from "./imageScale";
    import LayerSection from "./LayerSection.svelte";
    import { focusDeletedLine, focusSelectedRow } from "./focusAfterDelete";
    import { deleteLine, lineHistory } from "./objectHistory";

    let {
        distance,
        scale,
        open,
        ontoggle,
    }: {
        distance: DistanceLines;
        scale: Scale | null;
        open: boolean;
        ontoggle: () => void;
    } = $props();

    const viewerContext = getContext<ViewerContext>("viewerContext");
    const mainViewerContext =
        getContext<MainViewerContext>("mainViewerContext");
    const { selection } = mainViewerContext;
    const workspace = getContext<Workspace>("workspace");
    const here = (line: Line) => line.index === viewerContext.index;
    const deleted = $derived(selection.deleted);
    // The deleted line keeps its place, so the others keep their numbers until its row goes.
    const rows = $derived(
        (deleted
            ? [
                  ...distance.lines.slice(0, deleted.at),
                  deleted.line,
                  ...distance.lines.slice(deleted.at),
              ]
            : distance.lines
        ).filter(here),
    );

    function remove(line: Line) {
        deleteLine(selection, line, distance);
        void focusDeletedLine(viewerContext);
    }

    function bringBack() {
        lineHistory(selection)?.undo();
        void focusSelectedRow(viewerContext);
    }
</script>

<div data-layer-section="distance">
    <LayerSection
        title="Distance lines"
        count={distance.lines.filter(here).length}
        {open}
        {ontoggle}
        empty={workspace.isArmed("distance") || rows.length > 0
            ? undefined
            : "Use Distance (D) to draw one."}
    >
        <ul>
            {#each rows as line, i (line)}
                <li>
                    <LineRow
                        {line}
                        n={i + 1}
                        length={lengthText(line, scale)}
                        shown={!mainViewerContext.hidden.has(line)}
                        ontoggleshown={() =>
                            toggleInSet(mainViewerContext.hidden, line)}
                        current={selection.line() === line}
                        onselect={() =>
                            selection.select(
                                selection.line() === line
                                    ? null
                                    : { kind: "line", line, lines: distance },
                            )}
                        onhighlight={(on) =>
                            (distance.highlighted = on ? line : undefined)}
                        ondelete={() => remove(line)}
                        onundo={line === deleted?.line ? bringBack : undefined}
                    />
                </li>
            {/each}
        </ul>
    </LayerSection>
</div>
