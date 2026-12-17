import { fireEvent, render, waitFor } from "@testing-library/svelte";
import { tick } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import { toStore } from "svelte/store";
import {
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
    onTestFinished,
    vi,
} from "vitest";
import { BUILTIN_VIEWER_FORM_SCHEMA_NAMES } from "$lib/config/builtinFormSchemas";
import { createFormAnnotation } from "$lib/data/api";
import { putFormAnnotationValue } from "$lib/data/helpers";
import { formAnnotations, formSchemasByName } from "$lib/data/stores.svelte";
import { FormPointSession, pointArming } from "$lib/forms/pointArming.svelte";
import { BlendStyles } from "$lib/layers/blendStyles";
import { AI_GRID } from "$lib/layers/gridLayers.svelte";
import { canStep } from "$lib/layers/objectHistory";
import { PointsetState } from "$lib/layers/pointsets";
import { ME } from "$lib/layers/testContexts";
import { Matrix } from "$lib/matrix";
import { formAnnotationSavers } from "$lib/saving/formAnnotationSavers";
import { saveTracker } from "$lib/saving/saveTracker.svelte";
import { flushWithin } from "$lib/tasks/setNavigation.svelte";
import { viewerOf } from "$lib/viewer/testViewer";
import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
import { entry, NO_URL } from "$lib/workspace/testUtils";
import { Workspace } from "$lib/workspace/workspace.svelte";
import MainViewer from "./MainViewer.svelte";

const { toast } = vi.hoisted(() => ({ toast: { error: vi.fn() } }));
vi.mock("svelte-sonner", () => ({ toast }));
vi.mock("$lib/webgl/imageRenderer", () => ({
    BaseImageRenderer: class {
        renderImage() {}
    },
    getBaseUniforms: () => ({}),
}));
vi.mock("$lib/data/helpers", async (original) => ({
    ...(await original<typeof import("$lib/data/helpers")>()),
    putFormAnnotationValue: vi.fn(async () => {}),
}));
vi.mock("$lib/data/api", async (original) => ({
    ...(await original<typeof import("$lib/data/api")>()),
    createFormAnnotation: vi.fn(),
}));
vi.mock("cornerstone-wado-image-loader", () => ({
    external: {},
    configure: vi.fn(),
}));
vi.mock("cornerstone-core", () => ({}));
vi.mock("dicom-parser", () => ({}));

const SCHEMA = BUILTIN_VIEWER_FORM_SCHEMA_NAMES.ETDRS_GRID;
const KEYPOINTS = { fovea_xy: [10, 11], disc_edge_xy: [20, 21] };
const gridAt = (fx: number, fy: number, dx: number, dy: number) => ({
    fovea: { x: fx, y: fy },
    disc_edge: { x: dx, y: dy },
});

/** A synthetic grid of a grader's in the store. */
function addGrid(
    id: number,
    creatorId = ME,
    form_data: object = gridAt(300, 300, 400, 300),
    image_id = "inst-1",
) {
    const grid = {
        id,
        form_schema_id: 3,
        image_id,
        creator: { id: creatorId, name: `Grader ${creatorId}` },
        form_data,
    };
    formAnnotations.set(id, grid as never);
    return grid;
}

/** `count` viewports at scale 1, each on its own synthetic image: img-1, img-2, …, in subtask 7. */
function stage(count = 1) {
    const workspace = new Workspace();
    const ids = Array.from({ length: count }, (_, i) => `img-${i + 1}`);
    workspace.hydrate(
        ids.map((id) => entry(id)),
        {
            ...NO_URL,
            layout: `1x${count}`,
            v: ids.map((id) => ({ id })),
        },
    );
    /** Opens an image's viewer at its viewport. */
    const open = (position: number) => {
        const id = ids[position];
        const { image } = viewerOf("colour", { workspace, imageId: id });
        Object.assign(image, {
            webgl: { shaders: {}, gl: { getParameter: () => 16 } },
            getRenderBounds: () => ({}),
            segmentationItems: new SvelteMap(),
        });
        Object.assign(image.instance, {
            id: `inst-${position + 1}`,
            patient: { id: 1 },
            study: { id: 2, date: "2024-03-12" },
            laterality: "R",
            modality: "ColorFundus",
            cf_keypoints: KEYPOINTS,
        });
        const { container, unmount } = render(MainViewer, {
            props: { image },
            context: new Map<string, unknown>([
                [
                    "viewerWindowContext",
                    {
                        viewState: workspace,
                        topViewers: new Map(),
                        images: new SvelteMap([[id, image]]),
                        instanceIds: [`inst-${position + 1}`],
                        photoLocators: new Map(),
                        photoLocatorSets: [],
                        enfaceProjectionManagers: new Map(),
                        octaFlowReady: new Map(),
                        twins: new Map(),
                        registration: {
                            revision: 0,
                            getPosition: vi.fn(),
                            setPosition: vi.fn(),
                            getLinkedImgIds: () => new Set(["inst-linked"]),
                            getRegistrationItem: () => undefined,
                            mapPosition: (_: string, _to: string, p: unknown) =>
                                p,
                        },
                        addViewer: () => () => {},
                        pointsets: new PointsetState(),
                        blendStyles: new BlendStyles(),
                    },
                ],
                ["workspace", workspace],
                [
                    "globalContext",
                    {
                        user: { id: ME },
                        canEdit: (a: { creator: { id: number } }) =>
                            a.creator.id === ME,
                    },
                ],
                ["viewportPosition", () => position],
                [
                    "taskContext",
                    {
                        task: { task_definition: { config: {} } },
                        subTask: { id: 7 },
                    },
                ],
            ]),
        });
        const { viewerContext } = workspace.handleAt(position)!.layers!;
        viewerContext.transform = Matrix.identity;
        return {
            el: container.querySelector<HTMLElement>(".viewer")!,
            unmount,
        };
    };
    const opened = ids.map((_, position) => open(position));
    const els = opened.map(({ el }) => el);
    const layersAt = (position: number) =>
        workspace.handleAt(position)!.layers!;
    return {
        workspace,
        els,
        el: els[0],
        layersAt,
        layers: layersAt(0),
        unmount: opened[0].unmount,
        /** Opens viewport 1's image there again. */
        reopen: () => open(0),
    };
}

type At = [x: number, y: number];
const at = ([clientX, clientY]: At) => ({
    pointerId: 1,
    button: 0,
    clientX,
    clientY,
});
/** Presses at the first point and moves through the others, without the release. */
async function press(el: HTMLElement, from: At, ...to: At[]) {
    await fireEvent.pointerMove(el, at(from));
    await fireEvent.pointerDown(el, at(from));
    for (const p of to) await fireEvent.pointerMove(el, at(p));
}
async function dragTo(el: HTMLElement, from: At, ...to: At[]) {
    await press(el, from, ...to);
    await fireEvent.pointerUp(el, at(to.at(-1) ?? from));
}
const click = (el: HTMLElement, x: number, y: number) => dragTo(el, [x, y]);
const esc = (el: HTMLElement) => fireEvent.keyDown(el, { key: "Escape" });

async function armGrid(workspace: Workspace) {
    workspace.arm("etdrs");
    await tick();
}

/** Where the marks of the grid being placed are drawn: the fovea's, then the disc edge's. */
const marks = (viewer: ViewerContext) =>
    drawn(viewer)
        .circles.filter(({ r }) => r === 16)
        .map(({ x, y }) => [x, y]);

/** What has been sent to the server as new grids. */
const created = () =>
    vi.mocked(createFormAnnotation).mock.calls.map(([body]) => body);

/** Repaints a viewport; returns the circles and texts it drew, and the pointer's look. */
function drawn(viewer: ViewerContext) {
    const circles: { x: number; y: number; r: number }[] = [];
    const texts: string[] = [];
    const record: Record<string, unknown> = {
        arc: (x: number, y: number, r: number) => circles.push({ x, y, r }),
        ellipse: (x: number, y: number, r: number) => circles.push({ x, y, r }),
        fillText: (text: string) => texts.push(text),
    };
    viewer.context2D = new Proxy(
        {},
        {
            get: (_, name) =>
                record[name as string] ?? (() => ({ a: 1, width: 0 })),
            set: () => true,
        },
    ) as never;
    Object.assign(viewer.image.webgl, { clear: () => {} });
    viewer.measure = null;
    viewer.repaint();
    return { circles, texts, pointer: viewer.canvas2D.style.cursor };
}

beforeAll(() => {
    // jsdom has no pointer capture.
    Element.prototype.setPointerCapture ??= () => {};
    Element.prototype.releasePointerCapture ??= () => {};
});
beforeEach(() => {
    formSchemasByName.set(SCHEMA, { id: 3, name: SCHEMA } as never);
    vi.mocked(putFormAnnotationValue).mockClear();
    toast.error.mockClear();
    saveTracker.edited = false;
    // The stand-in toast never closes, so a lost grid would still count in the next test.
    saveTracker.savers = [];
    // The server answers with the grid it stored.
    let next = 99;
    vi.mocked(createFormAnnotation)
        .mockReset()
        .mockImplementation(async ({ form_data, image_id }) =>
            addGrid(next++, ME, form_data, image_id),
        );
});
afterEach(() => {
    pointArming.session = null;
    formAnnotations.clear();
    formAnnotationSavers.clear();
    formSchemasByName.clear();
});

describe("G", () => {
    it("with nothing selected, makes one grid in two clicks, saved whole in one request for the task, then hands back to the Cursor with it selected", async () => {
        const { workspace, layers, el } = stage();
        await armGrid(workspace);
        await click(el, 300, 310);
        expect(created()).toEqual([]);
        expect(formAnnotations.size).toBe(0);
        const other = document.createElement("button");
        document.body.append(other);
        other.focus();
        await click(el, 400, 320);
        await waitFor(() => expect(workspace.armedTool).toBe("cursor"));
        expect(created()).toEqual([
            expect.objectContaining({
                form_schema_id: 3,
                patient_id: 1,
                study_id: 2,
                image_id: "inst-1",
                laterality: "R",
                sub_task_id: 7,
                form_data: gridAt(300, 310, 400, 320),
            }),
        ]);
        expect(layers.selection.gridId()).toBe(99);
        expect(layers.grids.isShown(99)).toBe(true);
        expect(el).toHaveFocus();
        other.remove();

        // G again starts another one and leaves the first alone.
        await armGrid(workspace);
        await click(el, 100, 100);
        await click(el, 150, 100);
        await waitFor(() => expect(layers.selection.gridId()).toBe(100));
        expect(formAnnotations.get(99)!.form_data).toEqual(
            gridAt(300, 310, 400, 320),
        );
        expect(putFormAnnotationValue).not.toHaveBeenCalled();
    });

    it("places a point where the press lands, follows the pointer while it is held, and counts it on release, also with Shift down", async () => {
        const { workspace, layers, el } = stage();
        const viewer = layers.viewerContext;
        await armGrid(workspace);
        await press(el, [300, 300]);
        expect(marks(viewer)).toEqual([[300, 300]]);
        await fireEvent.pointerMove(el, at([310, 320]));
        expect(marks(viewer)).toEqual([[310, 320]]);
        await fireEvent.pointerUp(el, { ...at([310, 320]), shiftKey: true });

        await press(el, [380, 300], [400, 320]);
        expect(created()).toEqual([]);
        await fireEvent.pointerUp(el, { ...at([400, 320]), shiftKey: true });
        expect(created().map((body) => body.form_data)).toEqual([
            gridAt(310, 320, 400, 320),
        ]);
    });

    it("draws the fovea's mark alone, then the rings with both marks, without the AI's point rings", async () => {
        const { workspace, layers, el } = stage();
        const viewer = layers.viewerContext;
        await armGrid(workspace);
        await click(el, 300, 300);
        expect(drawn(viewer)).toMatchObject({
            circles: [{ x: 300, y: 300, r: 16 }],
            texts: ["Fovea"],
        });
        // 300 px × 0.85 = 3 mm: the 1, 3 and 6 mm rings.
        await press(el, [300, 600]);
        const { circles, texts } = drawn(viewer);
        expect(
            circles.filter(({ r }) => r !== 16).map(({ r }) => Math.round(r)),
        ).toEqual([43, 128, 255]);
        expect(marks(viewer)).toEqual([
            [300, 300],
            [300, 600],
        ]);
        expect(texts).toEqual(["Fovea", "Disc edge"]);
    });

    it("drags the fovea when the press is on its mark, within 12 px, by the mouse and by Space; the next press places the disc edge", async () => {
        const { workspace, layers, el } = stage();
        const viewer = layers.viewerContext;
        await armGrid(workspace);
        await fireEvent.pointerEnter(el);
        await click(el, 300, 300);
        await dragTo(el, [311, 300], [331, 310]);
        expect(marks(viewer)).toEqual([[320, 310]]);

        const space = { key: " ", code: "Space" };
        await fireEvent.keyDown(el, space);
        await fireEvent.pointerMove(el, at([341, 310]));
        await fireEvent.keyUp(el, space);
        expect(marks(viewer)).toEqual([[330, 310]]);
        expect(created()).toEqual([]);

        await click(el, 400, 310);
        expect(created().map((body) => body.form_data)).toEqual([
            gridAt(330, 310, 400, 310),
        ]);
    });

    it("places with Space held at the pointer, as with a press, but not while the pointer is elsewhere", async () => {
        const { workspace, el } = stage();
        const space = { key: " ", code: "Space" };
        await armGrid(workspace);
        await fireEvent.pointerMove(el, at([100, 100]));
        await fireEvent.keyDown(el, space);
        await fireEvent.keyUp(el, space);
        await fireEvent.pointerEnter(el);
        for (const [x, y] of [
            [300, 300],
            [400, 300],
        ]) {
            await fireEvent.pointerMove(el, at([x - 50, y]));
            await fireEvent.keyDown(el, space);
            await fireEvent.pointerMove(el, at([x, y]));
            await fireEvent.keyUp(el, space);
        }
        expect(created().map((body) => body.form_data)).toEqual([
            gridAt(300, 300, 400, 300),
        ]);
    });

    it("places a whole grid with the keyboard cursor, and keeps focus on the viewport", async () => {
        const { workspace, layers, el } = stage();
        await armGrid(workspace);
        el.focus();
        const space = { key: " ", code: "Space" };
        const right = { key: "ArrowRight", shiftKey: true };
        // The cursor starts in the middle of a viewport of 100 × 100.
        await fireEvent.keyDown(el, { key: "Enter" });
        await fireEvent.keyDown(el, space);
        await fireEvent.keyUp(el, space);
        for (let i = 0; i < 3; i++) await fireEvent.keyDown(el, right);
        await fireEvent.keyDown(el, space);
        await fireEvent.keyUp(el, space);
        await waitFor(() => expect(layers.selection.gridId()).toBe(99));
        expect(created().map((body) => body.form_data)).toEqual([
            gridAt(50, 50, 80, 50),
        ]);
        expect(el).toHaveFocus();
    });

    it("places nothing when the disc edge is let go on the fovea's mark, and goes on asking for it", async () => {
        const { workspace, layers, el } = stage();
        await armGrid(workspace);
        await click(el, 300, 300);
        await dragTo(el, [400, 300], [305, 300]);
        expect(created()).toEqual([]);
        expect(marks(layers.viewerContext)).toEqual([[300, 300]]);
        await click(el, 400, 300);
        expect(created().map((body) => body.form_data)).toEqual([
            gridAt(300, 300, 400, 300),
        ]);
    });

    it("the first click hides every other grid here, the AI's, other graders', your own and linked ones; they stay hidden after Esc. G alone hides nothing and keeps the selection", async () => {
        addGrid(11);
        addGrid(12, 9);
        addGrid(13, 9, gridAt(1, 1, 2, 2), "inst-linked");
        const { workspace, layers, el } = stage();
        const all = [11, 12, 13, AI_GRID] as const;
        for (const key of all) layers.grids.setShown(key, true);
        layers.grids.setCurrent(12);
        await armGrid(workspace);
        expect(layers.grids.shownKeys()).toEqual(all);
        expect(layers.selection.gridId()).toBe(12);
        await click(el, 100, 100);
        expect(layers.grids.shownKeys()).toEqual([]);
        await esc(el);
        expect(layers.grids.shownKeys()).toEqual([]);
    });

    it("never writes into the selected grid, and Del over one of its points does nothing", async () => {
        addGrid(11);
        const { workspace, layers, el } = stage();
        layers.grids.setShown(11, true);
        layers.grids.setCurrent(11);
        await armGrid(workspace);
        await fireEvent.pointerEnter(el);
        await fireEvent.pointerMove(el, at([300, 300]));
        for (const key of ["Delete", "Backspace"])
            await fireEvent.keyDown(el, { key });
        expect(formAnnotations.get(11)!.form_data).toEqual(
            gridAt(300, 300, 400, 300),
        );
        await click(el, 200, 200);
        for (const key of ["Delete", "Backspace"])
            await fireEvent.keyDown(el, { key });
        expect(marks(layers.viewerContext)).toEqual([[200, 200]]);
        await click(el, 250, 200);
        await waitFor(() => expect(layers.selection.gridId()).toBe(99));
        expect(formAnnotations.get(11)!.form_data).toEqual(
            gridAt(300, 300, 400, 300),
        );
    });

    it("Esc drops the fovea and saves nothing, with G still armed for a new one", async () => {
        const { workspace, layers, el } = stage();
        const viewer = layers.viewerContext;
        await armGrid(workspace);
        await click(el, 300, 300);
        await esc(el);
        expect(marks(viewer)).toEqual([]);
        expect(workspace.armedTool).toBe("etdrs");
        await click(el, 100, 100);
        expect(marks(viewer)).toEqual([[100, 100]]);
        expect(created()).toEqual([]);
    });

    it("Esc while a point is held takes back only that press, also when it drags the fovea", async () => {
        const { workspace, layers, el } = stage();
        const viewer = layers.viewerContext;
        await armGrid(workspace);
        await press(el, [300, 300], [310, 310]);
        await esc(el);
        await fireEvent.pointerUp(el, at([310, 310]));
        expect(marks(viewer)).toEqual([]);

        await click(el, 300, 300);
        for (const from of [400, 300]) {
            await press(el, [from, 300], [350, 350]);
            await esc(el);
            await fireEvent.pointerUp(el, at([350, 350]));
            expect(marks(viewer)).toEqual([[300, 300]]);
        }
        expect(created()).toEqual([]);
        expect(workspace.armedTool).toBe("etdrs");
    });

    it("drops a held point when the viewport loses focus, as its release may never come", async () => {
        const { workspace, layers, el } = stage();
        await armGrid(workspace);
        await click(el, 300, 300);
        await press(el, [400, 300]);
        await fireEvent.blur(el);
        await fireEvent.pointerUp(el, at([400, 300]));
        expect(created()).toEqual([]);
        expect(marks(layers.viewerContext)).toEqual([[300, 300]]);
    });

    it("has a crosshair pointer while it can place", async () => {
        const { workspace, layers } = stage();
        const { viewerContext } = layers;
        expect(drawn(viewerContext).pointer).not.toBe("crosshair");
        await armGrid(workspace);
        expect(drawn(viewerContext).pointer).toBe("crosshair");
    });

    it("places one grid at a time in the whole viewer: a fovea in another viewport takes the first one's place", async () => {
        const { workspace, els, layersAt } = stage(2);
        await armGrid(workspace);
        await click(els[0], 300, 300);
        workspace.select(1);
        await click(els[1], 200, 200);
        expect(marks(layersAt(0).viewerContext)).toEqual([]);
        await click(els[1], 250, 200);
        expect(
            created().map(({ image_id, form_data }) => [image_id, form_data]),
        ).toEqual([["inst-2", gridAt(200, 200, 250, 200)]]);
    });

    it("keeps the grid drawn when it couldn't be saved, and the next disc edge sends it again", async () => {
        const { workspace, layers, el } = stage();
        vi.mocked(createFormAnnotation).mockRejectedValueOnce(new Error("500"));
        await armGrid(workspace);
        await click(el, 300, 300);
        await click(el, 400, 300);
        await tick();
        expect(workspace.armedTool).toBe("etdrs");
        expect(marks(layers.viewerContext)).toEqual([
            [300, 300],
            [400, 300],
        ]);
        await click(el, 410, 300);
        await waitFor(() => expect(layers.selection.gridId()).toBe(99));
        expect(formAnnotations.get(99)!.form_data).toEqual(
            gridAt(300, 300, 410, 300),
        );
        expect(marks(layers.viewerContext)).toEqual([]);
    });

    it("leaves no undo step: Ctrl+Z takes back an older grid's move, and the new grid stays", async () => {
        addGrid(11);
        const { workspace, layers, el } = stage();
        layers.grids.setShown(11, true);
        await dragTo(el, [300, 300], [320, 300]);
        await armGrid(workspace);
        await click(el, 100, 100);
        await click(el, 150, 100);
        await waitFor(() => expect(layers.selection.gridId()).toBe(99));
        await fireEvent.keyDown(el, { key: "z", ctrlKey: true });
        expect(formAnnotations.get(11)!.form_data).toEqual(
            gridAt(300, 300, 400, 300),
        );
        expect(formAnnotations.get(99)!.form_data).toEqual(
            gridAt(100, 100, 150, 100),
        );
        expect(layers.viewerContext.image.history.can("undo")).toBe(false);
    });
});

describe("leaving G half way", () => {
    const space = { key: " ", code: "Space" };
    const formPoint = () =>
        new FormPointSession({
            key: "lesions",
            canEdit: true,
            pointStyle: "circle",
            radius: 4,
            color: "#fff",
            form: "Lesions #1",
            analysis: {
                cardinality: "list",
                coordinateSpace: "enface2d",
                addressing: "byImage",
                sparse: false,
                enumExtras: [],
            } as never,
            initialValue: {},
            setFieldValue: () => {},
        });

    const WAYS: [string, (workspace: Workspace) => void][] = [
        ["another tool is armed", (ws) => ws.arm("distance")],
        ["G is pressed again", (ws) => ws.toggleTool("etdrs")],
        ["a form point is armed", () => pointArming.arm(formPoint())],
        [
            "a region box waits for its drag",
            (ws) => {
                ws.handleAt(
                    0,
                )!.layers!.mainViewerContext.segmentationContext.regionToolActive =
                    true;
            },
        ],
        ["another viewport is selected", (ws) => ws.select(1)],
    ];

    it.each(WAYS)("drops the fovea when %s", async (_, leave) => {
        const { workspace, layers, el } = stage(2);
        await armGrid(workspace);
        await click(el, 300, 300);
        leave(workspace);
        await tick();
        expect(marks(layers.viewerContext)).toEqual([]);
    });

    it.each(WAYS)(
        "saves nothing when %s while the disc edge is held",
        async (_, leave) => {
            const { workspace, layers, el } = stage(2);
            await armGrid(workspace);
            await click(el, 300, 300);
            await press(el, [400, 300]);
            leave(workspace);
            await tick();
            await fireEvent.pointerUp(el, at([400, 300]));
            expect(created()).toEqual([]);
            expect(marks(layers.viewerContext)).toEqual([]);
        },
    );

    /** Places the fovea, then holds the disc edge with the keyboard cursor's Space. */
    async function holdWithKeys(el: HTMLElement) {
        await click(el, 300, 300);
        await fireEvent.keyDown(el, { key: "Enter" });
        await fireEvent.pointerMove(el, at([400, 300]));
        await fireEvent.keyDown(el, space);
    }

    it("saves nothing when focus leaves while the keyboard cursor holds the disc edge", async () => {
        const { workspace, layers, el } = stage();
        await armGrid(workspace);
        await holdWithKeys(el);
        await fireEvent.blur(el);
        expect(created()).toEqual([]);
        expect(marks(layers.viewerContext)).toEqual([[300, 300]]);
    });

    it("saves nothing when the image goes while the keyboard cursor holds the disc edge", async () => {
        const { workspace, el, unmount } = stage();
        await armGrid(workspace);
        await holdWithKeys(el);
        unmount();
        expect(created()).toEqual([]);
    });

    it("keeps Undo and Redo off while the fovea waits, and their keys do nothing", async () => {
        addGrid(11);
        const { workspace, layers, el } = stage();
        const form = () => formAnnotations.get(11)!.form_data;
        const steps = () =>
            (["undo", "redo"] as const).map((way) => canStep(layers, way));
        layers.grids.setShown(11, true);
        await dragTo(el, [300, 300], [320, 300]);
        await dragTo(el, [320, 300], [340, 300]);
        await fireEvent.keyDown(el, { key: "z", ctrlKey: true });
        await armGrid(workspace);
        await click(el, 100, 100);
        expect(steps()).toEqual([false, false]);
        for (const key of ["z", "y"]) {
            await fireEvent.keyDown(el, { key, ctrlKey: true });
            expect(form()).toEqual(gridAt(320, 300, 400, 300));
        }
        await esc(el);
        expect(steps()).toEqual([true, true]);
    });
});

describe("while the grid saves", () => {
    const RINGS = 3;
    /** The server answers the next create, as grid 99, once told to. */
    function holdCreate() {
        const { promise, resolve, reject } = Promise.withResolvers<void>();
        vi.mocked(createFormAnnotation).mockImplementationOnce(
            async ({ form_data, image_id }) => {
                await promise;
                return addGrid(99, ME, form_data, image_id);
            },
        );
        return {
            answer: async () => {
                resolve();
                await settled();
            },
            fail: async () => {
                reject(new Error("500"));
                await settled();
            },
        };
    }
    const settled = () => new Promise((done) => setTimeout(done));
    /** Places a whole grid in a viewport with G. */
    async function place(workspace: Workspace, el: HTMLElement) {
        await armGrid(workspace);
        await click(el, 300, 300);
        await click(el, 400, 300);
    }
    /** The texts given to the viewport grid's live region from now on. */
    function announcements(workspace: Workspace) {
        const texts: string[] = [];
        // As the region does, it hears only a text that changed.
        onTestFinished(
            toStore(() => workspace.announcement).subscribe((text) => {
                if (text) texts.push(text);
            }),
        );
        return texts;
    }
    const rings = (viewer: ViewerContext) =>
        drawn(viewer).circles.filter(({ r }) => r !== 16).length;

    const LEAVE: [
        string,
        (workspace: Workspace, el: HTMLElement) => unknown,
        string,
    ][] = [
        ["another tool is armed", (ws) => ws.arm("distance"), "distance"],
        ["Esc is pressed", (_, el) => esc(el), "cursor"],
        ["another viewport is selected", (ws) => ws.select(1), "etdrs"],
    ];

    it.each(LEAVE)(
        "when %s, that works at once, the grid stays drawn and is saved, shown and not selected, and the grader is left alone",
        async (_, leave, tool) => {
            addGrid(11);
            const { workspace, layers, el } = stage(2);
            const viewer = layers.viewerContext;
            const announced = announcements(workspace);
            const { answer } = holdCreate();
            await place(workspace, el);
            layers.grids.setCurrent(11);
            await leave(workspace, el);
            await tick();
            const selected = workspace.selected;
            const other = document.createElement("button");
            document.body.append(other);
            other.focus();
            expect(workspace.armedTool).toBe(tool);
            expect(marks(viewer)).toEqual([
                [300, 300],
                [400, 300],
            ]);

            await answer();
            expect(created()).toHaveLength(1);
            expect(marks(viewer)).toEqual([]);
            expect(rings(viewer)).toBe(RINGS);
            expect(layers.grids.isShown(99)).toBe(true);
            expect(workspace.armedTool).toBe(tool);
            expect(workspace.selected).toBe(selected);
            expect(layers.selection.gridId()).toBe(11);
            expect(other).toHaveFocus();
            expect(announced).toEqual(["Grid saved"]);
            other.remove();
        },
    );

    it("hears Grid saved and selected for each grid when the grader stays with G", async () => {
        const { workspace, layers, el } = stage();
        const announced = announcements(workspace);
        await place(workspace, el);
        await settled();
        await place(workspace, el);
        await settled();
        expect(layers.selection.gridId()).toBe(100);
        expect(announced).toEqual([
            "Grid saved and selected",
            "Grid saved and selected",
        ]);
    });

    it.each([
        ["a text area", "<textarea></textarea>", "field"],
        ["a number field", "<input type='number'>", "field"],
        ["a checkbox", "<input type='checkbox'>", "image"],
        // Radius fraction goes with G's bar.
        [
            "a field on the options bar",
            "<div data-slot='tool-options'><input type='number'></div>",
            "image",
        ],
    ])(
        "hands back to the Cursor with the grid selected while the grader is in %s",
        async (_, html, keys) => {
            const { workspace, layers, el } = stage();
            const { answer } = holdCreate();
            await place(workspace, el);
            const host = document.createElement("div");
            host.innerHTML = html;
            document.body.append(host);
            onTestFinished(() => host.remove());
            const field = host.querySelector<HTMLElement>("textarea, input")!;
            field.focus();
            await answer();
            expect(workspace.armedTool).toBe("cursor");
            expect(layers.selection.gridId()).toBe(99);
            expect(keys === "field" ? field : el).toHaveFocus();
        },
    );

    it("hands back to the Cursor when the grader left G and came back before the save ends; a press there meanwhile places nothing", async () => {
        const { workspace, layers, el } = stage();
        const { answer } = holdCreate();
        await place(workspace, el);
        workspace.arm("distance");
        await armGrid(workspace);
        await click(el, 100, 100);
        expect(marks(layers.viewerContext)).toEqual([
            [300, 300],
            [400, 300],
        ]);
        await answer();
        expect(created()).toHaveLength(1);
        expect(workspace.armedTool).toBe("cursor");
        expect(layers.selection.gridId()).toBe(99);
        expect(el).toHaveFocus();
    });

    it("lets a grid be started in another viewport, and leaves its fovea there when the first one is saved", async () => {
        const { workspace, els, layersAt } = stage(2);
        const { answer } = holdCreate();
        await place(workspace, els[0]);
        workspace.select(1);
        await click(els[1], 200, 200);
        await answer();
        expect(layersAt(0).grids.isShown(99)).toBe(true);
        expect(workspace.armedTool).toBe("etdrs");
        expect(marks(layersAt(1).viewerContext)).toEqual([[200, 200]]);
        await click(els[1], 250, 200);
        await settled();
        expect(
            created().map(({ image_id, form_data }) => [image_id, form_data]),
        ).toEqual([
            ["inst-1", gridAt(300, 300, 400, 300)],
            ["inst-2", gridAt(200, 200, 250, 200)],
        ]);
    });

    it("draws the grid once when its row is in the store before the create returns", async () => {
        const { workspace, layers, el } = stage();
        const viewer = layers.viewerContext;
        const { answer } = holdCreate();
        await place(workspace, el);
        workspace.arm("distance");
        await tick();
        addGrid(99, ME, gridAt(300, 300, 400, 300));
        expect(rings(viewer)).toBe(RINGS);
        await answer();
        expect(rings(viewer)).toBe(RINGS);
        expect(marks(viewer)).toEqual([]);
    });

    it("keeps Undo and Redo off in that viewport, also after another tool is armed, until the grid is saved", async () => {
        addGrid(11);
        const { workspace, layers, el } = stage();
        const form = () => formAnnotations.get(11)!.form_data;
        const steps = () =>
            (["undo", "redo"] as const).map((way) => canStep(layers, way));
        layers.grids.setShown(11, true);
        await dragTo(el, [300, 300], [320, 300]);
        await dragTo(el, [320, 300], [340, 300]);
        await fireEvent.keyDown(el, { key: "z", ctrlKey: true });
        const { answer } = holdCreate();
        await place(workspace, el);
        workspace.arm("distance");
        await tick();
        expect(steps()).toEqual([false, false]);
        for (const key of ["z", "y"]) {
            await fireEvent.keyDown(el, { key, ctrlKey: true });
            expect(form()).toEqual(gridAt(320, 300, 400, 300));
        }
        await answer();
        expect(steps()).toEqual([true, true]);
    });

    it("saves the grid when its viewport closes, and arms, selects and focuses nothing", async () => {
        const { workspace, el, unmount } = stage();
        const announced = announcements(workspace);
        const { answer } = holdCreate();
        await place(workspace, el);
        unmount();
        await answer();
        expect(formAnnotations.get(99)!.form_data).toEqual(
            gridAt(300, 300, 400, 300),
        );
        expect(workspace.armedTool).toBe("etdrs");
        expect(announced).toEqual(["Grid saved"]);
        expect(saveTracker.savers).toEqual([]);
    });

    it("shows the grid with its eye open where its image is open again by the time it is saved", async () => {
        const { workspace, el, unmount, reopen, layersAt } = stage();
        const { answer } = holdCreate();
        await place(workspace, el);
        unmount();
        reopen();
        await tick();
        await answer();
        expect(layersAt(0).grids.isShown(99)).toBe(true);
        expect(rings(layersAt(0).viewerContext)).toBe(RINGS);
        expect(workspace.armedTool).toBe("etdrs");
        expect(layersAt(0).selection.gridId()).toBeUndefined();
    });

    it("drops the grid when it couldn't be saved after the grader left G, so Undo works again", async () => {
        addGrid(11);
        const { workspace, layers, el } = stage();
        layers.grids.setShown(11, true);
        await dragTo(el, [300, 300], [320, 300]);
        const { fail } = holdCreate();
        await place(workspace, el);
        workspace.arm("distance");
        await tick();
        expect(marks(layers.viewerContext)).toHaveLength(2);
        await fail();
        expect(marks(layers.viewerContext)).toEqual([]);
        expect(canStep(layers, "undo")).toBe(true);
    });

    it("says so in an error toast when it couldn't be saved after its viewport closed or showed another image", async () => {
        const { workspace, el, unmount } = stage();
        const { fail } = holdCreate();
        await place(workspace, el);
        unmount();
        await fail();
        expect(toast.error.mock.calls.map(([text]) => text)).toEqual([
            "Couldn't save the grid. Place it again with G",
        ]);
    });

    /** Whether a move to another set goes on without a question; undefined while it waits for the saves. */
    function move() {
        const moved: { on?: boolean } = {};
        void flushWithin(saveTracker, 5000).then((on) => (moved.on = on));
        return moved;
    }
    const goesOn = () => flushWithin(saveTracker, 5000);
    /** The header's save state from now on. */
    function headerTexts() {
        const texts: string[] = [];
        onTestFinished(
            toStore(() => saveTracker.text).subscribe((text) => {
                texts.push(text);
            }),
        );
        return texts;
    }

    it("makes a move to another set wait, and lets it go on once the grid is saved", async () => {
        const { workspace, el } = stage();
        const header = headerTexts();
        const { answer } = holdCreate();
        await place(workspace, el);
        const moved = move();
        await settled();
        expect(moved.on).toBeUndefined();
        await answer();
        expect(moved.on).toBe(true);
        expect(header).toEqual(["", "Saving…", "Saved"]);
    });

    it.each<[string, (ws: Workspace, unmount: () => void) => unknown]>([
        ["is still with G", () => {}],
        ["has picked up another tool", (ws) => ws.arm("distance")],
        ["has closed the viewport", (_, unmount) => unmount()],
    ])(
        "stops a waiting move when the save fails and the grader %s; the header says neither Saved nor the failure again",
        async (_, leave) => {
            const { workspace, el, unmount } = stage();
            const header = headerTexts();
            const { fail } = holdCreate();
            await place(workspace, el);
            leave(workspace, unmount);
            const moved = move();
            await settled();
            expect(moved.on).toBeUndefined();
            await fail();
            expect(moved.on).toBe(false);
            expect(header).toEqual(["", "Saving…", ""]);
            // The save-failure toast and the header's button list these.
            expect(saveTracker.failed).toEqual([]);
        },
    );

    it("stops a move while the grid that couldn't be saved is drawn, also once its note is closed, but not for a fovea alone", async () => {
        const { workspace, layers, el } = stage();
        await armGrid(workspace);
        await click(el, 300, 300);
        expect(await goesOn()).toBe(true);
        const { fail } = holdCreate();
        await click(el, 400, 300);
        await fail();
        expect(await goesOn()).toBe(false);
        layers.gridDraft.failed = null;
        expect(await goesOn()).toBe(false);
        // "Stay" in the question goes to the grid's viewport.
        el.blur();
        saveTracker.reveal(saveTracker.firstUnsaved()!);
        expect(el).toHaveFocus();
    });

    it("lets a move go on once a failed grid is retried or cancelled with Esc", async () => {
        const { workspace, el } = stage();
        const first = holdCreate();
        await place(workspace, el);
        await first.fail();
        expect(await goesOn()).toBe(false);
        await click(el, 410, 300);
        await settled();
        expect(created()).toHaveLength(2);
        expect(await goesOn()).toBe(true);

        const second = holdCreate();
        await place(workspace, el);
        await second.fail();
        expect(await goesOn()).toBe(false);
        await esc(el);
        expect(await goesOn()).toBe(true);
    });

    it("lets a move go on once the note of a grid that has gone is closed, or a new grid is started", async () => {
        const { workspace, layers, el } = stage();
        for (const deal of [
            () => void (layers.gridDraft.failed = null),
            async () => {
                await armGrid(workspace);
                await click(el, 100, 100);
            },
        ]) {
            const { fail } = holdCreate();
            await place(workspace, el);
            workspace.arm("distance");
            await fail();
            expect(await goesOn()).toBe(false);
            await deal();
            expect(await goesOn()).toBe(true);
        }
    });

    it.each(["onAutoClose", "onDismiss"])(
        "lets a move go on once the toast of a grid whose viewport has closed goes (%s)",
        async (end) => {
            const { workspace, el, els, unmount } = stage(2);
            const { fail } = holdCreate();
            await place(workspace, el);
            unmount();
            workspace.select(1);
            await fail();
            expect(await goesOn()).toBe(false);
            saveTracker.reveal(saveTracker.firstUnsaved()!);
            expect(els[1]).toHaveFocus();
            toast.error.mock.lastCall![1][end]();
            expect(await goesOn()).toBe(true);
        },
    );

    it("lets a move go on when the viewport with a failed grid's note closes", async () => {
        const { workspace, el, unmount } = stage();
        const { fail } = holdCreate();
        await place(workspace, el);
        workspace.arm("distance");
        await fail();
        expect(await goesOn()).toBe(false);
        unmount();
        expect(await goesOn()).toBe(true);
    });
});
