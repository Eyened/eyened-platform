import { formAnnotations } from "$lib/data";
import type { GlobalContext } from "$lib/data/globalContext.svelte";
import { toggleInSet } from "$lib/utils";
import { getSegmentationKey } from "$lib/viewer-window/panelSegmentation/segmentationContext.svelte";
import type { LayersTarget } from "$lib/workspace/workspace.svelte";
import { AI_GRID, gridRowName } from "./gridLayers.svelte";
import type { LayerSectionId } from "./layerSections";
import type { Selected } from "./layerSelection.svelte";
import { octLabel } from "./octLabel";
import { eyeSuffix } from "./pointsets";
import { authorName } from "$lib/viewer-window/panelSegmentation/segmentationUtils";

/** The section that lists a selected object. */
export function sectionOf(selected: Selected): LayerSectionId {
    switch (selected.kind) {
        case "segmentation":
            return "segmentations";
        case "grid":
        case "aiGrid":
            return "etdrs";
        case "pointset":
            return "registration";
        case "line":
            return "distance";
        case "localizer":
        case "projection":
        case "angio":
        case "blend":
            return selected.kind;
    }
}

/** A selected object's name for the options bar, where no list heading says its type. A segmentation goes by its feature. */
export function selectedName(
    selected: Selected,
    layers: LayersTarget,
    me: number,
): string {
    switch (selected.kind) {
        case "segmentation":
            return selected.item.segmentation.feature.name;
        case "grid": {
            const grid = formAnnotations.get(selected.id);
            return grid
                ? `ETDRS grid · ${gridRowName(grid, layers.grids.list(), me)}`
                : "";
        }
        case "aiGrid":
            return "AI grid";
        case "pointset": {
            const registration = formAnnotations.get(selected.id);
            const eye = eyeSuffix(
                layers.viewerContext.image.instance.laterality,
            );
            return registration
                ? `Registration · ${authorName(registration, me)} · ${selected.id}${eye}`
                : "";
        }
        case "line":
            return `Line ${selected.lines.numberOf(selected.line)}`;
        case "localizer":
            return "Localizer lines";
        case "projection": {
            const oct = layers.projectionSources.find(
                (s) => s.octPublicId === selected.octId,
            );
            return oct
                ? `En-face projection · ${octLabel(
                      oct.octPublicId,
                      oct.manager.octImage.depth,
                      layers.viewerContext.viewerWindowContext.twins.get(
                          oct.octPublicId,
                      ),
                  )}`
                : "En-face projection";
        }
        case "angio":
            return "Angio flow";
        case "blend":
            return `Blend · ${selected.blend.name}`;
    }
}

/** Whether the grader can move or delete a selected object here: not another grader's, the AI's, a grid linked from another image, a blend (it is removed, not deleted), or what an OCT draws. */
export function canEditSelected(
    selected: Selected,
    layers: LayersTarget,
    globalContext: Pick<GlobalContext, "canEdit">,
): boolean {
    switch (selected.kind) {
        case "line":
            return true;
        case "aiGrid":
        case "localizer":
        case "projection":
        case "angio":
        case "blend":
            return false;
        case "segmentation":
            return globalContext.canEdit(selected.item.segmentation);
        case "grid":
        case "pointset": {
            const annotation = formAnnotations.get(selected.id);
            if (!annotation || !globalContext.canEdit(annotation)) return false;
            return (
                selected.kind === "pointset" ||
                annotation.image_id == layers.viewerContext.image.instance.id
            );
        }
    }
}

/** Why a drag can't move a line, grid or registration here; null when it can. */
export function cantMoveReason(
    selected: Selected,
    layers: LayersTarget,
    globalContext: Pick<GlobalContext, "canEdit">,
): string | null {
    if (canEditSelected(selected, layers, globalContext)) return null;
    if (selected.kind === "aiGrid") return "The AI's grid can't be moved.";
    if (selected.kind !== "grid" && selected.kind !== "pointset") return null;
    const annotation = formAnnotations.get(selected.id);
    if (!annotation) return null;
    if (globalContext.canEdit(annotation))
        return "This grid is on another image. Move it there.";
    return `Another grader's ${selected.kind === "grid" ? "grid" : "registration"} can't be moved.`;
}

/** Whether a selected object's eye is open in its viewport. */
export function isSelectedShown(
    selected: Selected,
    layers: LayersTarget,
): boolean {
    const { hidden, segmentationContext } = layers.mainViewerContext;
    switch (selected.kind) {
        case "segmentation":
            return segmentationContext.shownSegmentations.has(
                getSegmentationKey(selected.item.segmentation),
            );
        case "grid":
            return layers.grids.isShown(selected.id);
        case "aiGrid":
            return layers.grids.isShown(AI_GRID);
        case "pointset":
            return layers.mainViewerContext.shownPointsets.has(selected.id);
        case "line":
            return !hidden.has(selected.line);
        case "localizer":
            return layers.localizer.shown;
        case "projection":
            return layers.viewerContext.projectionOf(selected.octId).shown;
        case "angio":
            return layers.viewerContext.angioShown;
        case "blend":
            return !selected.blend.hidden;
    }
}

/** Opens or closes a selected object's eye. */
export function toggleSelectedShown(
    selected: Selected,
    layers: LayersTarget,
): void {
    const { hidden, segmentationContext } = layers.mainViewerContext;
    const { grids, viewerContext } = layers;
    switch (selected.kind) {
        case "segmentation":
            segmentationContext.toggleShowSegmentation(
                selected.item.segmentation,
            );
            return;
        case "grid":
            grids.setShown(selected.id, !grids.isShown(selected.id));
            return;
        case "aiGrid":
            grids.setShown(AI_GRID, !grids.isShown(AI_GRID));
            return;
        case "pointset":
            toggleInSet(layers.mainViewerContext.shownPointsets, selected.id);
            return;
        case "line":
            toggleInSet(hidden, selected.line);
            return;
        case "localizer":
            layers.localizer.toggle();
            return;
        case "projection":
            viewerContext.setProjection(selected.octId, {
                shown: !isSelectedShown(selected, layers),
            });
            return;
        case "angio":
            viewerContext.angioShown = !viewerContext.angioShown;
            return;
        case "blend":
            selected.blend.hidden = !selected.blend.hidden;
            return;
    }
}
