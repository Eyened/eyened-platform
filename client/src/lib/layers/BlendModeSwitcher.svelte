<!--
@component
How a blend draws its images, as icons: Overlay, Checker or Flicker, and Series where asked.
-->
<script lang="ts">
    import { ToggleGroup } from "$lib/components/ui/toggle-group/index.js";
    import CarouselHorizontal from "carbon-icons-svelte/lib/CarouselHorizontal.svelte";
    import Flash from "carbon-icons-svelte/lib/Flash.svelte";
    import HeatMap_03 from "carbon-icons-svelte/lib/HeatMap_03.svelte";
    import JoinInner from "carbon-icons-svelte/lib/JoinInner.svelte";
    import type { BlendMode } from "./viewportBlend.svelte";

    let {
        mode,
        onchange,
        series = false,
        label = "Blend",
        pairsOff,
    }: {
        mode: BlendMode;
        onchange: (mode: BlendMode) => void;
        /** Offers Series too. */
        series?: boolean;
        /** The group's accessible name. */
        label?: string;
        /** Why the two-image modes can't be picked now. */
        pairsOff?: string;
    } = $props();

    const MODES = [
        { value: "overlay", label: "Overlay", icon: JoinInner },
        { value: "checker", label: "Checker", icon: HeatMap_03 },
        { value: "flicker", label: "Flicker", icon: Flash },
    ];
    const pairModes = $derived(
        MODES.map((item) => ({ ...item, off: pairsOff })),
    );
    const SERIES = {
        value: "series",
        label: "Series",
        icon: CarouselHorizontal,
    };
</script>

<ToggleGroup
    {label}
    value={mode}
    onchange={(mode) => onchange(mode as BlendMode)}
    items={series ? [...pairModes, SERIES] : pairModes}
/>
