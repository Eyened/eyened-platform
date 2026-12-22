<!--
@component
Overlays › Blend for a viewport that has one: a single row with the other image or the series, its mode as a tag, an eye that hides the other image, and Remove.
-->
<script lang="ts">
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import { Tag } from "$lib/components/ui/tag/index.js";
    import type {
        LayersTarget,
        Workspace,
    } from "$lib/workspace/workspace.svelte";
    import Subtract from "carbon-icons-svelte/lib/Subtract.svelte";
    import View from "carbon-icons-svelte/lib/View.svelte";
    import ViewOff from "carbon-icons-svelte/lib/ViewOff.svelte";
    import { getContext } from "svelte";
    import CantDrawIcon from "./CantDrawIcon.svelte";
    import LayerRow from "./LayerRow.svelte";
    import LayerSection from "./LayerSection.svelte";
    import { eyeSuffix } from "./pointsets";
    import { removeBlend } from "./removeBlend";
    import { MODE_NAMES } from "./viewportBlend.svelte";

    let {
        layers,
        open,
        ontoggle,
    }: { layers: LayersTarget; open: boolean; ontoggle: () => void } = $props();

    const workspace = getContext<Workspace>("workspace");
    const { blend, selection, viewerContext } = $derived(layers);
    const selected = $derived(selection.value?.kind === "blend");

    function remove() {
        removeBlend(blend, selection, workspace);
        viewerContext.focus();
    }
</script>

<LayerSection
    title="Blend{eyeSuffix(viewerContext.image.instance.laterality)}"
    count={1}
    {open}
    {ontoggle}
>
    <LayerRow
        label="Blend, {blend.name}"
        name={blend.name}
        nameLabel="Blend, {blend.name}"
        {selected}
        visible={!blend.hidden}
        onselect={() =>
            selection.select(selected ? null : { kind: "blend", blend })}
    >
        {#snippet tags()}
            <Tag>{MODE_NAMES[blend.mode]}</Tag>
            {#if blend.cause}<CantDrawIcon cause={blend.cause.text} />{/if}
        {/snippet}
        {#snippet icons()}
            <IconButton
                size="icon-xs"
                label={blend.hidden ? "Show blend" : "Hide blend"}
                data-sticky="true"
                onclick={() => (blend.hidden = !blend.hidden)}
            >
                {#if blend.hidden}<ViewOff />{:else}<View />{/if}
            </IconButton>
            <IconButton size="icon-xs" label="Remove blend" onclick={remove}
                ><Subtract /></IconButton
            >
        {/snippet}
    </LayerRow>
</LayerSection>
