<!--
@component
The Selected pane for a viewport's blend: what it blends with, Remove, why it can't draw when it can't, then its mode, the other image, the registration that lines it up and its settings. A series uses every registration, so it has its images' ticks in place of those two.
-->
<script lang="ts">
    import { SliderField } from "$lib/components/ui/slider/index.js";
    import type { GlobalContext } from "$lib/data/globalContext.svelte";
    import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
    import type { Workspace } from "$lib/workspace/workspace.svelte";
    import WarningAltFilled from "carbon-icons-svelte/lib/WarningAltFilled.svelte";
    import { getContext } from "svelte";
    import BlendAppearance from "../BlendAppearance.svelte";
    import BlendModeSwitcher from "../BlendModeSwitcher.svelte";
    import SeriesTicks from "../SeriesTicks.svelte";
    import type { BlendMode, ViewportBlend } from "../viewportBlend.svelte";
    import AppearancePopover from "./AppearancePopover.svelte";
    import BlendLinedUpBy from "./BlendLinedUpBy.svelte";
    import BlendWith from "./BlendWith.svelte";
    import PaneHeader from "./PaneHeader.svelte";

    let {
        id,
        blend,
        remove,
    }: { id: string; blend: ViewportBlend; remove: () => void } = $props();

    const viewerContext = getContext<ViewerContext>("viewerContext");
    const { image, viewerWindowContext } = viewerContext;
    const globalContext = getContext<GlobalContext>("globalContext");
    const workspace = getContext<Workspace>("workspace");

    function changeMode(mode: BlendMode) {
        const before = blend.other;
        blend.setMode(mode);
        // A blend that started as a series takes its first image here.
        if (!before && blend.other)
            void workspace.announce(
                `Blended with ${blend.shortNameOf(blend.other)} and selected`,
            );
    }
</script>

<PaneHeader {id} name={blend.name} kind="Blend" takeOff={remove} />
<div class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-2">
    {#if blend.cause}
        <p class="flex gap-2 text-body-compact-01 text-text-primary">
            <WarningAltFilled
                aria-hidden="true"
                class="mt-px shrink-0 text-support-warning"
            />
            {blend.cause.text}
        </p>
    {/if}
    <div class="flex flex-col items-start gap-1">
        <span class="text-label-01 text-text-secondary" aria-hidden="true"
            >Mode</span
        >
        <BlendModeSwitcher
            mode={blend.mode}
            onchange={changeMode}
            series
            label="Mode"
            pairsOff={blend.canPair
                ? undefined
                : "It needs an image with 3 pairs. Add them in Registration (R)."}
        />
    </div>
    {#if blend.mode === "series"}
        <SeriesTicks
            {blend}
            styles={viewerWindowContext.blendStyles}
            thisId={image.image_id}
        />
    {:else}
        <!-- The blend is what is selected here, so no registration is. -->
        <BlendWith
            {blend}
            {viewerContext}
            entries={blend.withList(null, globalContext.user.id).entries}
            onpick={(e) => blend.setWith(e.imageId, e.registrationId)}
        />
        <BlendLinedUpBy {blend} />
    {/if}
    {#if blend.mode === "checker"}
        <SliderField
            labelText="Tile size"
            value={blend.tile}
            onchange={(tile) => (blend.tile = tile)}
            min={8}
            max={512}
            step={8}
            decimals={0}
            unit=" px"
        />
    {/if}
    {#if blend.mode !== "series" && blend.other}
        <div class="-ms-1">
            <AppearancePopover label="Appearance">
                <BlendAppearance
                    styles={viewerWindowContext.blendStyles}
                    mode={blend.mode}
                    images={[
                        {
                            label: "This image",
                            name: blend.fullNameOf(image),
                            image,
                            role: "this",
                        },
                        {
                            label: "Other image",
                            name: blend.fullNameOf(blend.other),
                            image: blend.other,
                            role: "other",
                        },
                    ]}
                    inPane
                />
            </AppearancePopover>
        </div>
    {/if}
</div>
