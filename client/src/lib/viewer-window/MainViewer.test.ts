import { fireEvent, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { BUILTIN_VIEWER_FORM_SCHEMA_NAMES } from "$lib/config/builtinFormSchemas";
import {
    formAnnotations,
    formSchemasByName,
    modelSegmentations,
    segmentations,
} from "$lib/data/stores.svelte";
import { pointArming } from "$lib/forms/pointArming.svelte";
import { BlendStyles } from "$lib/layers/blendStyles";
import { Line } from "$lib/layers/distanceLines.svelte";
import { eyeKey, PointsetState } from "$lib/layers/pointsets";
import { graderSegmentation, ME, reg } from "$lib/layers/testContexts";
import { Matrix } from "$lib/matrix";
import { viewerOf } from "$lib/viewer/testViewer";
import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
import { Workspace } from "$lib/workspace/workspace.svelte";
import MainViewer from "./MainViewer.svelte";

vi.mock("$lib/webgl/imageRenderer", () => ({
    BaseImageRenderer: class {
        renderImage() {}
    },
    getBaseUniforms: () => ({}),
}));
vi.mock("cornerstone-wado-image-loader", () => ({
    external: {},
    configure: vi.fn(),
}));
vi.mock("cornerstone-core", () => ({}));
vi.mock("dicom-parser", () => ({}));

/** A viewport with the real MainViewer on a synthetic colour image; `over` changes the image. */
function renderViewport(over: object = {}, config: object = {}) {
    const workspace = new Workspace();
    const { image } = viewerOf("colour", { workspace });
    Object.assign(image, {
        webgl: { shaders: {}, gl: { getParameter: () => 16 } },
        ...over,
    });
    Object.assign(image.instance, {
        id: "inst-1",
        patient: { id: 1 },
        study: { id: 2, date: "2024-03-12" },
        laterality: "R",
        modality: "ColorFundus",
    });
    let viewer!: ViewerContext;
    const win = {
        viewState: workspace,
        topViewers: new Map(),
        images: new SvelteMap([[image.image_id, image]]),
        photoLocators: new Map(),
        photoLocatorSets: [],
        enfaceProjectionManagers: new Map(),
        octaFlowReady: new Map(),
        twins: new Map(),
        registration: {
            revision: 0,
            getPosition: vi.fn(),
            setPosition: vi.fn(),
            getLinkedImgIds: () => new Set(),
            getRegistrationItem: () => undefined,
            mapPosition: (_from: string, _to: string, p: unknown) => p,
        },
        addViewer: (v: ViewerContext) => {
            viewer = v;
            return () => {};
        },
    } as Record<string, unknown>;
    const pointsets = new PointsetState();
    win.pointsets = pointsets;
    win.blendStyles = new BlendStyles();
    const { container } = render(MainViewer, {
        props: { image },
        context: new Map<string, unknown>([
            ["viewerWindowContext", win],
            ["workspace", workspace],
            [
                "globalContext",
                {
                    user: { id: ME },
                    canEdit: (a: { creator: { id: number } }) =>
                        a.creator.id === ME,
                },
            ],
            ["viewportPosition", () => 0],
            ["taskContext", { task: { task_definition: { config } } }],
        ]),
    });
    return {
        workspace,
        viewer,
        win: { pointsets },
        layers: workspace.handleAt(0)!.layers!,
        segmentationContext:
            workspace.handleAt(0)!.layers!.mainViewerContext
                .segmentationContext,
        el: container.querySelector<HTMLElement>(".viewer")!,
    };
}

/** Drags 40 px to the right and returns how far the image moved. */
async function drag(viewer: ViewerContext, el: HTMLElement) {
    const left = () => viewer.imageToViewerCoordinates({ x: 0, y: 0 }).x;
    const before = left();
    const at = (clientX: number) => ({
        pointerId: 1,
        button: 0,
        clientX,
        clientY: 20,
    });
    await fireEvent.pointerMove(el, at(20));
    await fireEvent.pointerDown(el, at(20));
    await fireEvent.pointerMove(el, at(60));
    await fireEvent.pointerUp(el, at(60));
    return left() - before;
}

describe("MainViewer", () => {
    beforeAll(() => {
        // jsdom has no pointer capture.
        Element.prototype.setPointerCapture ??= () => {};
        Element.prototype.releasePointerCapture ??= () => {};
    });
    afterEach(() => {
        pointArming.session = null;
    });

    it("a drag with the Cursor pans, but not while a region box waits or a form's point field is armed", async () => {
        const { viewer, segmentationContext, el } = renderViewport();
        expect(await drag(viewer, el)).toBeCloseTo(40);

        segmentationContext.regionToolActive = true;
        await tick();
        expect(await drag(viewer, el)).toBe(0);
        segmentationContext.regionToolActive = false;

        pointArming.session = {
            key: "form:1:lesions",
            canEdit: true,
            analysis: { cardinality: "list", coordinateSpace: "image" },
            getPoints: () => [],
            setPoints: vi.fn(),
            persist: vi.fn(),
        } as never;
        await tick();
        expect(await drag(viewer, el)).toBe(0);

        pointArming.session = null;
        await tick();
        expect(await drag(viewer, el)).toBeCloseTo(40);
    });

    it("says why the armed tool can't act in a viewport, without the options bar", async () => {
        const { workspace, segmentationContext } = renderViewport({
            resolution: { x: 0, y: 0, z: 0 },
        });
        expect(workspace.cantActReason()).toBeNull();

        workspace.arm("brush");
        expect(workspace.cantActReason()).toBe("Select a segmentation to draw");
        // A waiting region box takes the drag, so nothing is refused.
        segmentationContext.regionToolActive = true;
        expect(workspace.cantActReason()).toBeNull();
        segmentationContext.regionToolActive = false;

        workspace.arm("point");
        expect(workspace.cantActReason()).toBe(
            "Select a pointset to add points",
        );
        workspace.arm("etdrs");
        expect(workspace.cantActReason()).toBe("Select an ETDRS grid to place");
        workspace.arm("circle");
        expect(workspace.cantActReason()).toBe(
            "This image has no scale. Pick one in Scale.",
        );

        // An armed form point field takes the armed tool's place.
        pointArming.session = {
            key: "form:1:lesions",
            canEdit: true,
            analysis: { cardinality: "list", coordinateSpace: "volume" },
            getPoints: () => [],
            setPoints: vi.fn(),
            persist: vi.fn(),
        } as never;
        expect(workspace.cantActReason()).toBe(
            "These points go on an OCT volume. Select one.",
        );
        // Any viewport can be asked, not only the selected one.
        workspace.select(1);
        expect(workspace.cantActReason()).toBeNull();
        expect(workspace.cantActReason(workspace.handleAt(0))).toBe(
            "These points go on an OCT volume. Select one.",
        );
    });
});

const POINT_SCHEMA = BUILTIN_VIEWER_FORM_SCHEMA_NAMES.POINTSET_REGISTRATION;

/** Clicks the image at a point; image and viewer pixels are the same here. */
async function click(el: HTMLElement, x: number, y: number) {
    const at = { pointerId: 1, button: 0, clientX: x, clientY: y };
    await fireEvent.pointerMove(el, at);
    await fireEvent.pointerDown(el, at);
    await fireEvent.pointerUp(el, at);
}

/** A grid at scale 1: its fovea at (300, 300), its disc edge at (400, 300), so its outer ring's radius is 85 px. */
function addGrid(id: number, creatorId: number, imageId = "inst-1") {
    formAnnotations.set(id, {
        id,
        form_schema_id: 3,
        image_id: imageId,
        creator: { id: creatorId, name: `Grader ${creatorId}` },
        form_data: {
            fovea: { x: 300, y: 300 },
            disc_edge: { x: 400, y: 300 },
        },
    } as never);
}

/** A segmentation whose mask has `value` in the 512 px image's rows from `top` up to `bottom`. */
function addMask(
    id: number,
    top: number,
    bottom: number,
    over: Parameters<typeof graderSegmentation>[3] = {},
    value = 1,
) {
    const segmentation = graderSegmentation(id, ME, `Mask ${id}`, {
        data_representation: "Binary",
        width: 512,
        height: 512,
        image_projection_matrix: null,
        ...over,
    } as never);
    segmentations.set(id, segmentation);
    const data = new Uint8Array(512 * 512);
    data.fill(value, top * 512, bottom * 512);
    masks.set(id, data);
    return segmentation;
}
const REGISTRATION_SCHEMA = {
    type: "object",
    additionalProperties: {
        type: "array",
        items: {
            oneOf: [
                {
                    type: "object",
                    properties: {
                        x: { type: "number" },
                        y: { type: "number" },
                    },
                    required: ["x", "y"],
                },
                { type: "null" },
            ],
        },
    },
};
const masks = new Map<number, Uint8Array>();
const maskItems = new Map<number, unknown>();

/** The viewport at scale 1 with the masks above. */
function renderObjects(over: object = {}, config: object = {}) {
    const view = renderViewport(
        {
            getRenderBounds: () => ({}),
            getOrCreateSegmentationItem: (segmentation: { id: number }) => {
                const { id } = segmentation;
                if (!maskItems.has(id))
                    maskItems.set(id, {
                        segmentation,
                        savedScanIndices: [],
                        isEmptyForSlice: () => false,
                        getMask: () => ({
                            exportData: () => masks.get(id),
                            render: () => {},
                        }),
                    });
                return maskItems.get(id);
            },
            ...over,
        },
        config,
    );
    view.viewer.transform = Matrix.identity;
    return view;
}

/** Repaints and returns what it drew: the handles' centres and the texts. */
function drawn(viewer: ViewerContext) {
    const centres = new Set<string>();
    const texts: string[] = [];
    const record: Record<string, unknown> = {
        fillRect: (x: number, y: number, w: number, h: number) =>
            centres.add(`${x + w / 2},${y + h / 2}`),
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
    return { handles: [...centres].sort(), texts };
}
const handlesDrawn = (viewer: ViewerContext) => drawn(viewer).handles;

/** Loads the registration form's schema, without which no points show. */
function showRegistration() {
    formSchemasByName.set(POINT_SCHEMA, {
        id: 4,
        name: POINT_SCHEMA,
        schema: REGISTRATION_SCHEMA,
    } as never);
}

describe("a click with the Cursor", () => {
    beforeAll(() => {
        Element.prototype.setPointerCapture ??= () => {};
        Element.prototype.releasePointerCapture ??= () => {};
    });
    afterEach(() => {
        formAnnotations.clear();
        formSchemasByName.clear();
        segmentations.clear();
        modelSegmentations.clear();
        masks.clear();
        maskItems.clear();
    });

    it("picks a handle, then the selected object, then a stroke, then the topmost mask, else nothing", async () => {
        addGrid(11, ME);
        addMask(1, 0, 400);
        addMask(2, 0, 400);
        const { layers, segmentationContext, el } = renderObjects();
        layers.grids.setShown(11, true);
        const line = new Line({ x: 250, y: 320 }, { x: 350, y: 320 }, 0);
        const across = new Line({ x: 330, y: 250 }, { x: 330, y: 340 }, 0);
        layers.distance.add(line);
        layers.distance.add(across);
        for (const s of segmentations.values())
            segmentationContext.toggleShowSegmentation(s);
        const { selection } = layers;

        await click(el, 270, 320);
        expect(selection.line()).toBe(line);
        // Inside the grid, but the grid isn't selected: the mask on top.
        await click(el, 270, 345);
        expect(selection.segmentationItem()?.segmentation.id).toBe(2);
        // The grid's outer ring.
        await click(el, 215, 300);
        expect(selection.gridId()).toBe(11);
        // Inside the selected grid, on a line's stroke and off every stroke.
        await click(el, 270, 320);
        await click(el, 270, 345);
        expect(selection.gridId()).toBe(11);
        // A line's end wins from the selected grid.
        await click(el, 330, 340);
        expect(selection.line()).toBe(across);
        await click(el, 100, 450);
        expect(selection.value).toBeNull();
    });

    it("selects the mask a Draw tool paints in next, but a drag that starts on it pans", async () => {
        const mask = addMask(1, 0, 100);
        const { workspace, viewer, segmentationContext, layers, el } =
            renderObjects();
        segmentationContext.toggleShowSegmentation(mask);
        expect(await drag(viewer, el)).toBeCloseTo(40);
        expect(layers.selection.value).toBeNull();
        await click(el, 60, 20);
        workspace.arm("brush");
        expect(workspace.cantActReason()).toBeNull();
        expect(layers.drawTarget.name?.segmentation).toBe("Mask 1");
    });

    it("selects the topmost mask of any type, with the class under the pointer; I does the same", async () => {
        const below = addMask(1, 0, 400);
        const classes = addMask(
            2,
            0,
            200,
            { data_representation: "MultiClass" },
            3,
        );
        const { segmentationContext, layers, viewer, el } = renderObjects();
        segmentationContext.toggleShowSegmentation(below);
        segmentationContext.toggleShowSegmentation(classes);
        const { selection } = layers;
        await click(el, 100, 100);
        expect(selection.segmentationItem()?.segmentation.id).toBe(2);
        expect(segmentationContext.activeIndices).toBe(3);
        await click(el, 100, 300);
        expect(selection.segmentationItem()?.segmentation.id).toBe(1);

        viewer.active = true;
        viewer.activePanels.add("Segmentation");
        await fireEvent.pointerMove(el, { clientX: 100, clientY: 100 });
        await fireEvent.keyDown(el, { key: "i", code: "KeyI" });
        expect(selection.segmentationItem()?.segmentation.id).toBe(2);
        // A class whose eye is closed can't be seen, so it isn't picked.
        segmentationContext.toggleFeatureLayerVisibility(classes, 3);
        selection.select(null);
        await click(el, 100, 100);
        expect(selection.segmentationItem()?.segmentation.id).toBe(1);
    });

    it("selects another grader's grid, the AI's and a linked one", async () => {
        addGrid(12, 9);
        addGrid(13, ME, "inst-2");
        const { layers, viewer, el } = renderObjects();
        Object.assign(viewer.image.instance, {
            cf_keypoints: { fovea_xy: [300, 300], disc_edge_xy: [400, 300] },
        });
        const { grids, selection } = layers;
        for (const [key, selected] of [
            [12, { kind: "grid", id: 12 }],
            [13, { kind: "grid", id: 13 }],
            ["ai", { kind: "aiGrid" }],
        ] as const) {
            grids.hideAll();
            grids.setShown(key, true);
            await click(el, 215, 300);
            expect(selection.value).toEqual(selected);
        }
        // A closed eye: there is nothing to click.
        grids.hideAll();
        await click(el, 215, 300);
        expect(selection.value).toBeNull();
    });

    it("selects the registration whose point it hits, within 12 px whatever the point's drawn size", async () => {
        showRegistration();
        reg(21, 9, { "inst-1": [{ x: 100, y: 100 }] });
        const { layers, win, el } = renderObjects(
            {},
            { point_marker: { radius: 4 } },
        );
        win.pointsets.setCurrent(
            eyeKey({ patient: { id: 1 }, laterality: "R" }),
            21,
        );
        await tick();
        await click(el, 111, 100);
        expect(layers.selection.pointsetId()).toBe(21);
        await click(el, 113, 100);
        expect(layers.selection.value).toBeNull();
    });

    it("works with the keyboard cursor: Enter, arrows, Space", async () => {
        const { layers, el } = renderObjects();
        // The cursor starts in the middle of a viewport of 100 × 100.
        const line = new Line({ x: 60, y: 20 }, { x: 60, y: 90 }, 0);
        layers.distance.add(line);
        await fireEvent.keyDown(el, { key: "Enter" });
        await fireEvent.keyDown(el, { key: "ArrowRight", shiftKey: true });
        await fireEvent.keyDown(el, { key: " ", code: "Space" });
        await fireEvent.keyUp(el, { key: " ", code: "Space" });
        expect(layers.selection.line()).toBe(line);
    });

    it("leaves the selection alone while the overlays are hidden", async () => {
        const { layers, viewer, el } = renderObjects();
        const line = new Line({ x: 100, y: 100 }, { x: 200, y: 100 }, 0);
        layers.distance.add(line);
        await fireEvent.keyDown(el, { key: "h" });
        await click(el, 150, 100);
        expect(layers.selection.value).toBeNull();
        await fireEvent.keyUp(el, { key: "h" });
        await click(el, 150, 100);
        await fireEvent.keyDown(el, { key: "h" });
        await click(el, 300, 300);
        expect(viewer.hideOverlays).toBe(true);
        expect(layers.selection.line()).toBe(line);
    });

    it("shows the handles of what is under the pointer and of the selection, and points at what it can select", async () => {
        const { layers, viewer, el } = renderObjects();
        layers.distance.add(
            new Line({ x: 100, y: 100 }, { x: 200, y: 100 }, 0),
        );
        addGrid(11, 9);
        layers.grids.setShown(11, true);
        const lineEnds = ["100,100", "200,100"];
        const gridPoints = ["300,300", "400,300"];
        const at = (x: number, y: number) => ({ clientX: x, clientY: y });
        await fireEvent.pointerEnter(el);

        await fireEvent.pointerMove(el, at(150, 100));
        expect(handlesDrawn(viewer)).toEqual(lineEnds);
        expect(viewer.cursorStyle).toBe("pointer");
        await fireEvent.pointerMove(el, at(215, 300));
        expect(handlesDrawn(viewer)).toEqual(gridPoints);
        await fireEvent.pointerMove(el, at(50, 450));
        expect(handlesDrawn(viewer)).toEqual([]);
        expect(viewer.cursorStyle).toBe("grab");

        await click(el, 150, 100);
        await fireEvent.pointerMove(el, at(50, 450));
        expect(handlesDrawn(viewer)).toEqual(lineEnds);
        // Another viewport has the pointer.
        await fireEvent.pointerMove(el, at(215, 300));
        await fireEvent.pointerLeave(el);
        expect(handlesDrawn(viewer)).toEqual(lineEnds);
    });

    it("neither draws nor picks a line or a registration whose eye is closed; P still shows the one it edits", async () => {
        showRegistration();
        reg(21, ME, { "inst-1": [{ x: 100, y: 300 }] });
        const { workspace, layers, viewer, el } = renderObjects();
        const { hidden } = layers.mainViewerContext;
        const line = new Line({ x: 100, y: 100 }, { x: 200, y: 100 }, 0);
        layers.distance.add(line);
        layers.selection.select({ kind: "pointset", id: 21 });
        await tick();
        expect(drawn(viewer).texts).toEqual(["1000.00 µm", "1"]);

        hidden.add(line);
        hidden.add(21);
        await tick();
        expect(drawn(viewer).texts).toEqual([]);
        workspace.arm("point");
        await tick();
        expect(drawn(viewer).texts).toEqual(["1"]);
        workspace.arm("cursor");
        await tick();
        await click(el, 150, 100);
        expect(layers.selection.value).toBeNull();
        // Distance doesn't catch the hidden line's end either: it starts a new line there.
        workspace.arm("distance");
        await tick();
        await click(el, 200, 100);
        expect(layers.distance.lines).toHaveLength(2);
    });
});
