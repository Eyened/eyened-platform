import { formAnnotations } from "$lib/data";
import type { ImagePoint, PointList } from "$lib/forms/pointSchema";
import { formAnnotationSaver } from "$lib/saving/formAnnotationSavers";
import type { AbstractImage } from "$lib/webgl/abstractImage";
import { recordMove } from "./objectHistory";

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
export const edited = new WeakMap<AbstractImage, Set<number>>();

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
            can: () =>
                formAnnotations.get(gridId)?.image_id === image.instance.id,
        },
    );
}
