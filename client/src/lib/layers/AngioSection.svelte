<!--
@component
Overlays › Angio flow for the selected viewport, an OCT volume whose flow has attached: one row, its eye closed for the structural OCT.
-->
<script lang="ts">
    import type { MainViewerContext } from "$lib/viewer/overlays/MainViewerContext.svelte";
    import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
    import { getContext } from "svelte";
    import LayerSection from "./LayerSection.svelte";
    import { octLabel } from "./octLabel";
    import OctRow from "./OctRow.svelte";

    let {
        viewerContext,
        open,
        ontoggle,
    }: {
        viewerContext: ViewerContext;
        open: boolean;
        ontoggle: () => void;
    } = $props();

    const { selection } = getContext<MainViewerContext>("mainViewerContext");
    const { image, viewerWindowContext: win } = $derived(viewerContext);
</script>

<LayerSection title="Angio flow" count={1} {open} {ontoggle}>
    <OctRow
        type="Angio flow"
        name={octLabel(
            image.instance.id,
            image.depth,
            win.twins.get(image.instance.id),
        )}
        item={{ kind: "angio" }}
        selected={selection.value?.kind === "angio"}
        shown={viewerContext.angioShown}
        eye="angio flow"
        ontoggle={() => (viewerContext.angioShown = !viewerContext.angioShown)}
    />
</LayerSection>
