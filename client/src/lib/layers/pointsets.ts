import { BUILTIN_VIEWER_FORM_SCHEMA_NAMES } from "$lib/config/builtinFormSchemas";
import { formAnnotations, formSchemasByName, instances } from "$lib/data";
import {
    annotationMatchesEye,
    groupKey,
    type EyeLaterality,
} from "$lib/viewer-window/panelRegistration/groupOpenImages";
import {
    imageName,
    octPart,
    type ImageMeta,
    type ImageName,
} from "$lib/workspace/imageMeta";
import type { FormAnnotationGET } from "../../types/openapi_types";

/** "patient:eye", the key that groups one eye's images and registrations. */
export function eyeKey(instance: {
    patient: { id: number };
    laterality?: string | null;
}): string {
    return groupKey(
        instance.patient.id,
        (instance.laterality ?? null) as EyeLaterality,
    );
}

/** " · OD" for a right eye, " · OS" for a left one, nothing when the eye is unknown. */
export function eyeSuffix(laterality: string | null | undefined): string {
    return laterality === "R" ? " · OD" : laterality === "L" ? " · OS" : "";
}

/** The point lists in a registration's form data, keyed by public ID. */
function pointLists(formData: unknown): [string, unknown[]][] {
    if (!formData || typeof formData !== "object") return [];
    return Object.entries(formData).filter((e): e is [string, unknown[]] =>
        Array.isArray(e[1]),
    );
}

const placed = (list: unknown[] | undefined, i: number) => list?.[i] != null;

/** Pairs an affine alignment needs. */
export const MIN_PAIRS = 3;

/** Point numbers both images have: the pairs that line them up. */
export function pairCount(formData: unknown, a: string, b: string): number {
    const data = Object.fromEntries(pointLists(formData));
    const length = Math.max(data[a]?.length ?? 0, data[b]?.length ?? 0);
    let pairs = 0;
    for (let i = 0; i < length; i++)
        if (placed(data[a], i) && placed(data[b], i)) pairs++;
    return pairs;
}

/** The registrations with a placed point on both images, newest first. */
export function linkingRegistrations(
    registrations: Iterable<FormAnnotationGET>,
    a: string,
    b: string,
): FormAnnotationGET[] {
    const linking = [...registrations].filter((r) => {
        const data = Object.fromEntries(pointLists(r.form_data));
        const on = (id: string) => data[id]?.some((p) => p != null) ?? false;
        return on(a) && on(b);
    });
    // ASSUMPTION: the highest id is the newest registration.
    return linking.sort((x, y) => y.id - x.id);
}

/** The registration view's Moving: the image with the most pairs with Fixed, the first in strip order on a tie; null when none has a pair. */
export function defaultMoving(
    formData: unknown,
    fixed: string,
    candidates: readonly { imageId: string; instanceId: string }[],
): string | null {
    let best: string | null = null;
    let most = 0;
    for (const c of candidates) {
        if (c.instanceId === fixed) continue;
        const n = pairCount(formData, fixed, c.instanceId);
        if (n > most) {
            best = c.imageId;
            most = n;
        }
    }
    return best;
}

/** What R's list says under a registration's name: each other image with a point, by modality with the year only where a modality repeats, and its pairs with this image. "CF F2 2021 (5), IR (3)", or empty with no other image. */
export function linkedImagesLine(
    formData: unknown,
    thisId: string,
    nameOf: (instanceId: string) => { modality: string; date: string } | null,
): string {
    const linked = pointLists(formData)
        .filter(([id, list]) => id !== thisId && list.some((p) => p != null))
        .map(([id]) => ({ id, name: nameOf(id) }));
    const modalities = [nameOf(thisId), ...linked.map((l) => l.name)].map(
        (name) => name?.modality,
    );
    const repeats = (modality: string) =>
        modalities.filter((m) => m === modality).length > 1;
    return linked
        .map(({ id, name }) => {
            // ASSUMPTION: the year tells a repeated modality apart, as the signed-off storyboard shows.
            const text = !name
                ? id
                : repeats(name.modality)
                  ? `${name.modality} ${name.date.slice(0, 4)}`
                  : name.modality;
            return `${text} (${pairCount(formData, thisId, id)})`;
        })
        .join(", ");
}

/** Which images the registration view opens on: this image and the one with the most pairs with it; with no point on this image, the open pair with the most pairs (the earlier one as Fixed); with no pair there either, this image and an empty Moving. */
export function openingPair(
    formData: unknown,
    here: { imageId: string; instanceId: string },
    open: readonly { imageId: string; instanceId: string }[],
): { fixed: string; moving: string | null } {
    const data = Object.fromEntries(pointLists(formData));
    if (data[here.instanceId]?.some((p) => p != null))
        return {
            fixed: here.imageId,
            moving: defaultMoving(formData, here.instanceId, open),
        };
    // ASSUMPTION: "best pair" is the pair of open images with the most pairs.
    let best = { fixed: here.imageId, moving: null as string | null };
    let most = 0;
    open.forEach((a, i) => {
        for (const b of open.slice(i + 1)) {
            const n = pairCount(formData, a.instanceId, b.instanceId);
            if (n > most) {
                best = { fixed: a.imageId, moving: b.imageId };
                most = n;
            }
        }
    });
    return best;
}

export interface RowsWhere {
    schemaId: number;
    /** This image's public ID. */
    instanceId: string;
    patientId: number;
    laterality: EyeLaterality;
    imageLaterality: (imageId: string) => EyeLaterality | undefined;
}

/** This eye's registrations with points on this image, or created on it; oldest first, authors mixed. */
export function registrationRows(
    annotations: Iterable<FormAnnotationGET>,
    where: RowsWhere,
): FormAnnotationGET[] {
    const rows: FormAnnotationGET[] = [];
    for (const a of annotations) {
        const eye = annotationMatchesEye(
            a as Parameters<typeof annotationMatchesEye>[0],
            where.schemaId,
            where.patientId,
            where.laterality,
            where.imageLaterality,
        );
        if (!eye) continue;
        const here =
            a.image_id === where.instanceId ||
            pointLists(a.form_data).some(
                ([id, list]) =>
                    id === where.instanceId && list.some((p) => p != null),
            );
        if (here) rows.push(a);
    }
    return rows.sort((x, y) => x.id - y.id);
}

/** The registration form schema's id; undefined until the schemas load. */
export function registrationSchemaId(): number | undefined {
    return formSchemasByName.get(
        BUILTIN_VIEWER_FORM_SCHEMA_NAMES.POINTSET_REGISTRATION,
    )?.id;
}

/** The image's eye's registrations to list, reading the stores; none while the registration schema is missing. */
export function eyeRegistrationRows(instance: {
    id: string;
    patient: { id: number };
    laterality?: string | null;
}): FormAnnotationGET[] {
    const schemaId = registrationSchemaId();
    return schemaId === undefined
        ? []
        : registrationRows(formAnnotations.values(), {
              schemaId,
              instanceId: instance.id,
              patientId: instance.patient.id,
              laterality: (instance.laterality ?? null) as EyeLaterality,
              imageLaterality: (id) =>
                  (instances.get(id)?.laterality ?? null) as EyeLaterality,
          });
}

/** Every registration of the image's eye, oldest first: what R's list holds. None while the registration schema is missing. */
export function eyeRegistrations(instance: {
    patient: { id: number };
    laterality?: string | null;
}): FormAnnotationGET[] {
    const schemaId = registrationSchemaId();
    if (schemaId === undefined) return [];
    return [...formAnnotations.values()]
        .filter((a) =>
            annotationMatchesEye(
                a as Parameters<typeof annotationMatchesEye>[0],
                schemaId,
                instance.patient.id,
                (instance.laterality ?? null) as EyeLaterality,
                (id) =>
                    (instances.get(id)?.laterality ?? null) as EyeLaterality,
            ),
        )
        .sort((x, y) => x.id - y.id);
}

/** This eye's loaded 2D images, in strip order. */
export function loadedEyeImages(
    catalogue: readonly string[],
    win: {
        images: ReadonlyMap<string, { is2D: boolean; instance: ImageMeta }>;
        twins: ReadonlyMap<string, string>;
    },
    eye: string,
): ({ id: string } & ImageName)[] {
    return catalogue.flatMap((imageId) => {
        const image = win.images.get(imageId);
        return image?.is2D && eyeKey(image.instance) === eye
            ? [
                  {
                      id: image.instance.id,
                      ...imageName(
                          image.instance,
                          win.twins.get(imageId) ?? "",
                          octPart(imageId, (id) => win.images.has(id)),
                      ),
                  },
              ]
            : [];
    });
}

export type ImageLine = {
    name: string;
    device: string;
    points: string;
    gap: boolean;
};

/**
 * The current registration's details: this image first, then loaded images in strip order, then the rest by public ID.
 * A gap is a point number other images have and this one lacks. Null when nothing is placed yet.
 */
export function imageLines(
    formData: unknown,
    thisId: string,
    loaded: readonly ({ id: string } & ImageName)[],
): ImageLine[] | null {
    const lists = pointLists(formData);
    if (!lists.some(([, list]) => list.some((p) => p != null))) return null;
    const data = Object.fromEntries(lists);
    const length = Math.max(...lists.map(([, list]) => list.length));
    const names = new Map(loaded.map((image) => [image.id, image]));

    const line = (id: string): ImageLine => {
        const image = names.get(id);
        if (id !== thisId && image === undefined)
            return {
                name: `${id} (not loaded)`,
                device: "",
                points: "",
                gap: false,
            };
        const name = id === thisId ? `This ${image?.name ?? id}` : image!.name;
        const device = image?.device ?? "";
        const list = data[id] ?? [];
        const n = list.filter((p) => p != null).length;
        if (n === 0) return { name, device, points: "no points", gap: false };
        const missing: number[] = [];
        for (let i = 0; i < length; i++) {
            const elsewhere = lists.some(
                ([other, l]) => other !== id && placed(l, i),
            );
            if (!placed(list, i) && elsewhere) missing.push(i + 1);
        }
        return missing.length
            ? {
                  name,
                  device,
                  points: `${n} · no ${missing.join(", ")}`,
                  gap: true,
              }
            : {
                  name,
                  device,
                  points: `${n} point${n === 1 ? "" : "s"}`,
                  gap: false,
              };
    };

    const loadedHere = loaded
        .map((image) => image.id)
        .filter((id) => id !== thisId && id in data);
    const unloaded = Object.keys(data)
        .filter((id) => id !== thisId && !names.has(id))
        .sort();
    return [thisId, ...loadedHere, ...unloaded].map(line);
}

/** What R binds in a viewport. */
export interface PointTarget {
    /** The registration R edits here: the registration view's; null in the grid. */
    id: number | null;
    /** R may place and move its points. */
    canEdit: boolean;
    /** Why R can't act here; null when it can, or when the task hides R. */
    reason: string | null;
}

/** R's reason in the grid while no other image of the eye is open. Its list still opens on this eye's registrations. */
export const LONE_IMAGE = "Open a second image of this eye to register";

/** R edits the registration view's registration while armed; in the grid it places nothing, as its list opens the view, and neither does it in the view's Blend. */
export function pointBinding(input: {
    armed: boolean;
    hidden: boolean;
    is2D: boolean;
    /** The registration view's Blend. */
    blend: boolean;
    /** In the grid: no other 2D image of this eye is open. */
    lone: boolean;
    /** The view's New registration, not saved yet: the grader's own. */
    unsaved: boolean;
    selected: FormAnnotationGET | null;
    canEdit: (annotation: FormAnnotationGET) => boolean;
}): PointTarget {
    if (input.hidden) return { id: null, canEdit: false, reason: null };
    if (input.blend)
        return {
            id: null,
            canEdit: false,
            reason: "Registration places points in Fixed and Moving, not in Blend",
        };
    if (!input.is2D)
        return {
            id: null,
            canEdit: false,
            reason: "Registration works on a fundus or en-face image. Select one.",
        };
    if (input.unsaved) return { id: null, canEdit: input.armed, reason: null };
    if (input.lone) return { id: null, canEdit: false, reason: LONE_IMAGE };
    const { selected } = input;
    const editable = selected !== null && input.canEdit(selected);
    return {
        id: selected?.id ?? null,
        canEdit: input.armed && editable,
        reason:
            selected === null || editable
                ? null
                : `Read only: ${selected.creator.name}'s registration. Step through its pairs; placing is off`,
    };
}
