import { formAnnotations } from "$lib/data";
import { pairCount } from "$lib/layers/pointsets";
import { instanceIdFromImageId } from "$lib/viewer-window/viewerViewState";
import type { ImageGET } from "../../types/openapi_types";
import type { RegistrationView } from "./workspace.svelte";

export type PickMeta = Pick<
    ImageGET,
    "patient" | "laterality" | "modality" | "nr_of_frames"
>;

// ASSUMPTION: an OCT's B-scans, or any image with more than one frame, is a volume; its `_proj` en-face image isn't.
function isVolume(imageId: string, meta: PickMeta): boolean {
    return (
        !imageId.endsWith("_proj") &&
        (meta.modality === "OCT" || (meta.nr_of_frames ?? 1) > 1)
    );
}

/** Why an image can't go into the registration view's selected cell; null when it can. Every image must be of Fixed's patient and eye. */
export function cantPickReason(
    imageId: string,
    meta: PickMeta | null,
    view: Pick<RegistrationView, "fixed" | "moving" | "target">,
    fixedMeta: PickMeta | null,
): string | null {
    const other = view.target === "fixed" ? "moving" : "fixed";
    if (imageId === view[other]) return other === "fixed" ? "Fixed" : "Moving";
    if (!meta || !fixedMeta) return null;
    if (meta.patient.id !== fixedMeta.patient.id) return "Other patient";
    if ((meta.laterality ?? null) !== (fixedMeta.laterality ?? null))
        return "Other eye";
    return isVolume(imageId, meta) ? "OCT volume" : null;
}

/** An image while the registration view is open: what its Images row's end slot says (Fixed, Moving, its pairs with Fixed, or why it can't be picked), and why it can't go into the selected cell. */
export function viewPickStatus(
    imageId: string,
    view: RegistrationView,
    instanceFor: (imageId: string) => PickMeta | null,
): { label: string; reason: string | null } {
    const reason = cantPickReason(
        imageId,
        instanceFor(imageId),
        view,
        instanceFor(view.fixed),
    );
    if (imageId === view.fixed) return { label: "Fixed", reason };
    if (imageId === view.moving) return { label: "Moving", reason };
    if (reason) return { label: reason, reason };
    const pairs = pairCount(
        view.id === null
            ? view.unsaved
            : formAnnotations.get(view.id)?.form_data,
        instanceIdFromImageId(view.fixed),
        instanceIdFromImageId(imageId),
    );
    const label =
        pairs === 0 ? "" : `${pairs} ${pairs === 1 ? "pair" : "pairs"}`;
    return { label, reason: null };
}
