<!--
@component
A volume's right edge: the slice scrollbar with ticks on slices that have segmentation data.
Numbers are shown 1-based; the stored index stays 0-based.
-->
<script lang="ts">
    import { Slider } from "$lib/components/ui/slider/index.js";
    import { getContext } from "svelte";
    import type { MainViewerContext } from "./overlays/MainViewerContext.svelte";
    import { tickAt, tickPercent } from "./sliceTicks";
    import type { ViewerContext } from "./viewerContext.svelte";

    const viewerContext = getContext<ViewerContext>("viewerContext");
    const mainViewerContext =
        getContext<MainViewerContext>("mainViewerContext");
    const { depth } = viewerContext.image;
    const word =
        viewerContext.image.orientation === "axial" ? "B-scan" : "Slice";

    const scanIndices = $derived(
        mainViewerContext.segmentationContext.scan_indices,
    );
    // The pointer from another viewer can land between slices or past the ends.
    const index = $derived(
        Math.max(0, Math.min(depth - 1, Math.round(viewerContext.index))),
    );
    let track: HTMLElement | undefined = $state();

    function onpointerdowncapture(e: PointerEvent) {
        if (e.button !== 0 || !track) return;
        const box = track.getBoundingClientRect();
        const hit = tickAt(
            e.clientY - box.top,
            box.height,
            scanIndices,
            depth,
            index,
        );
        if (hit === null) return;
        // Keeps the slider from also moving to the press.
        e.stopPropagation();
        e.preventDefault();
        viewerContext.setIndex(hit);
    }
</script>

<div class="edge viewport-overlay">
    <div class="track" bind:this={track} {onpointerdowncapture}>
        <Slider
            orientation="vertical"
            fill={false}
            min={0}
            max={depth - 1}
            oncommit={() => viewerContext.returnFocus()}
            labels={["Slice"]}
            valueTexts={[
                `${word} ${index + 1} of ${depth}${scanIndices.includes(index) ? ", has segmentation" : ""}`,
            ]}
            values={[index]}
            onchange={([slice]) => viewerContext.setIndex(slice)}
        />
        <div class="ticks" aria-hidden="true">
            {#each scanIndices as slice (slice)}
                <span
                    class="tick"
                    title="{word} {slice + 1}"
                    style="top: {tickPercent(slice, depth)}%"
                ></span>
            {/each}
        </div>
    </div>
</div>

<style>
    .edge {
        position: relative;
        flex: none;
        width: 14px;
        background: color-mix(
            in srgb,
            var(--color-background) 75%,
            transparent
        );
    }
    /* Inset by the handle's radius, so the handle stays inside the edge at both ends. */
    .track {
        position: absolute;
        inset: 7px 0;
    }
    .ticks {
        position: absolute;
        inset: 0;
        pointer-events: none;
    }
    .tick {
        position: absolute;
        left: 0;
        width: 100%;
        height: 6px;
        margin-top: -3px;
        pointer-events: auto;
        cursor: pointer;
        background: linear-gradient(
                var(--color-support-warning),
                var(--color-support-warning)
            )
            center / 100% 2px no-repeat;
    }
</style>
