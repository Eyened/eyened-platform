<!--
@component
The selected item's options under the Layers list: a fixed header, then a scrolling body. Nothing selected says what to do.
It owns the delete dialogs: a delete empties the selection and unmounts the body, so a dialog there would go before its "Deleted" state and its close.
-->
<script lang="ts">
    import { formAnnotations } from "$lib/data";
    import type { Segmentation } from "$lib/viewer-window/panelSegmentation/segmentationContext.svelte";
    import type { LayersTarget } from "$lib/workspace/workspace.svelte";
    import type { FormAnnotationGET } from "../../types/openapi_types";
    import { focusAfterDelete } from "./focusAfterDelete";
    import GridDeleteModal from "./GridDeleteModal.svelte";
    import AngioPane from "./pane/AngioPane.svelte";
    import GridPane from "./pane/GridPane.svelte";
    import LinePane from "./pane/LinePane.svelte";
    import LocalizerPane from "./pane/LocalizerPane.svelte";
    import PointsetPane from "./pane/PointsetPane.svelte";
    import ProjectionPane from "./pane/ProjectionPane.svelte";
    import SegmentationPane from "./pane/SegmentationPane.svelte";
    import RegistrationDeleteModal from "./RegistrationDeleteModal.svelte";
    import SegmentationDeleteModal from "./SegmentationDeleteModal.svelte";

    import type { LayerPanel } from "./layerSections";

    let { target, panel }: { target: LayersTarget; panel: LayerPanel } =
        $props();
    // Each panel's pane shows only what its rows select.
    const KIND_PANEL = {
        segmentation: "segmentations",
        grid: "overlays",
        line: "overlays",
        localizer: "overlays",
        projection: "overlays",
        angio: "overlays",
        pointset: "display",
    } as const;
    const uid = $props.id();
    const selected = $derived.by(() => {
        const s = target.selection.value;
        return s && KIND_PANEL[s.kind] === panel ? s : null;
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

    // The item being deleted, captured when Delete is pressed; it outlives the selection.
    type Deleting =
        | { kind: "segmentation"; segmentation: Segmentation }
        | { kind: "grid"; grid: FormAnnotationGET }
        | { kind: "pointset"; registration: FormAnnotationGET };
    let deleting: Deleting | null = $state.raw(null);
    let open = $state(false);
    let fallback = () => {};

    /** Read before the row goes: the selected row, else its type's section header. */
    function captureFocus(section: string) {
        const list = document.querySelector("[data-layers-list]");
        fallback = focusAfterDelete(
            list?.querySelector("[data-layer-row].selected") ?? null,
            list?.querySelector(`[data-layer-section="${section}"]`) ?? null,
        );
    }

    function askDelete() {
        const s = selected;
        if (!s) return;
        if (s.kind === "line") {
            captureFocus("distance");
            s.lines.remove(s.line);
            fallback();
            return;
        }
        if (s.kind === "segmentation") {
            captureFocus("segmentations");
            deleting = {
                kind: "segmentation",
                segmentation: s.item.segmentation,
            };
        } else if (s.kind === "grid" || s.kind === "pointset") {
            const annotation = formAnnotations.get(s.id);
            if (!annotation) return;
            captureFocus(s.kind === "grid" ? "etdrs" : "registration");
            deleting =
                s.kind === "grid"
                    ? { kind: "grid", grid: annotation }
                    : { kind: "pointset", registration: annotation };
        } else return;
        open = true;
    }
</script>

{#if !selected}
    <p class="px-4 py-3 text-body-compact-01 text-text-secondary">
        Select a layer to see its options.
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
                    remove={askDelete}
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
            {:else if projection}
                <ProjectionPane id="{uid}-name" source={projection} />
            {/if}
        {/key}
    </section>
{/if}
{#if deleting?.kind === "segmentation"}
    <SegmentationDeleteModal
        segmentation={deleting.segmentation}
        segmentationContext={target.mainViewerContext.segmentationContext}
        bind:open
        onfallback={() => fallback()}
    />
{:else if deleting?.kind === "grid"}
    <GridDeleteModal
        grid={deleting.grid}
        grids={target.grids}
        bind:open
        onfallback={() => fallback()}
    />
{:else if deleting?.kind === "pointset"}
    <RegistrationDeleteModal
        registration={deleting.registration}
        bind:open
        onfallback={() => fallback()}
    />
{/if}
