import { goto } from "$app/navigation";
import { ApiError, isOutOfDeclaration } from "$lib/api/client";
import type { Condition } from "$lib/browser/browserContext.svelte";
import { addSubTaskImage, removeSubTaskImage } from "$lib/data/helpers";
import { instances, subtasks } from "$lib/data/stores.svelte";
import { saveTracker } from "$lib/saving/saveTracker.svelte";
import { toast } from "svelte-sonner";
import { instanceIdFromImageId } from "./viewerViewState";

const NOT_APPLIED = "Earlier changes were saved; the rest were not applied.";

export interface AddImagesTarget {
    /** The set to link the new images to; null outside a task or with "Save to the set's images" off. */
    subTaskId: number | null;
    /** The images that were open when the picker opened. */
    opened: readonly string[];
    addInstances: (ids: string[]) => Promise<unknown>;
    /** /view: the address keeps the open images in instances=. */
    rewriteUrl: boolean;
}

/** The address's query with these images in instances=. */
function searchWith(ids: readonly string[]): string {
    // history.replaceState (view-state) is not mirrored into page.url.
    const params = new URLSearchParams(window.location.search);
    // These also open images; instances= now names them.
    for (const name of [
        "form_annotation_ids",
        "segmentation_ids",
        "annotations",
    ])
        params.delete(name);
    params.set("instances", ids.join(","));
    return `?${params.toString()}`.replaceAll("%2C", ",");
}

/** Links the new images to the set when asked, then opens them. It resolves once the links are saved, so the modal doesn't wait for the images to load. */
export async function addImages(
    ids: string[],
    target: AddImagesTarget,
): Promise<void> {
    if (target.subTaskId !== null) await saveLinks(target.subTaskId, ids);
    // ASSUMPTION: a toast, since the modal has closed and the failed images have no viewport for an inline notice.
    // Never the server's message: it may name images.
    void target.addInstances(ids).catch(() =>
        toast.error("Some images couldn't be opened", {
            description: "Try again later.",
        }),
    );
    if (target.rewriteUrl) {
        // eslint-disable-next-line svelte/no-navigation-without-resolve -- query-only navigation on the current route
        void goto(searchWith([...target.opened, ...ids]));
    }
}

export interface RemoveImageTarget {
    /** The set to unlink the image from; null when only the window changes. */
    subTaskId: number | null;
    /** Takes the image out of the window and returns the images still open. */
    removeInstance: (id: string) => string[];
    /** /view: the address keeps the open images in instances=. */
    rewriteUrl: boolean;
}

/** The last unlink, so the next one waits for it. */
let unlinking: Promise<unknown> = Promise.resolve();

const STAYS = "couldn't be saved, so the image stays open. Try again.";

/** Saves what waits on the image, unlinks it from the set when asked, then takes it out of the window. A failure rejects with the reason to show, and the image stays. */
export async function removeImage(
    id: string,
    target: RemoveImageTarget,
): Promise<void> {
    // Retry is in the pane of an object on the image, so an unsaved object keeps its image open.
    const savers = saveTracker.savers.filter(
        (saver) =>
            saver.target.to === "layers" &&
            instanceIdFromImageId(saver.target.imageId) === id,
    );
    await Promise.all(savers.map((saver) => saver.flush()));
    if (savers.some((saver) => saver.failed))
        throw new Error(`Its latest changes ${STAYS}`);
    const { subTaskId } = target;
    if (subTaskId !== null) {
        // One at a time: each reply is the set's whole image list.
        const unlink = unlinking.then(() => removeSubTaskImage(subTaskId, id));
        unlinking = unlink.catch(() => {});
        try {
            await unlink;
        } catch (e) {
            throw new Error(`The set's images ${STAYS}`, { cause: e });
        }
    }
    const open = target.removeInstance(id);
    // Not goto: it would move the keyboard focus to the page.
    if (target.rewriteUrl)
        history.replaceState(
            history.state,
            "",
            `${window.location.pathname}${searchWith(open)}${window.location.hash}`,
        );
}

// One request at a time: each reply is the set's whole image list, so parallel replies would arrive out of order.
async function saveLinks(subTaskId: number, ids: string[]): Promise<void> {
    // Against the server's list, so a retry after a partial save resends nothing that succeeded.
    const saved = (subtasks.get(subTaskId)?.images ?? []).map((image) =>
        String(image.id),
    );
    try {
        for (const id of ids.filter((id) => !saved.includes(id)))
            await addSubTaskImage(subTaskId, id);
    } catch (e) {
        // The server's own message may name images or patients, so it isn't shown.
        if (e instanceof ApiError && isOutOfDeclaration(e))
            throw new Error(
                `Image project ${e.detail.image_projects.join(", ")}; ` +
                    `task declares ${e.detail.declared_projects.join(", ")}. ${NOT_APPLIED}`,
                { cause: e },
            );
        throw new Error(`${NOT_APPLIED} Try again.`, { cause: e });
    }
}

/** The picker's starting search: every image of the patients already open. */
export function patientConditions(instanceIds: readonly string[]): Condition[] {
    const identifiers = new Set<string>();
    for (const id of instanceIds) {
        const identifier = instances.get(id)?.patient?.identifier;
        if (identifier) identifiers.add(identifier);
    }
    if (identifiers.size === 0) return [];
    return [
        {
            type: "default",
            variable: "Patient Identifier",
            operator: "IN",
            value: [...identifiers],
        } as Condition,
    ];
}
