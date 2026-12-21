import {
    formAnnotations,
    formSchemas,
    instances,
} from "$lib/data/stores.svelte";

/** What a synthetic image is about: OD's colour fundus of one visit, unless `over` says otherwise. */
export const imageAbout = (id: string, over: object = {}) => ({
    id,
    patient: { id: 1, identifier: "P-0001" },
    study: { id: 2, date: "2024-03-12" },
    laterality: "R",
    modality: "ColorFundus",
    device: { manufacturer: "Synthetic", model: "Synthetic" },
    ...over,
});

/** Stores form 9101, about the eye at the visit of `imageAbout` unless `about` says otherwise. */
export function storeForm(entity_type = "StudyEye", about: object = {}): void {
    formSchemas.set(91, { id: 91, name: "Lesions", entity_type } as never);
    formAnnotations.set(9101, {
        id: 9101,
        form_schema_id: 91,
        patient_id: 1,
        study_id: 2,
        laterality: "R",
        creator: { id: 5 },
        ...about,
    } as never);
}

/** Stores form 9101 and one image it is about. */
export function storeFormOf(instanceId: string): void {
    storeForm();
    instances.set(instanceId, imageAbout(instanceId) as never);
}
