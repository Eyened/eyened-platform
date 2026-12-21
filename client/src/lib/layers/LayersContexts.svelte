<!--
@component
Provides the selected viewport's viewer and segmentation contexts to the sections below, which read them like the old per-viewport panels did.
-->
<script lang="ts">
    import type { LayersTarget } from "$lib/workspace/workspace.svelte";
    import { setContext, untrack } from "svelte";
    import type { LayerPanel, LayerSectionId } from "./layerSections";
    import AngioSection from "./AngioSection.svelte";
    import BlendRowSection from "./BlendRowSection.svelte";
    import BlendSection from "./BlendSection.svelte";
    import DistanceSection from "./DistanceSection.svelte";
    import EtdrsSection from "./EtdrsSection.svelte";
    import LocalizerSection from "./LocalizerSection.svelte";
    import RegistrationSection from "./RegistrationSection.svelte";
    import ProjectionSection from "./ProjectionSection.svelte";
    import PaneLayout from "./PaneLayout.svelte";
    import SegmentationsSection from "./SegmentationsSection.svelte";

    let {
        target,
        sections,
        open,
        ontoggle,
        pane = null,
    }: {
        target: LayersTarget;
        sections: LayerSectionId[];
        open: Record<LayerSectionId, boolean>;
        ontoggle: (id: LayerSectionId) => void;
        /** The panel whose Selected pane sits under the list; null for none. */
        pane?: LayerPanel | null;
    } = $props();

    // The panel keys this component on the target, so the first value is the only one.
    const { viewerContext, mainViewerContext } = untrack(() => target);
    setContext("viewerContext", viewerContext);
    setContext("mainViewerContext", mainViewerContext);
</script>

{#snippet list()}
    {#if sections.includes("segmentations")}
        <SegmentationsSection
            open={open.segmentations}
            ontoggle={() => ontoggle("segmentations")}
        />
    {/if}
    {#if sections.includes("etdrs")}
        <EtdrsSection
            grids={target.grids}
            open={open.etdrs}
            ontoggle={() => ontoggle("etdrs")}
            scale={target.scale}
        />
    {/if}
    {#if sections.includes("registration")}
        <RegistrationSection
            open={open.registration}
            ontoggle={() => ontoggle("registration")}
        />
    {/if}
    {#if sections.includes("blend")}
        <BlendRowSection
            layers={target}
            open={open.blend}
            ontoggle={() => ontoggle("blend")}
        />
    {/if}
    {#if sections.includes("blendSettings")}
        <BlendSection
            blend={target.blend}
            open={open.blendSettings}
            ontoggle={() => ontoggle("blendSettings")}
        />
    {/if}
    {#if sections.includes("distance")}
        <DistanceSection
            distance={target.distance}
            scale={target.scale}
            open={open.distance}
            ontoggle={() => ontoggle("distance")}
        />
    {/if}
    {#if sections.includes("localizer")}
        <LocalizerSection
            localizer={target.localizer}
            open={open.localizer}
            ontoggle={() => ontoggle("localizer")}
        />
    {/if}
    {#if sections.includes("projection")}
        <ProjectionSection
            sources={target.projectionSources}
            open={open.projection}
            ontoggle={() => ontoggle("projection")}
        />
    {/if}
    {#if sections.includes("angio")}
        <AngioSection
            {viewerContext}
            open={open.angio}
            ontoggle={() => ontoggle("angio")}
        />
    {/if}
{/snippet}

{#if pane}
    <PaneLayout {target} panel={pane}>{@render list()}</PaneLayout>
{:else}
    {@render list()}
{/if}
