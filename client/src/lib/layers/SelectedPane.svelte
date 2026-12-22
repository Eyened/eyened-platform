<!--
@component
The selected item's options under the Layers list: a fixed header, then a scrolling body. Nothing selected says how to select.
-->
<script lang="ts">
    import type {
        LayersTarget,
        Workspace,
    } from "$lib/workspace/workspace.svelte";
    import { getContext } from "svelte";
    import DeleteSelected from "./DeleteSelected.svelte";
    import { focusAfterDelete, focusAfterLineDelete } from "./focusAfterDelete";
    import AiGridPane from "./pane/AiGridPane.svelte";
    import AngioPane from "./pane/AngioPane.svelte";
    import BlendPane from "./pane/BlendPane.svelte";
    import GridPane from "./pane/GridPane.svelte";
    import LinePane from "./pane/LinePane.svelte";
    import LocalizerPane from "./pane/LocalizerPane.svelte";
    import PointsetPane from "./pane/PointsetPane.svelte";
    import ProjectionPane from "./pane/ProjectionPane.svelte";
    import SegmentationPane from "./pane/SegmentationPane.svelte";

    import { panelOf, type LayerPanel } from "./layerSections";
    import { sectionOf } from "./selectedObject";

    let { target, panel }: { target: LayersTarget; panel: LayerPanel } =
        $props();
    const workspace = getContext<Workspace>("workspace");
    const uid = $props.id();
    const selected = $derived.by(() => {
        // Each panel's pane shows only what its rows select.
        const s = target.selection.value;
        return s && panelOf(sectionOf(s)) === panel ? s : null;
    });
    const projection = $derived(
        selected?.kind === "projection"
            ? target.projectionSources.find(
                  ({ octPublicId }) => octPublicId === selected.octId,
              )
            : undefined,
    );
    // What the pane is for: another item gets a fresh pane, so its save state isn't announced as a change.
    const shown = $derived.by(() => {
        const s = selected;
        switch (s?.kind) {
            case "segmentation":
                return s.item;
            case "line":
                return s.line;
            case "grid":
            case "pointset":
                return s.id;
            case "projection":
                return s.octId;
            default:
                return s?.kind;
        }
    });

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
        deleter?.ask(
            selected,
            target,
            selected.kind === "line"
                ? () =>
                      focusAfterLineDelete(
                          target.viewerContext,
                          workspace,
                          focusNext,
                      )
                : selected.kind === "blend"
                  ? () => target.viewerContext.focus()
                  : focusNext,
        );
    }
</script>

{#if !selected}
    <p class="px-4 py-3 text-body-compact-01 text-text-secondary">
        {panel === "segmentations"
            ? "Click a segmentation in the list above, or on the image with the Cursor (V), to see its options."
            : "Click a row in the list above, or a grid, line or point on the image with the Cursor (V), to see its options."}
    </p>
{:else}
    <section aria-labelledby="{uid}-name" class="flex min-h-0 flex-1 flex-col">
        {#key shown}
            {#if selected.kind === "segmentation"}
                <SegmentationPane
                    id="{uid}-name"
                    item={selected.item}
                    remove={askDelete}
                />
            {:else if selected.kind === "grid"}
                <GridPane
                    id="{uid}-name"
                    gridId={selected.id}
                    grids={target.grids.list()}
                    remove={askDelete}
                />
            {:else if selected.kind === "aiGrid"}
                <AiGridPane
                    id="{uid}-name"
                    image={target.viewerContext.image}
                />
            {:else if selected.kind === "pointset"}
                <PointsetPane
                    id="{uid}-name"
                    pointsetId={selected.id}
                    remove={askDelete}
                />
            {:else if selected.kind === "line"}
                <LinePane
                    id="{uid}-name"
                    line={selected.line}
                    lines={selected.lines}
                    scale={target.scale}
                    remove={askDelete}
                />
            {:else if selected.kind === "localizer"}
                <LocalizerPane id="{uid}-name" localizer={target.localizer} />
            {:else if selected.kind === "angio"}
                <AngioPane
                    id="{uid}-name"
                    viewerContext={target.viewerContext}
                />
            {:else if selected.kind === "blend"}
                <BlendPane
                    id="{uid}-name"
                    blend={selected.blend}
                    remove={askDelete}
                />
            {:else if projection}
                <ProjectionPane id="{uid}-name" source={projection} />
            {/if}
        {/key}
    </section>
{/if}
<DeleteSelected bind:this={deleter} />
