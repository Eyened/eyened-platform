<script lang="ts">
    import PaneToggle from "$lib/layers/pane/PaneToggle.svelte";
    import type { MainViewerContext } from "$lib/viewer/overlays/MainViewerContext.svelte";
    import type { SegmentationItem } from "$lib/webgl/segmentationItem.svelte";
    import { getContext } from "svelte";

    let { segmentationItem }: { segmentationItem: SegmentationItem } = $props();

    const mainViewerContext =
        getContext<MainViewerContext>("mainViewerContext");
</script>

<PaneToggle
    label="Color separate areas"
    checked={mainViewerContext.applyConnectedComponents.has(segmentationItem)}
    onchange={() =>
        mainViewerContext.toggleConnectedComponents(segmentationItem)}
/>
