import { BUILTIN_VIEWER_FORM_SCHEMA_NAMES } from "$lib/config/builtinFormSchemas";
import { formSchemasByName } from "$lib/data";
import type { LayersTarget } from "$lib/workspace/workspace.svelte";
import { aiGrid } from "./gridLayers.svelte";
import { layerSections, type LayerSectionId } from "./layerSections";
import { eyeRegistrationRows } from "./pointsets";

/** The sections a viewport's image gets, given the task's `layout.hide`. */
export function viewportSections(
    target: LayersTarget,
    hide: readonly string[],
): LayerSectionId[] {
    const { image, viewerWindowContext } = target.viewerContext;
    return layerSections({
        is2D: image.is2D,
        hasEtdrsSchema: formSchemasByName.has(
            BUILTIN_VIEWER_FORM_SCHEMA_NAMES.ETDRS_GRID,
        ),
        hasRegistrationSchema: formSchemasByName.has(
            BUILTIN_VIEWER_FORM_SCHEMA_NAMES.POINTSET_REGISTRATION,
        ),
        blend: target.blend.active,
        projection: target.projectionSources.length > 0,
        localizer: target.localizer.locators().length > 0,
        // The flow attaches after the B-scans show; octaFlowReady makes that change visible here.
        angio:
            image.is3D &&
            (image.hasFlow ||
                viewerWindowContext.octaFlowReady.get(image.instance.id) ===
                    true),
        hide,
    });
}

/** Whether any of these sections has a row, also while it is closed. */
export function hasRows(
    target: LayersTarget,
    sections: readonly LayerSectionId[],
): boolean {
    const { image, index } = target.viewerContext;
    return sections.some((id) => {
        switch (id) {
            case "segmentations": {
                const { modelSegmentations, graderSegmentations } =
                    target.mainViewerContext.segmentationContext;
                return (
                    modelSegmentations.length + graderSegmentations.length > 0
                );
            }
            case "etdrs":
                return target.grids.list().length > 0 || !!aiGrid(image);
            case "registration":
                return eyeRegistrationRows(image.instance).length > 0;
            case "distance":
                return target.distance.lines.some(
                    (line) => line.index === index,
                );
            // The others show only when they have one.
            default:
                return true;
        }
    });
}
