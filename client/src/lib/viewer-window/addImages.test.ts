import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "$lib/api/client";
import { subtasks } from "$lib/data/stores.svelte";
import { DebouncedSaver } from "$lib/saving/debouncedSaver.svelte";
import { saveTracker } from "$lib/saving/saveTracker.svelte";
import type { SubTaskWithImagesGET } from "../../types/openapi_types";

const { goto, toast } = vi.hoisted(() => ({
    goto: vi.fn(),
    toast: { error: vi.fn() },
}));
vi.mock("$app/navigation", () => ({ goto }));
vi.mock("svelte-sonner", () => ({ toast }));
vi.mock("$lib/data/helpers", () => ({
    addSubTaskImage: vi.fn(),
    removeSubTaskImage: vi.fn(),
}));
const { addSubTaskImage, removeSubTaskImage } = await import(
    "$lib/data/helpers"
);
const { addImages, removeImage } = await import("./addImages");

const SET = 31;
/** What the server holds; each reply replaces the store's list, as ingestSubTasks does. */
const linked = () =>
    (subtasks.get(SET)?.images ?? []).map((image) => String(image.id));
function serverHas(ids: string[]) {
    subtasks.set(SET, {
        id: SET,
        images: ids.map((id) => ({ id })),
    } as unknown as SubTaskWithImagesGET);
}

let inFlight = 0;
let mostInFlight = 0;
const order: string[] = [];
async function request(change: string, next: () => string[]) {
    inFlight += 1;
    mostInFlight = Math.max(mostInFlight, inFlight);
    await Promise.resolve();
    order.push(change);
    serverHas(next());
    inFlight -= 1;
}

beforeEach(() => {
    order.length = 0;
    mostInFlight = 0;
    goto.mockReset();
    toast.error.mockReset();
    vi.mocked(removeSubTaskImage)
        .mockReset()
        .mockImplementation((_set, id) =>
            request(`-${id}`, () => linked().filter((x) => x !== id)),
        );
    vi.mocked(addSubTaskImage)
        .mockReset()
        .mockImplementation((_set, id) =>
            request(`+${id}`, () => [...linked(), id]),
        );
});

const inTask = (opened: string[], addInstances = vi.fn(async () => [])) => ({
    subTaskId: SET,
    opened,
    addInstances,
    rewriteUrl: false,
});

describe("addImages", () => {
    it("links only what isn't linked yet, one request at a time, then opens the new images; it unlinks nothing", async () => {
        serverHas(["a", "b", "c"]);
        const target = inTask(["a"]);
        await addImages(["c", "d", "e"], target);
        expect(order).toEqual(["+d", "+e"]);
        expect(mostInFlight).toBe(1);
        expect(target.addInstances).toHaveBeenCalledWith(["c", "d", "e"]);
        expect(goto).not.toHaveBeenCalled();
    });

    it("a failed add rejects without showing the images; a retry sends only what didn't save", async () => {
        serverHas(["a"]);
        let failC = true;
        vi.mocked(addSubTaskImage).mockImplementation((_set, id) => {
            if (id === "c" && failC)
                return Promise.reject(new Error("Network down"));
            return request(`+${id}`, () => [...linked(), id]);
        });
        const target = inTask(["a"]);
        await expect(addImages(["b", "c"], target)).rejects.toThrow(
            /^Earlier changes were saved; the rest were not applied\. Try again\.$/,
        );
        expect(target.addInstances).not.toHaveBeenCalled();

        failC = false;
        order.length = 0;
        await addImages(["b", "c"], target);
        expect(order).toEqual(["+c"]);
        expect(target.addInstances).toHaveBeenCalledWith(["b", "c"]);
    });

    it("an image outside the task's projects says which projects", async () => {
        serverHas([]);
        vi.mocked(addSubTaskImage).mockRejectedValue(
            new ApiError(409, "conflict", {
                code: "image_outside_task_declaration",
                message:
                    "Image 88213 is in a project this task does not declare.",
                image_projects: [7],
                declared_projects: [3, 5],
            }),
        );
        await expect(addImages(["x"], inTask([]))).rejects.toThrow(
            /^Image project 7; task declares 3, 5\. Earlier changes were saved; the rest were not applied\.$/,
        );
    });

    it("images that fail to load after the links saved say so", async () => {
        serverHas([]);
        const addInstances = vi.fn(() =>
            Promise.reject(new Error("GET /api/instances/x failed")),
        );
        await addImages(["x"], inTask([], addInstances));
        await vi.waitFor(() =>
            expect(toast.error).toHaveBeenCalledWith(
                "Some images couldn't be opened",
                { description: "Try again later." },
            ),
        );
    });

    it("on /view saves nothing and adds the new images to the address", async () => {
        const addInstances = vi.fn(async () => []);
        await addImages(["b"], {
            subTaskId: null,
            opened: ["a"],
            addInstances,
            rewriteUrl: true,
        });
        expect(addSubTaskImage).not.toHaveBeenCalled();
        expect(addInstances).toHaveBeenCalledWith(["b"]);
        expect(goto).toHaveBeenCalledWith("?instances=a,b");
    });
});

describe("removeImage", () => {
    const target = (open: string[], subTaskId: number | null) => {
        const removeInstance = vi.fn((id: string) => {
            open = open.filter((x) => x !== id);
            return open;
        });
        return { subTaskId, removeInstance, rewriteUrl: subTaskId === null };
    };

    it("unlinks the image from the set, then takes it out of the window", async () => {
        serverHas(["a", "b"]);
        const t = target(["a", "b"], SET);
        const done = removeImage("a", t);
        expect(t.removeInstance).not.toHaveBeenCalled();
        await done;
        expect(order).toEqual(["-a"]);
        expect(t.removeInstance).toHaveBeenCalledWith("a");
    });

    it("a failed unlink rejects and leaves the image in the window", async () => {
        serverHas(["a"]);
        vi.mocked(removeSubTaskImage).mockRejectedValue(
            new Error("Network down"),
        );
        const t = target(["a"], SET);
        await expect(removeImage("a", t)).rejects.toThrow(
            "The set's images couldn't be saved, so the image stays open. Try again.",
        );
        expect(t.removeInstance).not.toHaveBeenCalled();
    });

    describe("with an object on it that hasn't saved", () => {
        const savers: DebouncedSaver<void>[] = [];
        afterEach(() => {
            for (const saver of savers.splice(0)) {
                saver.discard();
                saver.dispose();
            }
        });
        /** An edit of a grid on an image, still in its delay. */
        function edit(imageId: string, send: () => Promise<unknown>) {
            const saver = new DebouncedSaver<void>({
                kind: "ETDRS grid",
                group: `grid-${imageId}`,
                target: {
                    to: "layers",
                    section: "etdrs",
                    imageId,
                    item: { kind: "grid", id: 1 },
                },
                delay: 2000,
                send,
            });
            savers.push(saver);
            saver.edit();
            return saver;
        }

        it("saves it first, then unlinks the image", async () => {
            serverHas(["a", "b"]);
            edit("a_proj", async () => order.push("save a"));
            edit("b", async () => order.push("save b"));
            const t = target(["a", "b"], SET);
            await removeImage("a", t);
            expect(order).toEqual(["save a", "-a"]);
            expect(t.removeInstance).toHaveBeenCalledWith("a");
        });

        it("keeps the image, linked and with its failure in the header, when the save fails", async () => {
            vi.spyOn(console, "error").mockImplementation(() => {});
            serverHas(["a", "b"]);
            const saver = edit("a", () => Promise.reject(new Error("offline")));
            const t = target(["a", "b"], SET);
            await expect(removeImage("a", t)).rejects.toThrow(
                "Its latest changes couldn't be saved, so the image stays open. Try again.",
            );
            expect(t.removeInstance).not.toHaveBeenCalled();
            expect(removeSubTaskImage).not.toHaveBeenCalled();
            expect(saveTracker.failed).toEqual([saver]);
            // Another image's failure keeps only that image open.
            await removeImage("b", t);
            expect(t.removeInstance).toHaveBeenCalledWith("b");
        });
    });

    it("two quick removals unlink one after the other, also after a failure", async () => {
        serverHas(["a", "b", "c"]);
        vi.mocked(removeSubTaskImage).mockRejectedValueOnce(new Error("down"));
        const t = target(["a", "b", "c"], SET);
        const results = await Promise.allSettled([
            removeImage("a", t),
            removeImage("b", t),
            removeImage("c", t),
        ]);
        expect(results.map((r) => r.status)).toEqual([
            "rejected",
            "fulfilled",
            "fulfilled",
        ]);
        expect(mostInFlight).toBe(1);
        expect(linked()).toEqual(["a"]);
    });

    it("on /view sends nothing, and the address lists what is still open, so a reload doesn't bring the image back", async () => {
        history.replaceState(
            null,
            "",
            "/view?form_annotation_ids=12&instances=a,b&layout=2x1",
        );
        await removeImage("a", target(["a", "b", "c"], null));
        expect(removeSubTaskImage).not.toHaveBeenCalled();
        expect(window.location.search).toBe("?instances=b,c&layout=2x1");
    });
});
