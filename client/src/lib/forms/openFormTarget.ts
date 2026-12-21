import {
    formAnnotations,
    formSchemas,
    instances,
} from "$lib/data/stores.svelte";
import { instanceIdFromImageId } from "$lib/viewer-window/viewerViewState";
import { targetOf, targetText } from "./formTargets";

/** What a form is about, worked out from the images open now. */
export interface OpenFormTarget {
    /** Its open images; an OCT's volume and its projection are both in it. */
    imageIds: readonly string[];
    /** "OD · CF · 2024-03-12", with the patient first when two are open. */
    name: string;
}

/** With none of its images open, a form still gets its name from the images the client knows; null when it knows none of them. */
export function openFormTarget(
    formId: number | null | undefined,
    catalogue: readonly string[],
): OpenFormTarget | null {
    const form = formId == null ? undefined : formAnnotations.get(formId);
    const schema = form && formSchemas.get(form.form_schema_id);
    if (!form || !schema) return null;
    const open = catalogue.flatMap((imageId) => {
        const instance = instances.get(instanceIdFromImageId(imageId));
        return instance ? [{ imageId, instance }] : [];
    });
    const here = targetOf(form, schema, open);
    const target =
        here ??
        targetOf(
            form,
            schema,
            instances.map((instance) => ({ imageId: instance.id, instance })),
        );
    if (!target) return null;
    const patients = new Set(open.map(({ instance }) => instance.patient.id));
    patients.add(target.patientId);
    return {
        imageIds: here?.imageIds ?? [],
        name: targetText(target, patients.size > 1),
    };
}
