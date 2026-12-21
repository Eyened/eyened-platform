<!--
@component
Deletes a selected object: a line at once, the others once their dialog is confirmed. A blend is removed at once.
Mount it outside what shows the selection: a delete empties the selection, and a dialog in there would go before its "Deleted" state and its close.
-->
<script lang="ts">
    import { formAnnotations } from "$lib/data";
    import type { Segmentation } from "$lib/viewer-window/panelSegmentation/segmentationContext.svelte";
    import type {
        LayersTarget,
        Workspace,
    } from "$lib/workspace/workspace.svelte";
    import { getContext } from "svelte";
    import type { FormAnnotationGET } from "../../types/openapi_types";
    import GridDeleteModal from "./GridDeleteModal.svelte";
    import type { Selected } from "./layerSelection.svelte";
    import { deleteLine } from "./objectHistory";
    import { removeBlend } from "./removeBlend";
    import RegistrationDeleteModal from "./RegistrationDeleteModal.svelte";
    import SegmentationDeleteModal from "./SegmentationDeleteModal.svelte";

    const workspace = getContext<Workspace>("workspace");

    // The item being deleted, captured when Delete is pressed; it outlives the selection.
    type Deleting = { layers: LayersTarget } & (
        | { kind: "segmentation"; segmentation: Segmentation }
        | { kind: "grid"; grid: FormAnnotationGET }
        | { kind: "pointset"; registration: FormAnnotationGET }
    );
    let deleting: Deleting | null = $state.raw(null);
    let open = $state(false);
    let focusNext = () => {};

    /** Deletes an object of a viewport, or asks first. `focus` moves focus once the object and its controls are gone. */
    export function ask(
        selected: Selected,
        layers: LayersTarget,
        focus: () => void,
    ): void {
        focusNext = focus;
        switch (selected.kind) {
            case "line":
                deleteLine(
                    layers.viewerContext.image.history,
                    selected.line,
                    selected.lines,
                );
                focus();
                return;
            case "blend":
                removeBlend(selected.blend, layers.selection, workspace);
                focus();
                return;
            case "aiGrid":
            case "localizer":
            case "projection":
            case "angio":
                return;
            case "segmentation":
                deleting = {
                    kind: "segmentation",
                    segmentation: selected.item.segmentation,
                    layers,
                };
                break;
            case "grid":
            case "pointset": {
                const annotation = formAnnotations.get(selected.id);
                if (!annotation) return;
                deleting =
                    selected.kind === "grid"
                        ? { kind: "grid", grid: annotation, layers }
                        : {
                              kind: "pointset",
                              registration: annotation,
                              layers,
                          };
            }
        }
        open = true;
    }
</script>

{#if deleting?.kind === "segmentation"}
    <SegmentationDeleteModal
        segmentation={deleting.segmentation}
        segmentationContext={deleting.layers.mainViewerContext
            .segmentationContext}
        bind:open
        onfallback={() => focusNext()}
    />
{:else if deleting?.kind === "grid"}
    <GridDeleteModal
        grid={deleting.grid}
        grids={deleting.layers.grids}
        bind:open
        onfallback={() => focusNext()}
    />
{:else if deleting?.kind === "pointset"}
    <RegistrationDeleteModal
        registration={deleting.registration}
        bind:open
        onfallback={() => focusNext()}
    />
{/if}
