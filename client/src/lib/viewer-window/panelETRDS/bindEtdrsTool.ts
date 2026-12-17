import { formAnnotations } from "$lib/data";
import type { ImagePoint, PointList } from "$lib/forms/pointSchema";
import { recordMove } from "$lib/layers/objectHistory";
import type { AbstractImage } from "$lib/webgl/abstractImage";
import { formAnnotationSaver } from "$lib/saving/formAnnotationSavers";
import { ETDRS_LANDMARK_COLOUR } from "$lib/viewer/overlays/ETDRSGridItemOverlay.svelte";
import { PointTool } from "$lib/viewer/tools/PointTool.svelte";
import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";

const SLOTS = ["fovea", "disc_edge"] as const;

function isImagePoint(value: unknown): value is ImagePoint {
    return (
        typeof value === "object" &&
        value !== null &&
        typeof (value as ImagePoint).x === "number" &&
        typeof (value as ImagePoint).y === "number"
    );
}

/** A grid's fovea and disc edge as a two-slot point list. */
export function landmarksOf(formData: unknown): PointList {
    const data = (formData ?? {}) as Record<string, unknown>;
    return SLOTS.map((slot) => {
        const value = data[slot];
        return isImagePoint(value) ? value : null;
    });
}

/** Puts a grid's fovea and disc edge in the store, not on the server; returns the data to save, null when the grid is gone. */
export function storeLandmarks(
    gridId: number,
    points: PointList,
): Record<string, unknown> | null {
    const grid = formAnnotations.get(gridId);
    if (!grid) return null;
    const data = { ...(grid.form_data as Record<string, unknown>) };
    SLOTS.forEach((slot, i) => {
        const point = points[i];
        if (point == null) delete data[slot];
        else data[slot] = point;
    });
    formAnnotations.set(gridId, { ...grid, form_data: data });
    return data;
}

/** A grid's saver; a failed save shows on the grid's pane, where Retry sends it again. */
export function gridSaver(gridId: number, imageId: string) {
    return formAnnotationSaver(gridId, "ETDRS grid", {
        to: "layers",
        section: "etdrs",
        imageId,
        item: { kind: "grid", id: gridId },
    });
}

/** Each image's grids with a step in its history. */
const edited = new WeakMap<AbstractImage, Set<number>>();

/** Records a grid's move or reshape in its image's history; undo and redo save the grid too. */
export function recordGridMove(
    image: AbstractImage,
    gridId: number,
    from: PointList,
    to: PointList,
): void {
    edited.set(image, (edited.get(image) ?? new Set()).add(gridId));
    recordMove(
        image.history,
        from,
        to,
        (points) => {
            const data = storeLandmarks(gridId, points);
            if (data) gridSaver(gridId, image.image_id).edit(data);
        },
        // Not once it is deleted, or on an image it is only linked to.
        {
            gridId,
            can: () =>
                formAnnotations.get(gridId)?.image_id === image.instance.id,
        },
    );
}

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
