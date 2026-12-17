import { formAnnotations } from "$lib/data";
import type { PointList } from "$lib/forms/pointSchema";
import {
    edited,
    gridSaver,
    landmarksOf,
    recordGridMove,
    storeLandmarks,
} from "$lib/layers/savedGrid";
import { ETDRS_LANDMARK_COLOUR } from "$lib/viewer/overlays/ETDRSGridItemOverlay.svelte";
import { PointTool } from "$lib/viewer/tools/PointTool.svelte";
import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";

/** Place ETDRS on one viewer for a grid it may write: a two-slot point tool that saves on release. */
export function bindEtdrsTool(args: {
    viewerContext: ViewerContext;
    gridId: number;
}): {
    tool: PointTool;
    dispose: () => void;
    sync: (formData: unknown) => void;
} {
    // Every write of this tool, so a saved write coming back from the store is not taken back mid-drag.
    const written = new WeakSet<object>();
    const saver = gridSaver(args.gridId, args.viewerContext.image.image_id);
    // The grid before the edit in progress; null between edits.
    let before: PointList | null = null;
    const write = (points: PointList, persist: boolean) => {
        before ??= landmarksOf(formAnnotations.get(args.gridId)?.form_data);
        const data = storeLandmarks(args.gridId, points);
        if (!data) return;
        written.add(data);
        if (!persist) return;
        saver.edit(data);
        // Placing a new grid's points is no step, so undo stops at the grid as placed.
        // After an earlier step it is one, or undo and redo would lose the point.
        const { image } = args.viewerContext;
        if (
            before.every((point) => point) ||
            edited.get(image)?.has(args.gridId)
        )
            recordGridMove(image, args.gridId, before, points);
        before = null;
    };
    const tool = new PointTool({
        canEdit: true,
        pointStyle: "cross",
        radius: 16,
        color: ETDRS_LANDMARK_COLOUR,
        cardinality: "list",
        sparse: true,
        // Fovea and disc edge are en-face 2D landmarks, without a B-scan index.
        coordinateSpace: "enface2d",
        slotLabels: ["Fovea", "Disc edge"],
        onChange: (points) => write(points, false),
        onPersist: (points) => write(points, true),
    });
    tool.points = landmarksOf(formAnnotations.get(args.gridId)?.form_data);
    const remove = args.viewerContext.addOverlay(tool);
    return {
        tool,
        dispose: () => {
            tool.destroy();
            remove();
        },
        // Another viewport's edit of this grid, so this tool's next edit starts from it.
        sync: (formData) => {
            if (
                typeof formData === "object" &&
                formData !== null &&
                written.has(formData)
            )
                return;
            tool.points = landmarksOf(formData);
            // A drag Esc cancelled left its start here; the next edit starts from these points.
            before = null;
        },
    };
}
