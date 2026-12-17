import { ImageLoad } from "$lib/data-loading/imageLoad.svelte";
import { ImageLoader, type LoadedImages } from "$lib/data-loading/imageLoader";
import {
    fetchInstance,
    fetchFormAnnotations,
    fetchPatient,
} from "$lib/data/api";
import { instances } from "$lib/data/stores.svelte";
import {
    loadPhotoLocators,
    type PhotoLocator,
} from "$lib/registration/photoLocators";
import { BlendStyles } from "$lib/layers/blendStyles";
import { PointsetState } from "$lib/layers/pointsets";
import type { Registration } from "$lib/registration/registration.svelte";
import { ViewerContext } from "$lib/viewer/viewerContext.svelte";
import { AbstractImage } from "$lib/webgl/abstractImage";
import type { Image3D } from "$lib/webgl/image3D";
import type { WebGL } from "$lib/webgl/webgl";
import { takeHandoff } from "$lib/tasks/setHandoff";
import { catalogueEntry, twinNumbers } from "$lib/workspace/imageMeta";
import type { Workspace } from "$lib/workspace/workspace.svelte";
import type { CatalogueEntry } from "$lib/workspace/workspaceRules";
import type { WorkspaceUrlState } from "$lib/workspace/workspaceUrl";
import { SvelteMap, SvelteSet } from "svelte/reactivity";
import type { ImageGET } from "../../types/openapi_types";
import { EnfaceProjectionManager } from "./enfaceProjectionManager.svelte";
import { instanceIdFromImageId } from "./viewerViewState";

/** What a ViewerContext reads from the workspace: the remembered slice, Lock, strip tracking, the armed tool and what refuses it, the selected viewport, the open "Paint into" list, the Magnifier and the paint settings. */
export type WorkspaceView = Pick<
    Workspace,
    | "peekIndex"
    | "recordIndex"
    | "isLocked"
    | "setLocked"
    | "escape"
    | "stripTracking"
    | "arm"
    | "toggleTool"
    | "toggleMethod"
    | "armedTool"
    | "method"
    | "hiddenTools"
    | "cantArmReason"
    | "cantActReason"
    | "cantEnhanceReason"
    | "refuse"
    | "viewportOf"
    | "selectedViewport"
    | "paintInto"
    | "magnifier"
    | "setMagnifier"
    | "paint"
    | "setPaint"
    | "setSize"
    | "remove"
    | "questionable"
    | "dilateErode"
    | "resetDrawToggles"
    | "segmentationPicked"
    | "stepCircle"
    | "etdrsSlot"
>;

export class ViewerWindowContext {
    private imagesIndex = new Map<string, Promise<LoadedImages>>();
    private bySOPInstanceUID = new Map<string, LoadedImages>();

    private viewers = new Set<ViewerContext>();
    public instanceIds: string[] = $state([]);

    public readonly imageLoader: ImageLoader;
    /** Instance ids whose angio_flow volume finished attaching after structural. */
    public readonly octaFlowReady = new SvelteMap<string, boolean>();
    public readonly imageLoads = new SvelteMap<
        string,
        ImageLoad<LoadedImages>
    >();
    public readonly topViewers = new SvelteMap<AbstractImage, ViewerContext>();
    /** Loaded images by image id. */
    public readonly images = new SvelteMap<string, AbstractImage>();
    /** Image ids whose load failed; their entries stay in the catalogue. */
    public readonly failed = new SvelteSet<string>();
    /** The image whose loading placeholder had focus; its viewer takes focus when it arrives. */
    focusOnArrival: string | null = null;
    public readonly enfaceProjectionManagers = new SvelteMap<
        string,
        EnfaceProjectionManager
    >();

    photoLocators = new SvelteMap<string, PhotoLocator[]>();
    photoLocatorSets: PhotoLocator[][] = $state([]);
    /** Each eye's current registration and point save states, for every viewport of the window. */
    public readonly pointsets = new PointsetState();
    /** Blend looks per image and role, kept for the page session. */
    public readonly blendStyles = new BlendStyles();
    /** "#2", "#3"… by image id for same-titled images of another instance, in strip order; the strip, the viewports and Layers all read this one map. */
    public readonly twins = $derived.by(() =>
        twinNumbers(this.workspace.catalogue, (id) =>
            instances.get(instanceIdFromImageId(id)),
        ),
    );

    public readonly viewState: WorkspaceView;

    private frame: number = 0;
    private loadedPatientIds = new Set<number>();
    private destroyed = false;
    private hydrated = false;

    constructor(
        public readonly webgl: WebGL,
        public readonly registration: Registration,
        public readonly creator: unknown,
        instanceIDs: string[],
        private readonly workspace: Workspace,
        private readonly initialUrl: WorkspaceUrlState,
    ) {
        this.imageLoader = new ImageLoader(webgl);
        this.viewState = workspace;

        // start rendering loop
        const loop = () => {
            this.frame = requestAnimationFrame(loop);
            this.repaint();
        };
        loop();

        void this.addInstances(instanceIDs).catch(() => {
            console.error("[workspace] opening the images failed");
            if (!this.hydrated) this.hydrate([]);
        });
    }

    addViewer(viewer: ViewerContext) {
        this.viewers.add(viewer);
        return () => {
            this.viewers.delete(viewer);
        };
    }

    removeViewer(viewer: ViewerContext) {
        this.viewers.delete(viewer);
    }

    repaint() {
        this.webgl.clear({
            left: 0,
            bottom: 0,
            width: this.webgl.canvas.width,
            height: this.webgl.canvas.height,
        });
        for (const viewer of this.viewers) viewer.repaint();
    }

    private hydrate(entries: CatalogueEntry[]) {
        if (this.destroyed) return;
        this.hydrated = true;
        this.workspace.hydrate(entries, this.initialUrl);
        const handoff = takeHandoff();
        if (handoff)
            this.workspace.restoreViewports(
                handoff.selected,
                handoff.maximised,
            );
    }

    /** Opens the instances that aren't open yet and returns their catalogue entries, in opened order. It closes none. */
    async addInstances(ids: string[]): Promise<CatalogueEntry[]> {
        // ensure metadata of all instances is loaded
        const fetchOptions = {
            with_segmentations: true,
            with_form_annotations: true,
            with_model_segmentations: true,
        };
        const idsNeedingFetch = ids.filter((id) => {
            const inst = instances.get(id);
            // Search-ingested instances lack embedded segmentations / form annotations
            return !inst || !("segmentations" in inst);
        });
        if (idsNeedingFetch.length) {
            await Promise.all(
                idsNeedingFetch.map((id) => fetchInstance(id, fetchOptions)),
            );
            // Data is automatically ingested into global stores by fetchInstance
        }

        // After the fetch: an image removed while it ran stays out.
        const fresh = ids.filter((id) => !this.instanceIds.includes(id));
        this.instanceIds = [...this.instanceIds, ...fresh];

        // Fetch all form annotations for the involved patient(s)
        const patientIds = Array.from(
            new Set(
                fresh
                    .map((id) => instances.get(id)?.patient?.id)
                    .filter((pid): pid is number => typeof pid === "number"),
            ),
        );
        if (patientIds.length) {
            await Promise.all(
                patientIds
                    .filter((pid) => !this.loadedPatientIds.has(pid))
                    .map(async (pid) => {
                        await fetchFormAnnotations({ patient_id: pid });
                        await fetchPatient(pid, {
                            include_attributes: true,
                        });
                        this.loadedPatientIds.add(pid);
                    }),
            );
        }

        // The catalogue comes from metadata; each image then loads on its own.
        const entries: CatalogueEntry[] = [];
        const toLoad: ImageGET[] = [];
        for (const id of fresh) {
            const instance = instances.get(id);
            if (!instance) {
                console.warn(`Instance with id ${id} not found after fetch`);
                continue;
            }
            if (this.reservesEnface(instance))
                entries.push(catalogueEntry(`${id}_proj`, instance));
            entries.push(catalogueEntry(id, instance));
            toLoad.push(instance);
        }
        if (this.hydrated) this.workspace.addImages(entries);
        else this.hydrate(entries);
        for (const instance of toLoad) void this.show(instance);
        return entries;
    }

    /** Takes an instance out of the window, an OCT with its en face, and empties the viewports showing it. Returns what stays open. */
    removeInstance(id: string): string[] {
        this.instanceIds = this.instanceIds.filter((open) => open !== id);
        this.workspace.prune(this.instanceIds);
        return this.instanceIds;
    }

    // ASSUMPTION: the loader makes an en face for an axial OCT volume with more B-scans than this. A square IR stack tagged OCT may still guess wrong, and then its viewport empties.
    private reservesEnface(instance: ImageGET): boolean {
        return (
            instance.modality === "OCT" &&
            (instance.resolution_axial ?? 0) > 0 &&
            instance.nr_of_frames > this.imageLoader.minBscansForEnface
        );
    }

    /** Loads one instance. A failed load keeps its entries; an en face that didn't come is taken out, and one that came unasked is added. */
    private async show(instance: ImageGET): Promise<void> {
        const enface = `${instance.id}_proj`;
        const reserved = this.reservesEnface(instance);
        try {
            const loaded = await this.loadImage(instance);
            // Closed, or removed while it loaded.
            if (this.destroyed || !this.instanceIds.includes(instance.id))
                return;
            const made = loaded.some((image) => image.image_id === enface);
            if (reserved && !made) this.workspace.removeImage(enface);
            if (!reserved && made)
                this.workspace.addImages([catalogueEntry(enface, instance)]);
        } catch {
            console.error(`Loading instance ${instance.id} failed`);
            this.failed.add(instance.id);
            if (reserved) this.failed.add(enface);
        }
    }

    destroy() {
        this.destroyed = true;
        // Cancel animation frame
        cancelAnimationFrame(this.frame);

        // Dispose all images and their resources
        for (const [image] of this.topViewers.entries()) {
            try {
                image.dispose();
            } catch (error) {
                console.error(
                    `Error disposing image ${image.image_id}:`,
                    error,
                );
            }
        }

        // Clear all maps and sets
        this.topViewers.clear();
        this.images.clear();
        this.viewers.clear();
        this.imagesIndex.clear();
        this.imageLoads.clear();
        this.octaFlowReady.clear();
        this.bySOPInstanceUID.clear();
        this.photoLocators.clear();
        this.photoLocatorSets = [];
        this.instanceIds = [];
        for (const manager of this.enfaceProjectionManagers.values()) {
            manager.dispose();
        }
        this.enfaceProjectionManagers.clear();
    }

    async loadImage(instance: ImageGET): Promise<LoadedImages> {
        // Start loading if not already in progress
        if (!this.imagesIndex.has(instance.id)) {
            const load = new ImageLoad(
                (progress) =>
                    this.imageLoader
                        .load(instance, progress)
                        .then((loadedImages) => {
                            // Closed while loading: free the images, which also aborts the flow fetch.
                            if (this.destroyed) {
                                for (const image of loadedImages) {
                                    image.dispose();
                                }
                                return loadedImages;
                            }

                            for (const image of loadedImages) {
                                this.importPhotoLocators(image);
                            }

                            // Set up indices
                            this.bySOPInstanceUID.set(
                                instance.sop_instance_uid,
                                loadedImages,
                            );

                            // Create viewer contexts
                            for (const image of loadedImages) {
                                const viewerContext = new ViewerContext(
                                    image,
                                    this,
                                );
                                // Strip tiles show the middle slice; only the main viewer scrolls.
                                viewerContext.lockScroll = true;
                                this.topViewers.set(image, viewerContext);
                                this.images.set(image.image_id, image);
                            }

                            const projImage = loadedImages.find((img) =>
                                img.image_id.endsWith("_proj"),
                            );
                            const octImage = loadedImages.find(
                                (img) => img.is3D,
                            );
                            if (projImage?.is2D && octImage?.is3D) {
                                this.enfaceProjectionManagers.set(
                                    instance.id,
                                    new EnfaceProjectionManager(
                                        octImage as Image3D,
                                    ),
                                );
                            }

                            return loadedImages;
                        }),
                {
                    onFlowReady: (imageId) => {
                        this.octaFlowReady.set(imageId, true);
                    },
                },
            );

            this.imageLoads.set(instance.id, load);
            this.imagesIndex.set(instance.id, load.promise);
        }

        // Return cached promise (either existing or newly created)
        return this.imagesIndex.get(instance.id)!;
    }
    importPhotoLocators(image: AbstractImage) {
        // An OCT's `_proj` reads the same header as its volume, so its positions are added once, with the volume.
        const photoLocators = image.image_id.endsWith("_proj")
            ? []
            : loadPhotoLocators(image);
        this.photoLocatorSets.push(photoLocators);

        for (const locator of photoLocators) {
            for (const key of ["enfaceImageId", "octImageId"]) {
                const image_id = String(locator[key as keyof PhotoLocator]);
                if (!this.photoLocators.has(image_id)) {
                    this.photoLocators.set(image_id, []);
                }
                this.photoLocators.get(image_id)!.push(locator);
            }
        }
        const locators = this.photoLocators.get(image.image_id) ?? [];
        this.registration.addImage(image, locators);
    }

    getImages(instanceID: string): Promise<LoadedImages> {
        const instance = instances.get(instanceID);
        if (instance === undefined) {
            throw new Error(`Instance with id ${instanceID} not found`);
        }
        return this.loadImage(instance);
    }
}
