<!--
@component
The Selected pane for a viewport's blend: what it blends with, Remove, why it can't draw when it can't, then its mode, the other image, the registration that lines it up and its settings. A series uses every registration, so it has neither of those two.
-->
<script lang="ts">
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import { SliderField } from "$lib/components/ui/slider/index.js";
    import type { GlobalContext } from "$lib/data/globalContext.svelte";
    import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
    import BarPopover from "$lib/workspace/tools/BarPopover.svelte";
    import ColorSwitch from "carbon-icons-svelte/lib/ColorSwitch.svelte";
    import WarningAltFilled from "carbon-icons-svelte/lib/WarningAltFilled.svelte";
    import { getContext } from "svelte";
    import BlendAppearance from "../BlendAppearance.svelte";
    import BlendModeSwitcher from "../BlendModeSwitcher.svelte";
    import type { ViewportBlend } from "../viewportBlend.svelte";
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
            onchange={(mode) => blend.setMode(mode)}
            series
            label="Mode"
            pairsOff={blend.canPair
                ? undefined
                : "It needs an image with 3 pairs. Add them in Registration (R)."}
        />
    </div>
    {#if blend.mode !== "series"}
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
            <!-- Beside the pane, over the images, so the pane stays in sight; one layer with it, for its field colours. -->
            <BarPopover
                label="Appearance"
                side="left"
                moveFocus
                class="flex max-h-(--bits-popover-content-available-height) w-72 flex-col gap-4 overflow-x-hidden overflow-y-auto bg-layer-02 shadow-popover"
            >
                {#snippet trigger(props)}
                    <IconButton {...props} size="icon-xs" label="Appearance"
                        ><ColorSwitch /></IconButton
                    >
                {/snippet}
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
            </BarPopover>
        </div>
    {/if}
</div>
