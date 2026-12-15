<!--
@component
The Selected pane for an OCT's angio flow: the flow alone, or in red over the structural OCT.
-->
<script lang="ts">
    import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
    import { octLabel } from "../octLabel";
    import ModePane from "./ModePane.svelte";

    let { id, viewerContext }: { id: string; viewerContext: ViewerContext } =
        $props();

    const { image, viewerWindowContext: win } = $derived(viewerContext);
</script>

<ModePane
    {id}
    name="Angio flow"
    kind={octLabel(
        image.instance.id,
        image.depth,
        win.twins.get(image.instance.id),
    )}
    label="Show as"
    value={viewerContext.angioMode}
    onchange={(mode) => (viewerContext.angioMode = mode)}
    items={[
        { value: "flow", text: "Angio flow", label: "Angio flow" },
        {
            value: "overlay",
            text: "Flow overlay",
            label: "Flow overlay (red)",
            tooltip: "Flow overlay (red)",
        },
    ]}
/>
