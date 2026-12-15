<!--
@component
The selected item's options under the Layers list: a fixed header, then a scrolling body. Nothing selected says what to do.
-->
<script lang="ts">
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import type { GlobalContext } from "$lib/data/globalContext.svelte";
    import { getContext } from "svelte";
    import type { LayersTarget } from "$lib/workspace/workspace.svelte";
    import TrashCan from "carbon-icons-svelte/lib/TrashCan.svelte";
    import DeleteSelected from "./DeleteSelected.svelte";
    import { focusAfterDelete } from "./focusAfterDelete";
    import AiGridPane from "./pane/AiGridPane.svelte";
    import GridPane from "./pane/GridPane.svelte";
    import LinePane from "./pane/LinePane.svelte";
    import PointsetPane from "./pane/PointsetPane.svelte";
    import SegmentationPane from "./pane/SegmentationPane.svelte";

    import { panelOf, type LayerPanel } from "./layerSections";
    import { canEditSelected, sectionOf } from "./selectedObject";

    let { target, panel }: { target: LayersTarget; panel: LayerPanel } =
        $props();
    const uid = $props.id();
    const globalContext = getContext<GlobalContext>("globalContext");
    const selected = $derived.by(() => {
        // Each panel's pane shows only what its rows select.
        const s = target.selection.value;
        return s && panelOf(sectionOf(s)) === panel ? s : null;
    });
    // Delete shows where the row shows its Delete icon.
    const canDelete = $derived(
        selected !== null && canEditSelected(selected, target, globalContext),
    );
    let deleter: DeleteSelected | undefined = $state();

    function askDelete() {
        if (!selected) return;
        // Read before the row goes: the selected row, else its type's section header.
        const list = document.querySelector("[data-layers-list]");
        const focusNext = focusAfterDelete(
            list?.querySelector("[data-layer-row].selected") ?? null,
            list?.querySelector(
                `[data-layer-section="${sectionOf(selected)}"]`,
            ) ?? null,
        );
        deleter?.ask(selected, target, focusNext);
    }
</script>

{#snippet remove()}
    <IconButton size="icon-xs" label="Delete" onclick={askDelete}
        ><TrashCan /></IconButton
    >
{/snippet}

{#if !selected}
    <p class="px-4 py-3 text-body-compact-01 text-text-secondary">
        Select a layer to see its options.
    </p>
{:else}
    <section aria-labelledby="{uid}-name" class="flex min-h-0 flex-1 flex-col">
        {#if selected.kind === "segmentation"}
            {#key selected.item}
                <SegmentationPane
                    id="{uid}-name"
                    item={selected.item}
                    remove={canDelete ? remove : undefined}
                />
            {/key}
        {:else if selected.kind === "grid"}
            <GridPane
                id="{uid}-name"
                gridId={selected.id}
                remove={canDelete ? remove : undefined}
            />
        {:else if selected.kind === "aiGrid"}
            <AiGridPane id="{uid}-name" image={target.viewerContext.image} />
        {:else if selected.kind === "pointset"}
            <PointsetPane
                id="{uid}-name"
                pointsetId={selected.id}
                remove={canDelete ? remove : undefined}
            />
        {:else}
            <LinePane
                id="{uid}-name"
                line={selected.line}
                lines={selected.lines}
                scale={target.scale}
                {remove}
            />
        {/if}
    </section>
{/if}
<DeleteSelected bind:this={deleter} />
