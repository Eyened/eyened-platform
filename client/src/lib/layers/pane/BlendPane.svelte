<!--
@component
The Selected pane for a viewport's blend: what it blends with, Remove, and why it can't draw when it can't.
-->
<script lang="ts">
    import WarningAltFilled from "carbon-icons-svelte/lib/WarningAltFilled.svelte";
    import type { ViewportBlend } from "../viewportBlend.svelte";
    import PaneHeader from "./PaneHeader.svelte";

    let {
        id,
        blend,
        remove,
    }: { id: string; blend: ViewportBlend; remove: () => void } = $props();
</script>

<PaneHeader {id} name={blend.name} kind="Blend" takeOff={remove} />
{#if blend.cause}
    <div class="min-h-0 flex-1 overflow-y-auto px-4 py-2">
        <p class="flex gap-2 text-body-compact-01 text-text-primary">
            <WarningAltFilled
                aria-hidden="true"
                class="mt-px shrink-0 text-support-warning"
            />
            {blend.cause.text}
        </p>
    </div>
{/if}
