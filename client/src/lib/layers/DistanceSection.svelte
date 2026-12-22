<!--
@component
Layers › Distance lines for the selected viewport: one row per line on this image or B-scan, the selected line marked.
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
    import { focusAfterDelete, focusAfterLineDelete } from "./focusAfterDelete";
    import { deleteLine } from "./objectHistory";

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
    const rows = $derived(distance.lines.filter(here));
    let section: HTMLElement | undefined = $state();

    function remove(line: Line, event: MouseEvent) {
        const focusNext = focusAfterDelete(
            (event.currentTarget as Element).closest("[data-layer-row]"),
            section ?? null,
        );
        deleteLine(viewerContext.image.history, line, distance);
        focusAfterLineDelete(viewerContext, workspace, focusNext);
    }
</script>

<div bind:this={section} data-layer-section="distance">
    <LayerSection
        title="Distance lines"
        count={rows.length}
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
                        ondelete={(event) => remove(line, event)}
                    />
                </li>
            {/each}
        </ul>
    </LayerSection>
</div>
