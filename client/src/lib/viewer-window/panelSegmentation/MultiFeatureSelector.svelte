<!--
@component
The classes of the MultiClass or MultiLabel segmentation in the Selected pane: eye, colour and number, the name, and this slice's area while Area is on. The class to paint is picked in the options bar.
MultiClass also gets the viewport's opacity for the classes not being painted, which is not saved.
-->
<script lang="ts">
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import { SliderField } from "$lib/components/ui/slider/index.js";
    import { classPixelCounts } from "$lib/layers/classArea";
    import { colors } from "$lib/viewer/overlays/colors";
    import type { MainViewerContext } from "$lib/viewer/overlays/MainViewerContext.svelte";
    import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
    import View from "carbon-icons-svelte/lib/View.svelte";
    import ViewOff from "carbon-icons-svelte/lib/ViewOff.svelte";
    import { getContext } from "svelte";
    import { type Segmentation } from "./segmentationContext.svelte";
    import { isDrawableSubfeatureIndex } from "./subfeatureBits";

    interface Props {
        segmentation: Segmentation;
        active: boolean;
        /** The Area switch in the section header. */
        showArea: boolean;
    }
    let { segmentation, active, showArea }: Props = $props();

    const { feature, data_representation } = segmentation;

    const mainViewerContext =
        getContext<MainViewerContext>("mainViewerContext");
    const viewerContext = getContext<ViewerContext>("viewerContext");
    const { segmentationContext } = mainViewerContext;
    const { resolution } = viewerContext.image;
    const hasResolution = resolution.x > 0 && resolution.y > 0;

    const isMultiClass = data_representation === "MultiClass";
    // Must not run inside $derived: getOrCreateSegmentationItem mutates the image cache.
    const segmentationItem =
        segmentationContext.getSegmentationItem(segmentation);

    const drawableSubfeatures = $derived(
        (feature.subfeatures ?? []).filter((subfeature) =>
            isDrawableSubfeatureIndex(subfeature.index),
        ),
    );

    /** mm² per class this slice; undefined while Area is off, the row is not current or the image has no resolution. */
    const areas = $derived.by(() => {
        if (!active || !showArea || !hasResolution) return undefined;
        const mask = segmentationItem.getMask(viewerContext.index) as
            | { version?: number; exportData(): ArrayLike<number> }
            | undefined;
        if (!mask) return undefined;
        void mask.version; // reruns after every draw, undo or import
        const counts = classPixelCounts(
            mask.exportData(),
            data_representation === "MultiLabel",
            drawableSubfeatures.map((s) => s.index),
        );
        const mm2 = (resolution.x * resolution.y) / 1e6;
        return new Map([...counts].map(([i, n]) => [i, n * mm2]));
    });

    function pointerEnter(featureIndex: number) {
        mainViewerContext.highlightedFeatureIndex = featureIndex;
        mainViewerContext.highlightedSegmentationItem = segmentationItem;
    }
    function pointerLeave() {
        mainViewerContext.highlightedFeatureIndex = undefined;
    }

    function toggleLayerVisibility(featureIndex: number) {
        segmentationContext.toggleFeatureLayerVisibility(
            segmentation,
            featureIndex,
        );
        viewerContext.repaint();
    }
</script>

{#if active}
    <div class="flex w-full flex-col gap-3">
        {#if isMultiClass}
            <fieldset>
                <legend class="mb-2 text-label-01 text-text-secondary"
                    >Class opacity</legend
                >
                <!-- Shown as percent; stored as 0 to 1. -->
                <SliderField
                    labelText="Other classes"
                    value={segmentationContext.multiClassInactiveAlpha * 100}
                    onchange={(v) =>
                        (segmentationContext.multiClassInactiveAlpha = v / 100)}
                    min={0}
                    max={100}
                    step={5}
                    decimals={0}
                    unit="%"
                />
            </fieldset>
        {/if}
        <fieldset class="min-w-0">
            <!-- While areas show, the legend is the visible caption row; otherwise only screen readers get it. -->
            <legend
                class={areas
                    ? "mb-1 text-label-01 text-text-secondary"
                    : "sr-only"}>Class</legend
            >
            <ul class="flex flex-col gap-1">
                {#each drawableSubfeatures as subfeature (subfeature.index)}
                    {@const shown = segmentationContext.isFeatureLayerVisible(
                        segmentation,
                        subfeature.index,
                    )}
                    <li
                        class="flex items-start gap-1"
                        onpointerenter={() => pointerEnter(subfeature.index)}
                        onpointerleave={pointerLeave}
                    >
                        <IconButton
                            size="icon-xs"
                            label="{shown ? 'Hide' : 'Show'} {subfeature.name}"
                            onclick={() =>
                                toggleLayerVisibility(subfeature.index)}
                        >
                            {#if shown}<View />{:else}<ViewOff />{/if}
                        </IconButton>
                        <span
                            class="mt-0.5 flex size-5 shrink-0 items-center justify-center text-label-01 text-text-inverse tabular-nums"
                            style="background-color: rgb({colors[
                                subfeature.index - 1
                            ]});"
                            aria-hidden="true">{subfeature.index}</span
                        >
                        <div class="min-w-0 flex-1">
                            <span
                                class="block pt-0.5 text-body-compact-01 [overflow-wrap:anywhere] text-text-primary"
                                >{subfeature.name}</span
                            >
                            {#if areas}
                                <span
                                    class="block text-label-01 text-text-primary tabular-nums"
                                    ><span class="sr-only"
                                        >Area this slice
                                    </span>{(
                                        areas.get(subfeature.index) ?? 0
                                    ).toFixed(2)} mm²</span
                                >
                            {/if}
                        </div>
                    </li>
                {/each}
            </ul>
        </fieldset>
    </div>
{/if}
