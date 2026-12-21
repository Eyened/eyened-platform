<!--
@component
Blend › Series: the eye's registered images oldest first, a Position slider that walks the ticked ones, and their ticks.
-->
<script lang="ts">
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import ChevronLeft from "carbon-icons-svelte/lib/ChevronLeft.svelte";
    import ChevronRight from "carbon-icons-svelte/lib/ChevronRight.svelte";
    import type { BlendStyles } from "./blendStyles";
    import SeriesSlider from "./SeriesSlider.svelte";
    import SeriesTicks from "./SeriesTicks.svelte";
    import type { ViewportBlend } from "./viewportBlend.svelte";

    let {
        blend,
        styles,
        thisId,
    }: { blend: ViewportBlend; styles: BlendStyles; thisId: string } = $props();

    const others = $derived(blend.seriesItems.length - 1);
    const walkable = $derived(blend.shown.length > 1);

    // Page Up / Down on the slider jump between images; caught before the handle's own keys.
    function pageKeys(e: KeyboardEvent) {
        if (e.key !== "PageUp" && e.key !== "PageDown") return;
        e.preventDefault();
        e.stopPropagation();
        blend.step(e.key === "PageDown" ? 1 : -1);
    }
</script>

{#if others === 0}
    <p class="text-body-compact-01 text-text-secondary">
        No other loaded image of this eye is registered to this one.
    </p>
{:else}
    <p class="text-body-compact-01 text-text-primary">
        Series · {others} registered image{others === 1 ? "" : "s"}
    </p>
    <div class="flex items-center gap-1" onkeydowncapture={pageKeys}>
        <IconButton
            size="icon-xs"
            label="Previous image"
            disabled={!walkable}
            onclick={() => blend.step(-1)}><ChevronLeft /></IconButton
        >
        <SeriesSlider {blend} class="mx-2 flex-1" disabled={!walkable} />
        <IconButton
            size="icon-xs"
            label="Next image"
            disabled={!walkable}
            onclick={() => blend.step(1)}><ChevronRight /></IconButton
        >
    </div>
    {#if !walkable}
        <p class="text-helper-text-01 text-text-helper">
            Tick another image to walk a series.
        </p>
    {/if}
    <SeriesTicks {blend} {styles} {thisId} />
{/if}
