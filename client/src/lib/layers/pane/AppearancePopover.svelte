<!--
@component
The Appearance button of a blend's pane and its popover, which opens beside the pane, over the images, so the pane stays in sight.
-->
<script lang="ts">
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import BarPopover from "$lib/workspace/tools/BarPopover.svelte";
    import ColorSwitch from "carbon-icons-svelte/lib/ColorSwitch.svelte";
    import type { Snippet } from "svelte";

    let { label, children }: { label: string; children: Snippet } = $props();
</script>

<!-- One layer with the pane, for its field colours. -->
<BarPopover
    {label}
    side="left"
    moveFocus
    class="flex max-h-(--bits-popover-content-available-height) w-72 flex-col gap-4 overflow-x-hidden overflow-y-auto bg-layer-02 shadow-popover"
>
    {#snippet trigger(props)}
        <IconButton {...props} size="icon-xs" {label}
            ><ColorSwitch /></IconButton
        >
    {/snippet}
    {@render children()}
</BarPopover>
