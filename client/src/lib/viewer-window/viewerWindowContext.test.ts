import { afterEach, describe, expect, it, vi } from "vitest";
import type { LoadedImages } from "$lib/data-loading/imageLoader";
import { instances } from "$lib/data/stores.svelte";
import { NO_URL } from "$lib/workspace/testUtils";
import { Workspace } from "$lib/workspace/workspace.svelte";
import type { WorkspaceUrlState } from "$lib/workspace/workspaceUrl";
import type { ImageGET } from "../../types/openapi_types";
import { ViewerWindowContext } from "./viewerWindowContext.svelte";

// The loader and the context's WebGL/canvas setup are not under test.
vi.mock("$lib/data-loading/imageLoader", () => ({
    ImageLoader: class {
        load = async () => [];
        minBscansForEnface = 5;
    },
}));

// The volume and its `_proj` read the same header, so both give the OCT's B-scan positions.
vi.mock("$lib/registration/photoLocators", async (original) => ({
    ...(await original<object>()),
    loadPhotoLocators: () => [{ enfaceImageId: "ir-1", octImageId: "oct-1" }],
}));

const instance = (
    id: string,
    nr_of_frames = 1,
    extra: Record<string, unknown> = {},
) =>
    ({
        id,
        segmentations: [],
        patient: { identifier: "P-000417" },
        study: { date: "2023-05-04" },
        modality: "OCT",
        laterality: "R",
        device: {},
        resolution_axial: 1,
        nr_of_frames,
        ...extra,
    }) as unknown as ImageGET;

/** Loads the test settles by hand, by instance id. */
function loads() {
    const pending = new Map<
        string,
        { resolve: (images: LoadedImages) => void; reject: (e: Error) => void }
    >();
    vi.spyOn(ViewerWindowContext.prototype, "loadImage").mockImplementation(
        (inst) =>
            new Promise((resolve, reject) =>
                pending.set(inst.id, { resolve, reject }),
            ),
    );
    return pending;
}

/** What the loader gives for an instance: its image and, when it made one, the en face before it. */
const loaded = (id: string, enface: boolean) =>
    (enface
        ? [{ image_id: `${id}_proj` }, { image_id: id }]
        : [{ image_id: id }]) as unknown as LoadedImages;

function open(ids: string[], url: Partial<WorkspaceUrlState> = {}) {
    const writeUrl = vi.fn();
    const workspace = new Workspace({ writeUrl });
    const ctx = new ViewerWindowContext(
        { canvas: {}, clear: vi.fn() } as never,
        {} as never,
        undefined,
        ids,
        workspace,
        { ...NO_URL, ...url },
    );
    return { ctx, workspace, writeUrl };
}

const settle = () => new Promise((r) => setTimeout(r));

afterEach(() => {
    vi.restoreAllMocks();
    instances.clear();
});

describe("opening instances", () => {
    it("lays out the viewports from metadata before any image loads", async () => {
        instances.set("i1", instance("i1"));
        instances.set("i2", instance("i2"));
        loads();
        const { ctx, workspace } = open(["i1", "i2"]);
        await settle();
        expect(workspace.loaded).toBe(true);
        expect(workspace.catalogue).toEqual(["i1", "i2"]);
        ctx.destroy();
    });

    it("added instances join the catalogue before they load", async () => {
        instances.set("i1", instance("i1"));
        instances.set("i2", instance("i2"));
        loads();
        const { ctx, workspace } = open(["i1"]);
        await settle();
        void ctx.addInstances(["i2"]);
        await settle();
        expect(workspace.catalogue).toEqual(["i1", "i2"]);
        ctx.destroy();
    });

    it("keeps a failed image's entry and marks it; the other images still load", async () => {
        instances.set("i1", instance("i1"));
        instances.set("i2", instance("i2"));
        const pending = loads();
        vi.spyOn(console, "error").mockImplementation(() => {});
        const { ctx, workspace } = open(["i1", "i2"]);
        await settle();
        pending.get("i1")!.reject(new Error("decode failed"));
        pending.get("i2")!.resolve(loaded("i2", false));
        await settle();
        expect(workspace.catalogue).toEqual(["i1", "i2"]);
        expect([...ctx.failed]).toEqual(["i1"]);
        ctx.destroy();
    });

    it("reserves an OCT's en face before its volume, so v= shows it while it loads", async () => {
        instances.set("oct", instance("oct", 128));
        loads();
        const { ctx, workspace } = open(["oct"], { v: [{ id: "oct_proj" }] });
        await settle();
        expect(workspace.catalogue).toEqual(["oct_proj", "oct"]);
        expect(workspace.slots[0].imageId).toBe("oct_proj");
        ctx.destroy();
    });

    it("doesn't reserve an en face for a multi-frame image that isn't an axial OCT", async () => {
        instances.set("vol", instance("vol", 128, { modality: "CF" }));
        loads();
        const { ctx, workspace } = open(["vol"]);
        await settle();
        expect(workspace.catalogue).toEqual(["vol"]);
        ctx.destroy();
    });

    it("an en face that doesn't come empties only its own viewport and stays out when images are added; one that comes unasked is added", async () => {
        instances.set("oct", instance("oct", 128));
        instances.set("vol", instance("vol"));
        const pending = loads();
        const { ctx, workspace } = open(["oct", "vol"], {
            v: [{ id: "oct_proj" }, { id: "vol" }],
        });
        await settle();
        pending.get("oct")!.resolve(loaded("oct", false));
        pending.get("vol")!.resolve(loaded("vol", true));
        await settle();
        expect(workspace.slots.map((s) => s.imageId)).toEqual([null, "vol"]);
        expect(workspace.catalogue).toEqual(["oct", "vol", "vol_proj"]);

        void ctx.addInstances(["oct", "vol"]);
        await settle();
        expect(workspace.catalogue).toEqual(["oct", "vol", "vol_proj"]);
        ctx.destroy();
    });

    it("adding closes nothing, also when an image is removed while the new one's metadata loads", async () => {
        for (const id of ["i1", "i2", "i3"]) instances.set(id, instance(id));
        loads();
        const { ctx, workspace } = open(["i1", "i2"]);
        await settle();
        const added = ctx.addInstances(["i3"]);
        ctx.removeInstance("i1");
        await added;
        expect(workspace.catalogue).toEqual(["i2", "i3"]);
        expect(ctx.instanceIds).toEqual(["i2", "i3"]);
        ctx.destroy();
    });

    it("removing an OCT takes its en face along, empties their viewports, and a load that settles later brings nothing back", async () => {
        instances.set("i1", instance("i1"));
        instances.set("vol", instance("vol"));
        const pending = loads();
        const { ctx, workspace } = open(["i1", "vol"], {
            v: [{ id: "vol" }, { id: "i1" }],
        });
        await settle();
        ctx.removeInstance("vol");
        pending.get("vol")!.resolve(loaded("vol", true));
        await settle();
        expect(workspace.catalogue).toEqual(["i1"]);
        expect(workspace.slots.map((s) => s.imageId)).toEqual([null, "i1"]);
        ctx.destroy();
    });

    it("a load that settles after the page closed writes nothing", async () => {
        instances.set("oct", instance("oct", 128));
        const pending = loads();
        const { ctx, writeUrl } = open(["oct"], { v: [{ id: "oct_proj" }] });
        await settle();
        ctx.destroy();
        writeUrl.mockClear();
        pending.get("oct")!.resolve(loaded("oct", false));
        await settle();
        expect(writeUrl).not.toHaveBeenCalled();
    });
});

describe("importPhotoLocators", () => {
    it("adds an OCT's B-scan positions once, though its volume and its `_proj` both load", () => {
        const ctx = new ViewerWindowContext(
            { canvas: {}, clear: vi.fn() } as never,
            { addImage: vi.fn() } as never,
            undefined,
            [],
            { prune: vi.fn(), hydrate: vi.fn(), addImages: vi.fn() } as never,
            {} as never,
        );
        ctx.importPhotoLocators({ image_id: "oct-1" } as never);
        ctx.importPhotoLocators({ image_id: "oct-1_proj" } as never);
        const lines = ctx.photoLocators.get("ir-1");
        ctx.destroy();

        expect(lines).toHaveLength(1);
    });
});

describe("closing while an image loads", () => {
    it("disposes the images that arrive after close and shows none of them", async () => {
        const ctx = new ViewerWindowContext(
            { canvas: {}, clear: vi.fn() } as never,
            { addImage: vi.fn() } as never,
            undefined,
            [],
            { prune: vi.fn(), hydrate: vi.fn(), addImages: vi.fn() } as never,
            {} as never,
        );
        let arrive: (images: LoadedImages) => void = () => {};
        vi.spyOn(ctx.imageLoader, "load").mockReturnValue(
            new Promise((resolve) => (arrive = resolve)),
        );
        const image = { image_id: "oct", is3D: true, dispose: vi.fn() };

        const load = ctx.loadImage(instance("oct", 49)).catch(() => {});
        ctx.destroy();
        arrive([image] as unknown as LoadedImages);
        await load;

        expect(image.dispose).toHaveBeenCalledOnce();
        expect(ctx.topViewers.size).toBe(0);
    });
});
