<!--
@component
The Selected pane for an OCT's en-face projection: Mask or Thickness, and the viewport its content comes from.
-->
<script lang="ts">
    import type { EnfaceOverlaySourceResolved } from "$lib/registration/resolveEnfaceOverlaySources";
    import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
    import {
        getEnfaceFeatureIndices,
        isProjectable,
    } from "$lib/viewer-window/enfaceProjectionKeys";
    import type { Segmentation } from "$lib/viewer-window/panelSegmentation/segmentationContext.svelte";
    import { getContext } from "svelte";
    import { octLabel } from "../octLabel";
    import ModePane from "./ModePane.svelte";

    let { id, source }: { id: string; source: EnfaceOverlaySourceResolved } =
        $props();

    const viewerContext = getContext<ViewerContext>("viewerContext");
    const octId = $derived(source.octPublicId);
    const mode = $derived(viewerContext.projectionOf(octId).mode);

    const helper = $derived.by(() => {
        const from = source.manager.source;
        if (!from)
            return "Not open in a viewport. Drag its tile into one to project it.";
        const ctx = from.mainViewerContext.segmentationContext;
        // In Thickness a MultiClass segmentation paints only the one active class, so with several active, or one it lacks, it paints nothing.
        const paintsNothing = (s: Segmentation) =>
            mode === "heatmap" &&
            s.data_representation === "MultiClass" &&
            (typeof ctx.activeIndices !== "number" ||
                !getEnfaceFeatureIndices(s).includes(ctx.activeIndices));
        const n = [
            ...ctx.visibleGraderSegmentations,
            ...ctx.visibleModelSegmentations,
        ].filter((s) => isProjectable(s) && !paintsNothing(s)).length;
        const where = `From viewport ${from.position() + 1}`;
        if (n === 0) return `${where}: no segmentations shown`;
        const opacity = Math.round(from.mainViewerContext.alpha * 100);
        return `${where}: ${n} segmentation${n === 1 ? "" : "s"}, opacity ${opacity} %`;
    });
</script>

<ModePane
    {id}
    name="En-face projection"
    kind={octLabel(
        octId,
        source.manager.octImage.depth,
        viewerContext.viewerWindowContext.twins.get(octId),
    )}
    label="Show as"
    value={mode}
    onchange={(mode) => viewerContext.setProjection(octId, { mode })}
    items={[
        { value: "binary", text: "Mask", label: "Mask" },
        { value: "heatmap", text: "Thickness", label: "Thickness" },
    ]}
>
    <p class="text-helper-text-01 text-text-helper">{helper}</p>
</ModePane>
