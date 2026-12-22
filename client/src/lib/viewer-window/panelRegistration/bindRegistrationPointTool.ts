import {
    createFormAnnotation,
    formAnnotations,
    putFormAnnotationValue,
} from "$lib/data";
import { DebouncedSaver } from "$lib/saving/debouncedSaver.svelte";
import {
    formAnnotationSaver,
    formAnnotationSavers,
} from "$lib/saving/formAnnotationSavers";
import type { RevealTarget, Saver } from "$lib/saving/saveTracker.svelte";
import {
    analyzePointSchema,
    type ImagePoint,
    getPointsForImage,
    setPointsForImage,
} from "$lib/forms/pointSchema";
import type { JSONSchema } from "$lib/forms/schemaType";
import type { PointMarkerStyle } from "$lib/config/clientDefaults";
import { PointTool } from "$lib/viewer/tools/PointTool.svelte";
import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
import type {
    NewRegistration,
    Workspace,
} from "$lib/workspace/workspace.svelte";
import { registrationSchemaId } from "$lib/layers/pointsets";

const REGISTRATION_POINTS: JSONSchema = {
    type: "array",
    items: {
        oneOf: [
            {
                type: "object",
                properties: {
                    x: { type: "number" },
                    y: { type: "number" },
                    index: { type: ["number", "null"] },
                },
                required: ["x", "y"],
            },
            { type: "null" },
        ],
    },
};

function registrationAnalysis(schema: JSONSchema) {
    const withMarker = (value: JSONSchema): JSONSchema => ({
        ...value,
        type: "object",
        "x-eyened-widget": "keypoint",
    });
    const analyzed =
        analyzePointSchema(withMarker(schema)) ??
        analyzePointSchema(
            withMarker({ additionalProperties: REGISTRATION_POINTS }),
        );
    if (analyzed && analyzed.coordinateSpace === "enface2d") {
        return { ...analyzed, coordinateSpace: "oct" as const };
    }
    return analyzed;
}

/** Where a registration's failed save is shown: its pointset on the image it was edited on. */
function targetOf(annotationId: number, imageId: string): RevealTarget {
    return {
        to: "layers",
        section: "registration",
        imageId,
        item: { kind: "pointset", id: annotationId },
    };
}

function saverOf(annotationId: number, imageId: string) {
    return formAnnotationSaver(
        annotationId,
        "registration",
        targetOf(annotationId, imageId),
    );
}

/** Writes a registration's whole form data to the store and saves it, edited on this image. */
export function saveRegistration(
    annotationId: number,
    imageId: string,
    formData: unknown,
): Saver | undefined {
    const existing = formAnnotations.get(annotationId);
    if (!existing) return;
    formAnnotations.set(annotationId, { ...existing, form_data: formData });
    const saver = saverOf(annotationId, imageId);
    saver.edit(formData);
    return saver;
}

/** Each New registration counts as its own item in the header and the toast. */
let newCount = 0;

/**
 * A New registration's complete pair, or a moved point. The first send creates the registration on Fixed's image in one request, and the view then shows it by its id.
 * Its saver goes on after that, also once the view has gone: what was edited while the create was on its way, or after it failed, is sent next as the whole registration.
 */
export function createRegistration(
    workspace: Workspace,
    fixed: {
        id: string;
        patient: { id: number };
        study?: { id: number } | null;
        laterality?: string | null;
    },
    subTaskId: number | undefined,
    imageId: string,
    formData: unknown,
): Saver | undefined {
    const schemaId = registrationSchemaId();
    const view = workspace.registrationView;
    if (schemaId === undefined || !view || view.id !== null) return;
    let create = view.create;
    if (!create) {
        let latest: unknown;
        const saver = new DebouncedSaver<unknown>({
            kind: "registration",
            group: `new-registration-${++newCount}`,
            target: {
                to: "layers",
                section: "registration",
                imageId,
                item: { kind: "new registration" },
            },
            delay: 0,
            send: async (value) => {
                if (made.id !== null)
                    return putFormAnnotationValue(made.id, value);
                const stored = await createFormAnnotation({
                    form_schema_id: schemaId,
                    patient_id: fixed.patient.id,
                    study_id: fixed.study?.id ?? undefined,
                    image_id: fixed.id,
                    laterality: (fixed.laterality ?? undefined) as
                        | "L"
                        | "R"
                        | undefined,
                    sub_task_id: subTaskId,
                    form_data: value,
                });
                const id = stored.id as number;
                made.id = id;
                // From now on it saves as any registration, by this saver.
                formAnnotationSavers.set(id, saver);
                saver.target = targetOf(id, imageId);
                const existing = formAnnotations.get(id);
                if (existing && latest !== value)
                    formAnnotations.set(id, { ...existing, form_data: latest });
                workspace.created(id, made);
            },
        });
        const made: NewRegistration = {
            id: null,
            saver,
            edit(formData) {
                latest = formData;
                saver.edit(formData);
            },
        };
        create = made;
    }
    // A point held while the create was answered is saved as its tool is taken down, where Svelte still shows the view as it was before.
    if (create.id !== null)
        return saveRegistration(create.id, imageId, formData);
    workspace.holdUnsaved(formData, create);
    create.edit(formData);
    return create.saver;
}

export function bindRegistrationPointTool(args: {
    viewerContext: ViewerContext;
    /** Null for a New registration: its points come through `sync`, and a moved point goes to `unsaved`. */
    annotationId: number | null;
    /** A New registration's pairs so far, and where its whole form data goes after a point is moved. */
    unsaved?: { formData(): unknown; save(formData: unknown): void };
    schema: JSONSchema;
    canEdit: boolean;
    pointMarker: { style: PointMarkerStyle; radius: number; color: string };
    /** In the registration view: a click's point goes to its pair, not to this list. */
    place?: (point: ImagePoint) => void;
    onPressPoint?: (index: number) => void;
    /** A saved change to this image's points, as the whole registration before and after it. */
    record?: (from: unknown, to: unknown) => void;
}): {
    tool: PointTool | undefined;
    dispose: () => void;
    sync: (formData: unknown) => void;
} {
    const analysis = registrationAnalysis(args.schema);
    if (!analysis)
        return { tool: undefined, dispose: () => {}, sync: () => {} };
    const publicId = args.viewerContext.image.instance.id;
    const annotationId = args.annotationId;
    // A failed save shows on the pointset's pane; Retry or the next move saves the whole set again.
    const saver =
        annotationId === null
            ? null
            : saverOf(annotationId, args.viewerContext.image.image_id);
    // This tool's own last write, so its echo from the store is not taken back in mid-drag.
    let lastWritten: unknown;
    // This image's points before the drag being written, for its undo step.
    let startPoints: ReturnType<typeof getPointsForImage> | undefined;
    const write = (
        points: ReturnType<typeof getPointsForImage>,
        persist: boolean,
    ) => {
        if (annotationId === null || !saver) {
            if (!persist || !args.unsaved) return;
            const next = setPointsForImage(
                args.unsaved.formData(),
                publicId,
                points,
                analysis,
            );
            lastWritten = next;
            args.unsaved.save(next);
            return;
        }
        const existing = formAnnotations.get(annotationId);
        if (!existing) return;
        startPoints ??= getPointsForImage(
            existing.form_data,
            publicId,
            analysis,
        );
        const next = setPointsForImage(
            existing.form_data,
            publicId,
            points,
            analysis,
        );
        lastWritten = next;
        formAnnotations.set(annotationId, { ...existing, form_data: next });
        if (!persist) return;
        saver.edit(next);
        const from = setPointsForImage(next, publicId, startPoints, analysis);
        startPoints = undefined;
        args.record?.(from, next);
    };
    const tool = new PointTool({
        canEdit: args.canEdit,
        label: "registration",
        pointStyle: args.pointMarker.style,
        radius: args.pointMarker.radius,
        color: args.pointMarker.color,
        cardinality: analysis.cardinality,
        sparse: analysis.sparse,
        coordinateSpace: analysis.coordinateSpace,
        onChange: (points) => write(points, false),
        onPersist: (points) => write(points, true),
        dragThresholdPx: 0,
        place: args.place,
        onPressPoint: args.onPressPoint,
    });
    const existing =
        annotationId === null
            ? undefined
            : formAnnotations.get(annotationId)?.form_data;
    tool.points = getPointsForImage(existing, publicId, analysis);
    const removeOverlay = args.viewerContext.addOverlay(tool);
    return {
        tool,
        dispose: () => {
            tool.destroy();
            removeOverlay();
        },
        // Another viewport's edit of this image, so this tool's next edit starts from it.
        sync: (formData) => {
            if (formData === lastWritten) return;
            startPoints = undefined;
            tool.points = getPointsForImage(formData, publicId, analysis);
        },
    };
}
