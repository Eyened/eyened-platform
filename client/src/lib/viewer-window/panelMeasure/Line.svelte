<!--
@component
One distance line in Layers: "Line n" with its length and two points, with the eye and Delete at the right. The selected line is marked; hover or focus inside the row highlights the line.
-->
<script lang="ts">
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import LayerRow from "$lib/layers/LayerRow.svelte";
    import type { Line } from "$lib/layers/distanceLines.svelte";
    import TrashCan from "carbon-icons-svelte/lib/TrashCan.svelte";
    import View from "carbon-icons-svelte/lib/View.svelte";
    import ViewOff from "carbon-icons-svelte/lib/ViewOff.svelte";

    let {
        line,
        n,
        length,
        shown,
        ontoggleshown,
        current,
        onselect,
        onhighlight,
        ondelete,
    }: {
        line: Line;
        /** The line's number among this image's or B-scan's lines, in drawing order. */
        n: number;
        length: string;
        shown: boolean;
        ontoggleshown: () => void;
        current: boolean;
        onselect: () => void;
        onhighlight: (on: boolean) => void;
        ondelete: (event: MouseEvent) => void;
    } = $props();

    const point = (p: { x: number; y: number }) =>
        `(${p.x.toFixed(0)}, ${p.y.toFixed(0)})`;
</script>

<LayerRow
    label="Line {n}"
    name="Line {n}"
    selected={current}
    visible={shown}
    {onselect}
    onpointerenter={() => onhighlight(true)}
    onpointerleave={() => onhighlight(false)}
    onfocusin={() => onhighlight(true)}
    onfocusout={() => onhighlight(false)}
>
    {#snippet icons()}
        <IconButton
            size="icon-xs"
            label={shown ? "Hide" : "Show"}
            data-sticky="true"
            onclick={ontoggleshown}
        >
            {#if shown}<View />{:else}<ViewOff />{/if}
        </IconButton>
        <IconButton size="icon-xs" label="Delete line {n}" onclick={ondelete}>
            <TrashCan />
        </IconButton>
    {/snippet}
    <p
        class="ps-(--row-indent) pe-2 pb-1 text-helper-text-01 text-text-secondary tabular-nums"
    >
        {length} · {point(line.start)} – {point(line.end)}
    </p>
</LayerRow>
