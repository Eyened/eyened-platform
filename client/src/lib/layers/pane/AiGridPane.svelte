<!--
@component
The Selected pane for the AI's ETDRS grid: its fovea and disc edge as text. Read-only, so there is no Delete and no Edit with.
-->
<script lang="ts">
    import type { AbstractImage } from "$lib/webgl/abstractImage";
    import { aiGrid } from "../gridLayers.svelte";
    import PaneFields from "./PaneFields.svelte";
    import PaneHeader from "./PaneHeader.svelte";

    let { id, image }: { id: string; image: AbstractImage } = $props();
    const points = $derived(aiGrid(image)?.form_data);
    const coords = (p: { x: number; y: number } | undefined) =>
        p ? `${Math.round(p.x)}, ${Math.round(p.y)}` : "—";
</script>

<PaneHeader {id} name="AI grid" type="ETDRS grid" />
<div class="min-h-0 flex-1 overflow-y-auto py-2">
    <PaneFields
        rows={[
            ["Creator", "AI"],
            ["Fovea", coords(points?.fovea)],
            ["Disc edge", coords(points?.disc_edge)],
        ]}
    />
</div>
