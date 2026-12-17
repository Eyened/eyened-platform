import { BUILTIN_VIEWER_FORM_SCHEMA_NAMES } from "$lib/config/builtinFormSchemas";
import {
    createFormAnnotation,
    formAnnotations,
    formSchemasByName,
} from "$lib/data";
import type { ImagePoint, PointList } from "$lib/forms/pointSchema";
import { formAnnotationSaver } from "$lib/saving/formAnnotationSavers";
import type { GridPoints } from "$lib/viewer/tools/GridDraft.svelte";
import type { AbstractImage } from "$lib/webgl/abstractImage";
import type { ImageGET } from "../../types/openapi_types";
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

/** A grid's fovea and disc edge as a list of two points, null for one it lacks. */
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

/** Saves a new, whole grid on an image and returns its id. */
export async function createGrid(
    instance: ImageGET,
    subTaskId: number | undefined,
    form_data: GridPoints,
): Promise<number> {
    const schema = formSchemasByName.get(
        BUILTIN_VIEWER_FORM_SCHEMA_NAMES.ETDRS_GRID,
    );
    if (!schema) throw new Error("The ETDRS grid form schema is missing");
    const grid = await createFormAnnotation({
        form_schema_id: schema.id,
        patient_id: instance.patient.id,
        study_id: instance.study?.id ?? undefined,
        image_id: instance.id,
        laterality: instance.laterality ?? undefined,
        sub_task_id: subTaskId,
        form_data,
    });
    return grid.id;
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

/** Records a grid's move or reshape in its image's history; undo and redo save the grid too. */
export function recordGridMove(
    image: AbstractImage,
    gridId: number,
    from: PointList,
    to: PointList,
): void {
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
