<!--
@component
The Overlays row of something an OCT draws on an image, such as its localizer lines: named after the OCT, with an eye. It can be selected only here, not on the image, and it can't be deleted.
-->
<script lang="ts">
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import type { MainViewerContext } from "$lib/viewer/overlays/MainViewerContext.svelte";
    import View from "carbon-icons-svelte/lib/View.svelte";
    import ViewOff from "carbon-icons-svelte/lib/ViewOff.svelte";
    import { getContext, type Snippet } from "svelte";
    import LayerRow from "./LayerRow.svelte";
    import type { Selected } from "./layerSelection.svelte";

    let {
        type,
        name,
        tooltip,
        item,
        selected,
        shown,
        eye,
        shortcut,
        ontoggle,
        tags,
    }: {
        /** The row's type, e.g. "Localizer lines"; its accessible name starts with it. */
        type: string;
        name: string;
        tooltip?: string;
        item: Selected;
        selected: boolean;
        shown: boolean;
        /** What the eye shows and hides, e.g. "localizer lines". */
        eye: string;
        /** The key that does what the eye does. */
        shortcut?: string;
        ontoggle: () => void;
        tags?: Snippet;
    } = $props();

    const { selection } = getContext<MainViewerContext>("mainViewerContext");
</script>

<LayerRow
    label="{type}, {name}"
    {name}
    nameLabel="{type}, {name}"
    {tooltip}
    {selected}
    visible={shown}
    onselect={() => selection.select(selected ? null : item)}
    {tags}
>
    {#snippet icons()}
        <IconButton
            size="icon-xs"
            label="{shown ? 'Hide' : 'Show'} {eye}"
            {shortcut}
            aria-keyshortcuts={shortcut}
            data-sticky="true"
            onclick={ontoggle}
        >
            {#if shown}<View />{:else}<ViewOff />{/if}
        </IconButton>
    {/snippet}
</LayerRow>
