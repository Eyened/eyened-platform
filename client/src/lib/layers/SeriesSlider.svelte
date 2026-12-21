<!--
@component
A series' slider: it fades between two images, its handle's tooltip names the nearest, and a double-click on the handle goes back to this viewport's image.
-->
<script lang="ts">
    import { Slider } from "$lib/components/ui/slider/index.js";
    import type { ViewportBlend } from "./viewportBlend.svelte";

    let {
        blend,
        disabled = false,
        fill = true,
        oncommit,
        class: className,
    }: {
        blend: ViewportBlend;
        disabled?: boolean;
        fill?: boolean;
        oncommit?: () => void;
        class?: string;
    } = $props();
</script>

<Slider
    class={className}
    {disabled}
    {fill}
    {oncommit}
    min={0}
    max={Math.max(blend.shown.length - 1, 1)}
    step={0.01}
    labels={["Position"]}
    valueTexts={[blend.showing ? blend.nameOf(blend.showing).name : ""]}
    tooltip
    values={[blend.seriesPosition]}
    onchange={([position]) => blend.setPosition(position)}
    ondoubleclick={() => blend.setPosition(null)}
/>
