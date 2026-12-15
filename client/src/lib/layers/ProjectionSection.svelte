<!--
@component
Overlays › En-face projection for the selected viewport: one row per OCT this image is or links to, tagged with how it shows.
-->
<script lang="ts">
    import { Tag } from "$lib/components/ui/tag/index.js";
    import type { EnfaceOverlaySourceResolved } from "$lib/registration/resolveEnfaceOverlaySources";
    import type { MainViewerContext } from "$lib/viewer/overlays/MainViewerContext.svelte";
    import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
    import { getContext } from "svelte";
    import LayerSection from "./LayerSection.svelte";
    import { octLabel } from "./octLabel";
    import OctRow from "./OctRow.svelte";

    let {
        sources,
        open,
        ontoggle,
    }: {
        sources: EnfaceOverlaySourceResolved[];
        open: boolean;
        ontoggle: () => void;
    } = $props();

    const viewerContext = getContext<ViewerContext>("viewerContext");
    const win = viewerContext.viewerWindowContext;
    const { selection } = getContext<MainViewerContext>("mainViewerContext");
</script>

<LayerSection
    title="En-face projection"
    count={sources.length}
    {open}
    {ontoggle}
>
    <ul>
        {#each sources as { octPublicId, manager } (octPublicId)}
            {@const { shown, mode } = viewerContext.projectionOf(octPublicId)}
            <li>
                <OctRow
                    type="En-face projection"
                    name={octLabel(
                        octPublicId,
                        manager.octImage.depth,
                        win.twins.get(octPublicId),
                    )}
                    item={{ kind: "projection", octId: octPublicId }}
                    selected={selection.projectionOct() === octPublicId}
                    {shown}
                    eye="projection"
                    ontoggle={() =>
                        viewerContext.setProjection(octPublicId, {
                            shown: !shown,
                        })}
                >
                    {#snippet tags()}
                        <Tag>{mode === "heatmap" ? "Thickness" : "Mask"}</Tag>
                    {/snippet}
                </OctRow>
            </li>
        {/each}
    </ul>
</LayerSection>
