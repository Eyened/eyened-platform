<!--
@component
A series on the view bar: ‹ slider › and the date of the image shown. Out of use only the date shows; in the narrowest bars the date goes first, then the slider.
-->
<script lang="ts">
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import SeriesSlider from "$lib/layers/SeriesSlider.svelte";
    import type { ViewportBlend } from "$lib/layers/viewportBlend.svelte";
    import type { AbstractImage } from "$lib/webgl/abstractImage";
    import ChevronLeft from "carbon-icons-svelte/lib/ChevronLeft.svelte";
    import ChevronRight from "carbon-icons-svelte/lib/ChevronRight.svelte";
    import { getContext } from "svelte";
    import { seriesDateFits } from "./viewControlsFit";
    import type { ViewerContext } from "./viewerContext.svelte";

    let {
        blend,
        quiet,
        grow,
        barWidth,
        dateWidth = $bindable(),
    }: {
        blend: ViewportBlend;
        /** The bar is out of use. */
        quiet: boolean;
        /** The settings are folded, so the slider takes the free width. */
        grow: boolean;
        barWidth: number;
        dateWidth: number;
    } = $props();

    const viewerContext = getContext<ViewerContext>("viewerContext");
    const first = $derived(blend.seriesPosition <= 0);
    const last = $derived(blend.seriesPosition >= blend.shown.length - 1);
    const dateFits = $derived(seriesDateFits(barWidth, dateWidth));

    /** Its date; its name line when another ticked image has the same date, or it has none. */
    function dateText(image: AbstractImage): string {
        const { date } = image.instance.study;
        const shared = blend.shown.some(
            (other) =>
                other.image.image_id !== image.image_id &&
                other.image.instance.study.date === date,
        );
        return date && !shared ? date : blend.fullNameOf(image);
    }

    function step(direction: 1 | -1) {
        blend.step(direction);
        viewerContext.returnFocus();
    }
</script>

<div
    role="group"
    aria-label="Series"
    class="flex min-w-0 items-center {grow ? 'flex-1' : ''}"
>
    <span
        class="flex min-w-0 flex-1 items-center"
        style:visibility={quiet ? "hidden" : undefined}
        style:display={quiet && !dateFits ? "none" : undefined}
    >
        <IconButton
            size="icon-xs"
            label="Previous image"
            shortcut="Page Up"
            description={first ? "This is the first image" : undefined}
            aria-disabled={first || undefined}
            onclick={() => step(-1)}><ChevronLeft /></IconButton
        >
        <!-- Below 165 px the slider would push Next under Hide overlays. -->
        <SeriesSlider
            {blend}
            class={grow
                ? "mx-2 min-w-12 flex-1 @max-[165px]:hidden"
                : "mx-2 w-80 min-w-40"}
            oncommit={() => viewerContext.returnFocus()}
        />
        <IconButton
            size="icon-xs"
            label="Next image"
            shortcut="Page Down"
            description={last ? "This is the last image" : undefined}
            aria-disabled={last || undefined}
            onclick={() => step(1)}><ChevronRight /></IconButton
        >
    </span>
    <!-- As wide as its longest text, so the slider keeps its width while the grader walks. -->
    <span
        class="ms-auto grid flex-none ps-1 pe-2 text-label-01 whitespace-nowrap text-text-primary tabular-nums @max-[280px]:pe-1"
        style:position={dateFits || quiet ? undefined : "absolute"}
        style:visibility={dateFits || quiet ? undefined : "hidden"}
        bind:offsetWidth={dateWidth}
    >
        {#each blend.shown as { image } (image.image_id)}
            <span
                class="col-start-1 row-start-1"
                style:visibility={image.image_id === blend.showing?.image_id
                    ? undefined
                    : "hidden"}>{dateText(image)}</span
            >
        {/each}
    </span>
</div>
