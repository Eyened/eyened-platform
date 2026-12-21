<!--
@component
The Selected pane for a viewport's blend: Remove, why it can't draw when it can't, then the other image and the registration that lines it up. A series uses every registration, so it has neither.
-->
<script lang="ts">
    import WarningAltFilled from "carbon-icons-svelte/lib/WarningAltFilled.svelte";
    import type { ViewportBlend } from "../viewportBlend.svelte";
    import BlendLinedUpBy from "./BlendLinedUpBy.svelte";
    import BlendWith from "./BlendWith.svelte";
    import PaneHeader from "./PaneHeader.svelte";

    let {
        id,
        blend,
        remove,
    }: { id: string; blend: ViewportBlend; remove: () => void } = $props();
</script>

<PaneHeader {id} name={blend.name} kind="Blend" takeOff={remove} />
<div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-2">
    {#if blend.cause}
        <p class="flex gap-2 text-body-compact-01 text-text-primary">
            <WarningAltFilled
                aria-hidden="true"
                class="mt-px shrink-0 text-support-warning"
            />
            {blend.cause.text}
        </p>
    {/if}
    {#if blend.mode !== "series"}
        <BlendWith {blend} />
        <BlendLinedUpBy {blend} />
    {/if}
</div>
