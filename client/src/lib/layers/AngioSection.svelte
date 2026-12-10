<!--
@component
Layers › Angio flow for the selected viewport: one Structural / Flow / Overlay switcher for an OCT volume whose flow has attached.
-->
<script lang="ts">
    import { ToggleGroup } from "$lib/components/ui/toggle-group/index.js";
    import {
        ANGIO_DISPLAY_LABELS,
        ANGIO_DISPLAY_MODES,
        type AngioDisplayMode,
    } from "$lib/viewer/angioDisplayMode";
    import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
    import LayerSection from "./LayerSection.svelte";

    let {
        viewerContext,
        open,
        ontoggle,
    }: {
        viewerContext: ViewerContext;
        open: boolean;
        ontoggle: () => void;
    } = $props();

    const TEXT: Record<AngioDisplayMode, string> = {
        structural: "Structural",
        flow: "Flow",
        overlay: "Overlay",
    };
    const MODES = ANGIO_DISPLAY_MODES.map((value) => ({
        value,
        text: TEXT[value],
        label: ANGIO_DISPLAY_LABELS[value],
        tooltip: ANGIO_DISPLAY_LABELS[value],
    }));
</script>

<LayerSection title="Angio flow" {open} {ontoggle}>
    <div class="flex flex-col gap-1 px-4 py-2">
        <ToggleGroup
            label="Angio display"
            value={viewerContext.angioDisplayMode}
            onchange={(mode) =>
                (viewerContext.angioDisplayMode = mode as AngioDisplayMode)}
            items={MODES}
            class="self-start"
        />
    </div>
</LayerSection>
