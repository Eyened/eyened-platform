<!--
@component
The Selected pane for a viewport's blend: what it blends with, Remove, and why it can't draw when it can't.
-->
<script lang="ts">
    import BarMessage from "$lib/workspace/tools/BarMessage.svelte";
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
        <BarMessage kind="warning" text={blend.cause.text} />
    </div>
{/if}
