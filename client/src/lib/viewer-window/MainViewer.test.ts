import {
    cleanup,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from "@testing-library/svelte";
import { tick } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import { fromStore, writable } from "svelte/store";
import {
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";
import { BUILTIN_VIEWER_FORM_SCHEMA_NAMES } from "$lib/config/builtinFormSchemas";
import {
    formAnnotations,
    formSchemas,
    formSchemasByName,
    instances,
    modelSegmentations,
    segmentations,
} from "$lib/data/stores.svelte";
import { getSegmentationData, putFormAnnotationValue } from "$lib/data/helpers";
import { FormPointSession, pointArming } from "$lib/forms/pointArming.svelte";
import { storeFormOf } from "$lib/forms/testForms";
import { BlendStyles } from "$lib/layers/blendStyles";
import { Line } from "$lib/layers/distanceLines.svelte";
import {
    graderSegmentation,
    ME,
    modelSegmentation,
    reg,
} from "$lib/layers/testContexts";
import { Matrix } from "$lib/matrix";
import { AffineRegistration } from "$lib/registration/affine";
import { LinePhotoLocator } from "$lib/registration/photoLocators";
import { formAnnotationSavers } from "$lib/saving/formAnnotationSavers";
import { viewerOf } from "$lib/viewer/testViewer";
import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
import type { AbstractImage } from "$lib/webgl/abstractImage";
import type { Mask } from "$lib/webgl/mask.svelte";
import { SegmentationItem } from "$lib/webgl/segmentationItem.svelte";
import { constructors } from "$lib/webgl/segmentationState.svelte";
import { entry, NO_URL } from "$lib/workspace/testUtils";
import ToolOptionsBar from "$lib/workspace/tools/ToolOptionsBar.svelte";
import {
    VIEW_POSITIONS,
    Workspace,
    type ViewRole,
} from "$lib/workspace/workspace.svelte";
import MainViewer from "./MainViewer.svelte";

vi.mock("$lib/webgl/imageRenderer", () => ({
    BaseImageRenderer: class {
        renderImage() {}
    },
    getBaseUniforms: () => ({}),
}));
vi.mock("$lib/data/helpers", async (original) => ({
    ...(await original<typeof import("$lib/data/helpers")>()),
    putFormAnnotationValue: vi.fn(async () => {}),
    getSegmentationData: vi.fn(async () => null),
    updateSegmentationData: vi.fn(async () => ({ json: async () => ({}) })),
}));
vi.mock("$lib/webgl/imageEncoder", () => ({
    Base64Serializer: class {
        serialize(data: Uint8Array) {
            return JSON.stringify(Array.from(data));
        }
        // Decoding takes a moment, as a PNG's does.
        async deserialize(text: string) {
            await new Promise((done) => setTimeout(done, 5));
            return Uint8Array.from(JSON.parse(text));
        }
    },
}));
vi.mock("cornerstone-wado-image-loader", () => ({
    external: {},
    configure: vi.fn(),
}));
vi.mock("cornerstone-core", () => ({}));
vi.mock("dicom-parser", () => ({}));

/** A viewport with the real MainViewer on a synthetic colour image; `over` changes the image, `overWin` the window. */
function renderViewport(
    over: object = {},
    config: object = {},
    role?: ViewRole,
    overWin: object = {},
) {
    const workspace = new Workspace();
    const position = role ? VIEW_POSITIONS[role] : 0;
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
        instanceIds: ["inst-1"],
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
    Object.defineProperties(win, Object.getOwnPropertyDescriptors(overWin));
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
            ["viewportPosition", () => position],
            ["registrationViewRole", role],
            ["taskContext", { task: { task_definition: { config } } }],
        ]),
    });
    return {
        workspace,
        viewer,
        layers: workspace.handleAt(position)!.layers!,
        segmentationContext:
            workspace.handleAt(position)!.layers!.mainViewerContext
                .segmentationContext,
        el: container.querySelector<HTMLElement>(".viewer")!,
    };
}

/** Opens the viewport's image in its workspace and stores form 9101, which is about it. */
function openWithForm(workspace: Workspace) {
    storeFormOf("img-colour");
    workspace.hydrate([entry("img-colour")], NO_URL);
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
        formAnnotations.clear();
        formSchemas.clear();
        instances.clear();
    });

    it("a drag with the Cursor pans, but not while a region box waits or a form's point field is armed", async () => {
        const { viewer, segmentationContext, el } = renderViewport();
        expect(await drag(viewer, el)).toBeCloseTo(40);

        segmentationContext.regionToolActive = true;
        await tick();
        expect(await drag(viewer, el)).toBe(0);
        segmentationContext.regionToolActive = false;

        pointArming.session = {
            key: "form:9101:lesions",
            formId: 9101,
            canEdit: true,
            analysis: { cardinality: "list", coordinateSpace: "image" },
            getPoints: () => [],
            setPoints: vi.fn(),
            persist: vi.fn(),
            persistChanges: vi.fn(),
        } as never;
        await tick();
        expect(await drag(viewer, el)).toBe(0);

        pointArming.session = null;
        await tick();
        expect(await drag(viewer, el)).toBeCloseTo(40);
    });

    it("with no right panel, a drawn region box opens the dialog with its size; Redraw takes two clicks", async () => {
        const { viewer, segmentationContext, el } = renderViewport();
        viewer.transform = Matrix.identity;
        segmentationContext.regionToolActive = true;
        await tick();
        const at = (clientX: number, clientY: number) => ({
            pointerId: 1,
            button: 0,
            clientX,
            clientY,
        });
        await fireEvent.pointerMove(el, at(100, 150));
        await fireEvent.pointerDown(el, at(100, 150));
        await fireEvent.pointerMove(el, at(300, 250));
        await fireEvent.pointerUp(el, at(300, 250));
        const first = await screen.findByRole("dialog", {
            name: "New segmentation",
        });
        expect(
            within(first).getByRole("radio", { name: "Region box" }),
        ).toBeChecked();
        expect(
            within(first).getByText(/200 × 100 px on the image/),
        ).toBeInTheDocument();

        await fireEvent.click(
            within(first).getByRole("button", { name: "Redraw on image" }),
        );
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        await waitFor(() => expect(el).toHaveFocus());
        await click(el, 50, 50);
        await click(el, 80, 90);
        const second = await screen.findByRole("dialog", {
            name: "New segmentation",
        });
        expect(
            within(second).getByText(/30 × 40 px on the image/),
        ).toBeInTheDocument();
    });

    it("Draw on image in the dialog waits for a box, and closing the dialog gives focus to the viewport", async () => {
        const { segmentationContext, el } = renderViewport();
        segmentationContext.createDialog = {};
        const dialog = await screen.findByRole("dialog", {
            name: "New segmentation",
        });
        await fireEvent.click(
            within(dialog).getByRole("radio", { name: "Region box" }),
        );
        await fireEvent.click(
            within(dialog).getByRole("button", { name: "Draw on image" }),
        );
        expect(segmentationContext.regionToolActive).toBe(true);

        segmentationContext.regionToolActive = false;
        segmentationContext.createDialog = {};
        await fireEvent.click(
            within(
                await screen.findByRole("dialog", { name: "New segmentation" }),
            ).getByRole("button", { name: "Cancel" }),
        );
        await waitFor(() => expect(el).toHaveFocus());
    });

    it("a press while a region box waits places nothing with the armed tool", async () => {
        const { workspace, segmentationContext, layers, el } = renderViewport();
        workspace.arm("distance");
        segmentationContext.regionToolActive = true;
        await tick();
        await click(el, 50, 50);
        expect(layers.distance.lines).toHaveLength(0);
        expect(segmentationContext.regionToolActive).toBe(true);
        expect(workspace.armedTool).toBe("distance");
    });

    it("a region box and a form's point field never wait together: the last one started stays", async () => {
        const { segmentationContext } = renderViewport();
        const session = () =>
            ({
                key: "form:9101:lesions",
                formId: 9101,
                canEdit: true,
                analysis: { cardinality: "list", coordinateSpace: "image" },
                getPoints: () => [],
                setPoints: vi.fn(),
                persist: vi.fn(),
                persistChanges: vi.fn(),
            }) as never;
        pointArming.session = session();
        await tick();
        segmentationContext.regionToolActive = true;
        await tick();
        expect(pointArming.session).toBeNull();
        expect(segmentationContext.regionToolActive).toBe(true);

        segmentationContext.createFailed = "Drusen";
        pointArming.session = session();
        await tick();
        expect(pointArming.session).not.toBeNull();
        expect(segmentationContext.regionToolActive).toBe(false);
        // Another tool, so the options bar stops warning about a create.
        expect(segmentationContext.createFailed).toBeNull();
    });

    it("says why the armed tool can't act in a viewport, without the options bar", async () => {
        const { workspace, segmentationContext } = renderViewport({
            resolution: { x: 0, y: 0, z: 0 },
        });
        expect(workspace.cantActReason()).toBeNull();

        workspace.arm("segment");
        expect(workspace.cantActReason()).toBe(
            "Viewport 1 has nothing to paint into. Choose one in the list, or press I over a mask",
        );
        // A waiting region box takes the drag, so nothing is refused.
        segmentationContext.regionToolActive = true;
        expect(workspace.cantActReason()).toBeNull();
        segmentationContext.regionToolActive = false;

        // R in the grid places nothing; with no other image of this eye open it says to open one.
        workspace.arm("registration");
        expect(workspace.cantActReason()).toBe(
            "Open a second image of this eye to register",
        );
        workspace.arm("etdrs");
        expect(workspace.cantActReason()).toBeNull();
        workspace.arm("circle");
        expect(workspace.cantActReason()).toBe(
            "This image has no scale. Pick one in Scale.",
        );

        // An armed form point field takes the armed tool's place.
        openWithForm(workspace);
        pointArming.session = {
            key: "form:9101:lesions",
            formId: 9101,
            canEdit: true,
            analysis: { cardinality: "list", coordinateSpace: "volume" },
            getPoints: () => [],
            setPoints: vi.fn(),
            persist: vi.fn(),
            persistChanges: vi.fn(),
        } as never;
        expect(workspace.cantActReason()).toBe(
            "These points go on an OCT volume. Select one.",
        );
        // Any viewport can be asked, not only the selected one.
        workspace.select(1);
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
function renderObjects(
    over: object = {},
    config: object = {},
    role?: ViewRole,
) {
    const view = renderViewport(
        {
            getRenderBounds: () => ({}),
            segmentationItems: new SvelteMap(),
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
        role,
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
/** The registration view open on a registration, with R armed; the viewport is its Fixed. */
function openView(workspace: Workspace, id: number) {
    workspace.openRegistrationView(id, "img", null);
    workspace.arm("registration");
}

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

    it("selects the mask Segment paints in next, but a drag that starts on it pans", async () => {
        const mask = addMask(1, 0, 100);
        const { workspace, viewer, segmentationContext, layers, el } =
            renderObjects();
        segmentationContext.toggleShowSegmentation(mask);
        expect(await drag(viewer, el)).toBeCloseTo(40);
        expect(layers.selection.value).toBeNull();
        await click(el, 60, 20);
        workspace.arm("segment");
        expect(workspace.cantActReason()).toBeNull();
        expect(layers.drawTarget.name).toBe("Mask 1");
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
        await fireEvent.pointerMove(el, { clientX: 100, clientY: 100 });
        await fireEvent.keyDown(el, { key: "i", code: "KeyI" });
        expect(selection.segmentationItem()?.segmentation.id).toBe(2);
        // A class whose eye is closed can't be seen, so it isn't picked.
        segmentationContext.toggleFeatureLayerVisibility(classes, 3);
        selection.select(null);
        await click(el, 100, 100);
        expect(selection.segmentationItem()?.segmentation.id).toBe(1);
    });

    it("on the mask Segment paints into selects it again while something else is selected", async () => {
        const classes = addMask(
            2,
            0,
            200,
            { data_representation: "MultiClass" },
            3,
        );
        const { segmentationContext, layers, el } = renderObjects();
        segmentationContext.toggleShowSegmentation(classes);
        await click(el, 100, 100);
        layers.selection.select({ kind: "aiGrid" });
        await click(el, 100, 100);
        expect(layers.selection.segmentationItem()?.segmentation.id).toBe(2);
        expect(segmentationContext.activeIndices).toBe(3);
    });

    it("a click and I skip the selected mask while its eye or the eye of the class there is closed", async () => {
        const below = addMask(1, 0, 400);
        const classes = addMask(
            2,
            0,
            450,
            { data_representation: "MultiClass" },
            3,
        );
        const { segmentationContext, layers, viewer, el } = renderObjects();
        segmentationContext.toggleShowSegmentation(below);
        segmentationContext.toggleShowSegmentation(classes);
        const { selection } = layers;
        const selected = () => selection.segmentationItem()?.segmentation.id;
        const selectClasses = () =>
            segmentationContext.activateSegmentationItem(
                segmentationContext.getSegmentationItem(classes),
            );

        selectClasses();
        segmentationContext.toggleShowSegmentation(classes);
        await click(el, 100, 100);
        expect(selected()).toBe(1);

        selectClasses();
        segmentationContext.toggleFeatureLayerVisibility(classes, 3);
        viewer.active = true;
        await fireEvent.keyDown(el, { key: "i", code: "KeyI" });
        expect(selected()).toBe(1);

        // Only the hidden class is here, so this is empty image.
        selectClasses();
        await click(el, 100, 420);
        expect(selection.value).toBeNull();
    });

    it("I picks no mask in a task that hides Segmentation", async () => {
        const mask = addMask(1, 0, 400);
        const { segmentationContext, layers, viewer, el } = renderObjects(
            {},
            { layout: { hide: ["Segmentation"] } },
        );
        segmentationContext.toggleShowSegmentation(mask);
        viewer.active = true;
        await fireEvent.pointerMove(el, { clientX: 100, clientY: 100 });
        await fireEvent.keyDown(el, { key: "i", code: "KeyI" });
        expect(layers.selection.value).toBeNull();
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
        const { layers, el } = renderObjects(
            {},
            { point_marker: { radius: 4 } },
        );
        layers.mainViewerContext.shownPointsets.add(21);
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

    it("neither draws nor picks a line or a registration whose eye is closed", async () => {
        showRegistration();
        reg(21, ME, { "inst-1": [{ x: 100, y: 300 }] });
        const { workspace, layers, viewer, el } = renderObjects();
        const { hidden, shownPointsets } = layers.mainViewerContext;
        const line = new Line({ x: 100, y: 100 }, { x: 200, y: 100 }, 0);
        layers.distance.add(line);
        shownPointsets.add(21);
        await tick();
        expect(drawn(viewer).texts).toEqual(["1000.00 µm", "1"]);

        hidden.add(line);
        shownPointsets.delete(21);
        layers.selection.select({ kind: "pointset", id: 21 });
        await tick();
        expect(drawn(viewer).texts).toEqual([]);
        await click(el, 150, 100);
        expect(layers.selection.value).toBeNull();
        // Distance doesn't catch the hidden line's end either: it starts a new line there.
        workspace.arm("distance");
        await tick();
        await click(el, 200, 100);
        expect(layers.distance.lines).toHaveLength(2);
    });
});

describe("a drag with the Cursor", () => {
    beforeAll(() => {
        Element.prototype.setPointerCapture ??= () => {};
        Element.prototype.releasePointerCapture ??= () => {};
    });
    beforeEach(() => vi.mocked(putFormAnnotationValue).mockClear());
    afterEach(() => {
        formAnnotations.clear();
        formAnnotationSavers.clear();
        formSchemasByName.clear();
    });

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
        await fireEvent.pointerUp(el, at(to.at(-1)!));
    }
    const ends = (line: Line) => [
        [line.start.x, line.start.y],
        [line.end.x, line.end.y],
    ];
    const formData = (id: number) => formAnnotations.get(id)!.form_data;
    /** Where the image's corner is drawn; (0, 0) until the image pans. */
    const corner = (viewer: ViewerContext) =>
        viewer.imageToViewerCoordinates({ x: 0, y: 0 });

    it("selects and moves a line by its stroke, or one end by that end; on empty image it pans", async () => {
        const { layers, viewer, el } = renderObjects();
        const line = new Line({ x: 100, y: 100 }, { x: 200, y: 100 }, 0);
        layers.distance.add(line);
        await dragTo(el, [150, 100], [160, 110], [170, 130]);
        expect(ends(line)).toEqual([
            [120, 130],
            [220, 130],
        ]);
        expect(layers.selection.line()).toBe(line);
        // Grabbed 3 px beside the end, which moves as far as the pointer.
        layers.selection.select(null);
        await dragTo(el, [223, 130], [243, 180]);
        expect(ends(line)).toEqual([
            [120, 130],
            [240, 180],
        ]);
        expect(layers.selection.line()).toBe(line);
        expect(corner(viewer)).toEqual({ x: 0, y: 0 });

        await dragTo(el, [50, 450], [80, 440]);
        expect(corner(viewer)).toEqual({ x: 30, y: -10 });
        expect(ends(line)[0]).toEqual([120, 130]);
    });

    it("moves a whole grid by its ring or, once selected, by its inside, and one of its points by that point; each saves once, on the drop", async () => {
        addGrid(11, ME);
        const { layers, viewer, el } = renderObjects();
        layers.grids.setShown(11, true);
        await press(el, [215, 300], [215, 310], [225, 320]);
        expect(formData(11)).toEqual({
            fovea: { x: 310, y: 320 },
            disc_edge: { x: 410, y: 320 },
        });
        expect(layers.selection.gridId()).toBe(11);
        expect(putFormAnnotationValue).not.toHaveBeenCalled();
        await fireEvent.pointerUp(el, at([225, 320]));
        expect(vi.mocked(putFormAnnotationValue).mock.calls).toEqual([
            [
                11,
                {
                    fovea: { x: 310, y: 320 },
                    disc_edge: { x: 410, y: 320 },
                },
            ],
        ]);
        // Off every ring, spoke and handle, inside the outer ring.
        await dragTo(el, [250, 320], [240, 300]);
        expect(formData(11)).toEqual({
            fovea: { x: 300, y: 300 },
            disc_edge: { x: 400, y: 300 },
        });
        await dragTo(el, [400, 300], [410, 330]);
        await dragTo(el, [300, 300], [290, 280]);
        expect(formData(11)).toEqual({
            fovea: { x: 290, y: 280 },
            disc_edge: { x: 410, y: 330 },
        });
        await vi.waitFor(() =>
            expect(vi.mocked(putFormAnnotationValue).mock.lastCall).toEqual([
                11,
                formData(11),
            ]),
        );
        expect(corner(viewer)).toEqual({ x: 0, y: 0 });
    });

    it("moves one point of a registration, which saves once, on the drop", async () => {
        showRegistration();
        reg(21, ME, {
            "inst-1": [{ x: 100, y: 100 }, null, { x: 200, y: 100 }],
            "inst-2": [{ x: 5, y: 5 }],
        });
        const { layers, viewer, el } = renderObjects();
        layers.mainViewerContext.shownPointsets.add(21);
        await tick();
        await press(el, [200, 100], [210, 100], [230, 120]);
        const moved = {
            "inst-1": [{ x: 100, y: 100 }, null, { x: 230, y: 120 }],
            "inst-2": [{ x: 5, y: 5 }],
        };
        expect(formData(21)).toEqual(moved);
        expect(layers.selection.pointsetId()).toBe(21);
        expect(putFormAnnotationValue).not.toHaveBeenCalled();
        await fireEvent.pointerUp(el, at([230, 120]));
        expect(vi.mocked(putFormAnnotationValue).mock.calls).toEqual([
            [21, moved],
        ]);
        expect(corner(viewer)).toEqual({ x: 0, y: 0 });
    });

    it("draws every registration whose eye is open here, none at first, and picks and moves the point of either", async () => {
        showRegistration();
        reg(21, ME, { "inst-1": [{ x: 100, y: 100 }] });
        reg(22, ME, { "inst-1": [{ x: 300, y: 300 }] });
        reg(23, ME, { "inst-1": [{ x: 200, y: 400 }] });
        const { layers, viewer, el } = renderObjects();
        await tick();
        expect(drawn(viewer).texts).toEqual([]);
        layers.mainViewerContext.shownPointsets.add(21);
        layers.mainViewerContext.shownPointsets.add(22);
        await tick();
        expect(drawn(viewer).texts).toEqual(["1", "1"]);

        await dragTo(el, [300, 300], [320, 310]);
        expect(layers.selection.pointsetId()).toBe(22);
        expect(formData(22)).toEqual({ "inst-1": [{ x: 320, y: 310 }] });
        await dragTo(el, [100, 100], [110, 130]);
        expect(layers.selection.pointsetId()).toBe(21);
        expect(formData(21)).toEqual({ "inst-1": [{ x: 110, y: 130 }] });
        expect(formData(22)).toEqual({ "inst-1": [{ x: 320, y: 310 }] });
        // The closed eye's point is neither drawn nor picked.
        await dragTo(el, [200, 400], [210, 410]);
        expect(formData(23)).toEqual({ "inst-1": [{ x: 200, y: 400 }] });
        expect(corner(viewer)).toEqual({ x: 10, y: 10 });
    });

    it.each([
        [
            "another grader's grid",
            12,
            [215, 300],
            "Another grader's grid can't be moved.",
        ],
        ["the AI's grid", "ai", [215, 300], "The AI's grid can't be moved."],
        [
            "your own grid linked from another image",
            13,
            [300, 300],
            "This grid is on another image. Move it there.",
        ],
        [
            "another grader's registration",
            22,
            [100, 100],
            "Another grader's registration can't be moved.",
        ],
    ] as const)(
        "selects %s, pans and says why it doesn't move",
        async (_, key, from, reason) => {
            addGrid(12, 9);
            addGrid(13, ME, "inst-2");
            showRegistration();
            reg(22, 9, { "inst-1": [{ x: 100, y: 100 }] });
            const { workspace, layers, viewer, el } = renderObjects();
            Object.assign(viewer.image.instance, {
                cf_keypoints: {
                    fovea_xy: [300, 300],
                    disc_edge_xy: [400, 300],
                },
            });
            if (key === 22) layers.mainViewerContext.shownPointsets.add(22);
            else layers.grids.setShown(key, true);
            await tick();
            const before = key === "ai" ? null : formData(key);
            await dragTo(el, [...from], [from[0] + 20, from[1] + 10]);
            expect(layers.selection.value).toEqual(
                key === "ai"
                    ? { kind: "aiGrid" }
                    : { kind: key === 22 ? "pointset" : "grid", id: key },
            );
            expect(workspace.warning).toBe(reason);
            expect(corner(viewer)).toEqual({ x: 20, y: 10 });
            if (key !== "ai") expect(formData(key)).toEqual(before);
            expect(putFormAnnotationValue).not.toHaveBeenCalled();
        },
    );

    it("pans while the overlays are hidden, by H or by the toggle, and moves nothing", async () => {
        const { layers, viewer, el } = renderObjects();
        const line = new Line({ x: 100, y: 100 }, { x: 200, y: 100 }, 0);
        layers.distance.add(line);
        await fireEvent.keyDown(el, { key: "h" });
        await dragTo(el, [150, 100], [170, 100]);
        await fireEvent.keyUp(el, { key: "h" });
        viewer.hideToggle.on = true;
        await dragTo(el, [170, 100], [190, 100]);
        expect(corner(viewer)).toEqual({ x: 40, y: 0 });
        expect(ends(line)[0]).toEqual([100, 100]);
        expect(layers.selection.value).toBeNull();
    });

    it("moves with the keyboard cursor: hold Space and press the arrows, one pixel at a time", async () => {
        const { layers, el } = renderObjects();
        // The cursor starts in the middle of a viewport of 100 × 100.
        const line = new Line({ x: 50, y: 20 }, { x: 50, y: 90 }, 0);
        layers.distance.add(line);
        const space = { key: " ", code: "Space" };
        await fireEvent.keyDown(el, { key: "Enter" });
        await fireEvent.keyDown(el, space);
        await fireEvent.keyDown(el, { key: "ArrowRight" });
        await fireEvent.keyUp(el, space);
        expect(ends(line)).toEqual([
            [51, 20],
            [51, 90],
        ]);
        await fireEvent.keyDown(el, space);
        await fireEvent.keyDown(el, { key: "ArrowDown", shiftKey: true });
        await fireEvent.keyUp(el, space);
        await fireEvent.keyDown(el, { key: "ArrowLeft" });
        expect(ends(line)).toEqual([
            [51, 30],
            [51, 100],
        ]);
    });

    const undo = (el: HTMLElement) =>
        fireEvent.keyDown(el, { key: "z", ctrlKey: true });
    const redo = (el: HTMLElement) =>
        fireEvent.keyDown(el, { key: "y", ctrlKey: true });
    const gridAt = (fx: number, fy: number, dx: number, dy: number) => ({
        fovea: { x: fx, y: fy },
        disc_edge: { x: dx, y: dy },
    });
    /** What has been sent to the server, in order. */
    const sent = () =>
        vi.mocked(putFormAnnotationValue).mock.calls.map(([, data]) => data);

    it("Ctrl+Z takes back the last change to the image whatever is selected, and Ctrl+Y or Ctrl+Shift+Z does it again", async () => {
        const { layers, el } = renderObjects();
        const line = new Line({ x: 100, y: 100 }, { x: 200, y: 100 }, 0);
        const other = new Line({ x: 100, y: 300 }, { x: 200, y: 300 }, 0);
        layers.distance.add(line);
        layers.distance.add(other);
        await dragTo(el, [150, 100], [150, 120]);
        await dragTo(el, [150, 300], [150, 310]);
        await dragTo(el, [200, 120], [220, 150]);
        const drawnAt = [
            [100, 100],
            [200, 100],
        ];
        const otherAt = (y: number) => [
            [100, y],
            [200, y],
        ];

        // The other line is selected, and then nothing.
        await click(el, 100, 310);
        await undo(el);
        expect(ends(line)).toEqual([
            [100, 120],
            [200, 120],
        ]);
        expect(ends(other)).toEqual(otherAt(310));
        expect(layers.selection.line()).toBe(other);
        layers.selection.select(null);
        await undo(el);
        expect(ends(other)).toEqual(otherAt(300));
        await undo(el);
        expect(ends(line)).toEqual(drawnAt);
        // Nothing is left to take back.
        await undo(el);
        expect(ends(line)).toEqual(drawnAt);
        await redo(el);
        await fireEvent.keyDown(el, {
            key: "Z",
            ctrlKey: true,
            shiftKey: true,
        });
        expect(ends(line)).toEqual([
            [100, 120],
            [200, 120],
        ]);
        expect(ends(other)).toEqual(otherAt(310));
        expect(layers.selection.value).toBeNull();

        // A new edit after an undo leaves nothing to redo.
        await undo(el);
        await dragTo(el, [100, 120], [90, 120]);
        await redo(el);
        expect(ends(other)).toEqual(otherAt(300));
        expect(ends(line)[0]).toEqual([90, 120]);
    });

    it("undo and redo of a grid save the result whatever is selected, also while a save runs or after one failed", async () => {
        addGrid(11, ME);
        const { layers, el } = renderObjects();
        layers.grids.setShown(11, true);
        const state = () => formAnnotationSavers.get(11)!.state;
        const put = vi.mocked(putFormAnnotationValue);
        const placed = gridAt(300, 300, 400, 300);
        const moved = gridAt(320, 320, 400, 300);
        let finish!: () => void;
        put.mockReturnValueOnce(
            new Promise<void>((resolve) => (finish = resolve)) as never,
        );
        await dragTo(el, [300, 300], [320, 320]);
        layers.selection.select(null);
        await undo(el);
        expect(formData(11)).toEqual(placed);
        expect(state()).toBe("saving");
        expect(sent()).toEqual([moved]);
        finish();
        await vi.waitFor(() => expect(state()).toBe("synced"));
        expect(sent()).toEqual([moved, placed]);

        const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
        put.mockRejectedValueOnce(new Error("offline"));
        await redo(el);
        expect(formData(11)).toEqual(moved);
        await vi.waitFor(() => expect(state()).toBe("error"));
        await undo(el);
        await vi.waitFor(() => expect(state()).toBe("synced"));
        expect(sent()).toEqual([moved, placed, moved, placed]);
        quiet.mockRestore();
    });

    it.each(["cursor", "distance"] as const)(
        "a drag of a line's end that Esc cancels leaves no undo step (%s)",
        async (tool) => {
            const { workspace, layers, el } = renderObjects();
            const line = new Line({ x: 100, y: 100 }, { x: 200, y: 100 }, 0);
            layers.distance.add(line);
            workspace.arm(tool);
            await tick();
            await dragTo(el, [200, 100], [230, 100]);
            await press(el, [230, 100], [260, 160]);
            await fireEvent.keyDown(el, { key: "Escape" });
            await fireEvent.pointerUp(el, at([260, 160]));
            expect(ends(line)[1]).toEqual([230, 100]);
            await undo(el);
            expect(ends(line)[1]).toEqual([200, 100]);
        },
    );

    it("a drag of a grid's point that Esc cancels leaves no undo step, and no key undoes during a drag", async () => {
        addGrid(11, ME);
        const { layers, el } = renderObjects();
        layers.grids.setShown(11, true);
        layers.grids.setCurrent(11);
        await dragTo(el, [300, 300], [320, 320]);
        await press(el, [320, 320], [340, 340]);
        await undo(el);
        expect(formData(11)).toEqual(gridAt(340, 340, 400, 300));
        await fireEvent.keyDown(el, { key: "Escape" });
        await fireEvent.pointerUp(el, at([340, 340]));
        expect(formData(11)).toEqual(gridAt(320, 320, 400, 300));
        await undo(el);
        expect(formData(11)).toEqual(gridAt(300, 300, 400, 300));
        // The next drag starts its step from here, not from the cancelled one.
        await dragTo(el, [300, 300], [350, 350]);
        await undo(el);
        expect(formData(11)).toEqual(gridAt(300, 300, 400, 300));
    });

    it("undo leaves your grid alone on an image it is only linked to", async () => {
        addGrid(13, ME);
        const { layers, el } = renderObjects();
        layers.grids.setShown(13, true);
        await dragTo(el, [300, 300], [320, 320]);
        const moved = formData(13);
        formAnnotations.set(13, {
            ...formAnnotations.get(13)!,
            image_id: "inst-2",
        });
        await undo(el);
        expect(formData(13)).toEqual(moved);
        expect(putFormAnnotationValue).toHaveBeenCalledOnce();
    });

    it("a Cursor drag of a registration point is a step on its image: undo puts it back and saves, opens the eye, and leaves another image's later change", async () => {
        showRegistration();
        reg(21, ME, {
            "inst-1": [{ x: 100, y: 100 }],
            "inst-2": [{ x: 5, y: 5 }],
        });
        const { layers, el } = renderObjects();
        layers.mainViewerContext.shownPointsets.add(21);
        await tick();
        await dragTo(el, [100, 100], [130, 120]);
        // Another viewport moves inst-2's point, then this eye closes.
        formAnnotations.set(21, {
            ...formAnnotations.get(21)!,
            form_data: {
                "inst-1": [{ x: 130, y: 120 }],
                "inst-2": [{ x: 9, y: 9 }],
            },
        });
        layers.mainViewerContext.shownPointsets.delete(21);
        layers.selection.select(null);
        await undo(el);
        const back = {
            "inst-1": [{ x: 100, y: 100 }],
            "inst-2": [{ x: 9, y: 9 }],
        };
        expect(formData(21)).toEqual(back);
        expect(sent().at(-1)).toEqual(back);
        expect(layers.mainViewerContext.shownPointsets.has(21)).toBe(true);
        await redo(el);
        expect(formData(21)).toEqual({
            "inst-1": [{ x: 130, y: 120 }],
            "inst-2": [{ x: 9, y: 9 }],
        });
    });

    it("undo passes over a registration point's move once that image's points have changed since, as pairs added in the registration view do", async () => {
        showRegistration();
        reg(21, ME, {
            "inst-1": [{ x: 100, y: 100 }],
            "inst-2": [{ x: 5, y: 5 }],
        });
        const { layers, el } = renderObjects();
        layers.mainViewerContext.shownPointsets.add(21);
        await tick();
        await dragTo(el, [100, 100], [130, 120]);
        const withPair = {
            "inst-1": [
                { x: 130, y: 120 },
                { x: 300, y: 300 },
            ],
            "inst-2": [
                { x: 5, y: 5 },
                { x: 9, y: 9 },
            ],
        };
        formAnnotations.set(21, {
            ...formAnnotations.get(21)!,
            form_data: withPair,
        });
        await undo(el);
        expect(formData(21)).toEqual(withPair);
    });

    it("undo passes over the changes of a registration deleted since", async () => {
        showRegistration();
        reg(21, ME, { "inst-1": [{ x: 300, y: 300 }] });
        const { layers, el } = renderObjects();
        layers.mainViewerContext.shownPointsets.add(21);
        const line = new Line({ x: 100, y: 100 }, { x: 200, y: 100 }, 0);
        layers.distance.add(line);
        await tick();
        await dragTo(el, [150, 100], [150, 120]);
        await dragTo(el, [300, 300], [310, 310]);
        formAnnotations.delete(21);
        await undo(el);
        expect(ends(line)).toEqual([
            [100, 100],
            [200, 100],
        ]);
    });

    it("a line drawn is one undo step, and so is its end dragged with Distance armed", async () => {
        const { workspace, layers, el } = renderObjects();
        const older = new Line({ x: 100, y: 300 }, { x: 200, y: 300 }, 0);
        layers.distance.add(older);
        await dragTo(el, [150, 300], [150, 310]);
        workspace.arm("distance");
        await tick();
        await click(el, 100, 100);
        // Nothing is taken back while the line waits for its end.
        await undo(el);
        expect(ends(older)[0]).toEqual([100, 310]);
        await click(el, 200, 100);
        const line = layers.distance.lines[1];
        workspace.arm("distance");
        await tick();
        await dragTo(el, [200, 100], [210, 110], [220, 150]);
        await undo(el);
        expect(ends(line)).toEqual([
            [100, 100],
            [200, 100],
        ]);
        await undo(el);
        expect(layers.distance.lines).toEqual([older]);
        expect(workspace.armedTool).toBe("distance");
        await redo(el);
        await redo(el);
        expect(layers.distance.lines).toEqual([older, line]);
        expect(ends(line)).toEqual([
            [100, 100],
            [220, 150],
        ]);
    });

    /** A viewport with a line moved once, then deleted with Del while Distance is armed. */
    async function deletedLine() {
        const view = renderObjects();
        const { workspace, layers, el } = view;
        const lines = [100, 200, 300].map(
            (y) => new Line({ x: 100, y }, { x: 200, y }, 0),
        );
        for (const line of lines) layers.distance.add(line);
        await dragTo(el, [150, 200], [150, 220]);
        workspace.arm("distance");
        await tick();
        await fireEvent.pointerEnter(el);
        await fireEvent.pointerMove(el, at([200, 220]));
        await fireEvent.keyDown(el, { key: "Delete" });
        /** Each line's place in the list; -1 for a deleted one. */
        const places = () => lines.map((l) => layers.distance.lines.indexOf(l));
        expect(places()).toEqual([0, -1, 1]);
        return { ...view, lines, places };
    }

    it("deleting a line leaves the selection alone; Ctrl+Z brings the line back in its place, with its earlier changes, also after another viewport was selected", async () => {
        addGrid(11, ME);
        const { workspace, layers, el, lines, places } = await deletedLine();
        layers.selection.select({ kind: "grid", id: 11 });
        await undo(el);
        expect(places()).toEqual([0, 1, 2]);
        await redo(el);
        expect(places()).toEqual([0, -1, 1]);
        expect(layers.selection.gridId()).toBe(11);

        workspace.select(1);
        await tick();
        workspace.select(0);
        await tick();
        await undo(el);
        expect(places()).toEqual([0, 1, 2]);
        await undo(el);
        expect(ends(lines[1])).toEqual([
            [100, 200],
            [200, 200],
        ]);
        expect(layers.selection.gridId()).toBe(11);
    });

    /** A segmentation of a 2 × 2 image whose strokes fill its first pixel. */
    function drawable(id: number, image: AbstractImage) {
        const segmentation = graderSegmentation(id, ME, `Mask ${id}`, {
            data_representation: "Binary",
            scan_indices: [],
        });
        segmentations.set(id, segmentation);
        const item = new SegmentationItem(image, segmentation);
        return {
            item,
            stroke: (scan: number) => item.draw(scan, null as never, {}),
            pixels: (scan: number) =>
                Array.from(item.getMask(scan)!.exportData()),
        };
    }

    /** Runs `check` with masks that need no WebGL. */
    async function withMasks(check: () => Promise<void>) {
        const realBinary = constructors.Binary;
        constructors.Binary = class {
            planeWidth = 2;
            planeHeight = 2;
            data = new Uint8Array(4);
            exportData() {
                return this.data.slice();
            }
            importData(data: Uint8Array) {
                this.data = data.slice();
            }
            draw() {
                this.data[0] = 1;
            }
        } as never;
        try {
            await check();
        } finally {
            constructors.Binary = realBinary;
            segmentations.clear();
        }
    }

    it("strokes, imports and lines share one history; Ctrl+Z goes to the B-scan of the change and passes over a deleted segmentation's", () =>
        withMasks(async () => {
            const { layers, viewer, el } = renderObjects({
                is3D: true,
                is2D: false,
                depth: 128,
            });
            const { stroke, item, pixels } = drawable(31, viewer.image);
            const line = new Line({ x: 100, y: 100 }, { x: 200, y: 100 }, 9);
            layers.distance.add(line);
            await stroke(5);
            viewer.setIndex(9);
            await dragTo(el, [150, 100], [150, 120]);
            await item.importOther(5, {
                exportData: () => new Uint8Array([0, 1, 1, 0]),
                planeWidth: 2,
                planeHeight: 2,
                segmentation: {
                    data_representation: "Binary",
                    image_projection_matrix: null,
                },
            } as unknown as Mask);
            const gone = drawable(32, viewer.image);
            await gone.stroke(7);
            segmentations.delete(32);

            viewer.setIndex(20);
            await undo(el);
            await vi.waitFor(() => expect(pixels(5)).toEqual([1, 0, 0, 0]));
            expect(viewer.index).toBe(5);
            await undo(el);
            expect(ends(line)[0]).toEqual([100, 100]);
            expect(viewer.index).toBe(9);
            await undo(el);
            await vi.waitFor(() => expect(pixels(5)).toEqual([0, 0, 0, 0]));
            expect(viewer.index).toBe(5);

            for (let i = 0; i < 3; i++) await redo(el);
            await vi.waitFor(() => expect(pixels(5)).toEqual([0, 1, 1, 0]));
            expect(ends(line)[0]).toEqual([100, 120]);
            expect(gone.pixels(7)).toEqual([1, 0, 0, 0]);
        }));

    it("undo and redo open the eye of the segmentation they change, and leave the selection and the other eyes alone", () =>
        withMasks(async () => {
            const { layers, segmentationContext, viewer, el } = renderObjects();
            const shown = () =>
                segmentationContext.visibleGraderSegmentations.map((s) => s.id);
            const line = new Line({ x: 100, y: 100 }, { x: 200, y: 100 }, 0);
            layers.distance.add(line);
            const { stroke } = drawable(31, viewer.image);
            const other = drawable(32, viewer.image);
            const third = addMask(33, 0, 0);
            segmentationContext.toggleShowSegmentation(third);
            await stroke(0);
            await dragTo(el, [150, 100], [150, 120]);

            // Only the line changes, so no eye opens.
            await undo(el);
            expect(shown()).toEqual([33]);

            segmentationContext.segmentationItem = other.item;
            await undo(el);
            expect(shown()).toEqual([31, 33]);
            expect(segmentationContext.segmentationItem).toBe(other.item);

            segmentationContext.showOnlySegmentation(third);
            layers.selection.select(null);
            await redo(el);
            expect(shown()).toEqual([31, 33]);
            expect(layers.selection.value).toBeNull();
        }));

    it("undo and redo open the eye of the grid they change, and leave the selection and the other grids' eyes alone", async () => {
        for (const id of [11, 12, 13]) addGrid(id, ME);
        const { layers, el } = renderObjects();
        const { grids, selection } = layers;
        const line = new Line({ x: 100, y: 100 }, { x: 200, y: 100 }, 0);
        layers.distance.add(line);
        grids.setShown(11, true);
        // The fovea, then the whole grid by its inside.
        await dragTo(el, [300, 300], [320, 320]);
        await dragTo(el, [340, 340], [350, 350]);
        await dragTo(el, [150, 100], [150, 120]);
        grids.hideAll();
        grids.setShown(13, true);

        // Only the line changes, so no eye opens.
        await undo(el);
        expect(grids.shownKeys()).toEqual([13]);

        selection.select({ kind: "grid", id: 12 });
        await undo(el);
        expect(formData(11)).toEqual(gridAt(320, 320, 400, 300));
        expect(grids.shownKeys()).toEqual([13, 11]);
        expect(selection.gridId()).toBe(12);

        grids.setShown(11, false);
        await undo(el);
        expect(formData(11)).toEqual(gridAt(300, 300, 400, 300));
        expect(grids.shownKeys()).toEqual([13, 11]);

        grids.setShown(11, false);
        selection.select(null);
        await redo(el);
        expect(formData(11)).toEqual(gridAt(320, 320, 400, 300));
        expect(grids.shownKeys()).toEqual([13, 11]);
        expect(selection.value).toBeNull();
    });

    it("undo opens the eye under hidden overlays and leaves them hidden, by H or by the toggle", () =>
        withMasks(async () => {
            const { segmentationContext, viewer, el } = renderObjects();
            const { stroke } = drawable(31, viewer.image);
            const shown = () =>
                segmentationContext.visibleGraderSegmentations.map((s) => s.id);
            await stroke(0);
            await fireEvent.keyDown(el, { key: "h" });
            await undo(el);
            expect(shown()).toEqual([31]);
            expect(viewer.hideOverlays).toBe(true);
            await fireEvent.keyUp(el, { key: "h" });
            expect(viewer.hideOverlays).toBe(false);

            segmentationContext.hideAll();
            viewer.hideToggle.on = true;
            await redo(el);
            expect(shown()).toEqual([31]);
            expect(viewer.hideToggle.on).toBe(true);
        }));

    it("Ctrl+Z waits for a stroke on a mask that is still loading, instead of taking back an older change", () =>
        withMasks(async () => {
            const { layers, viewer, el } = renderObjects();
            const line = new Line({ x: 100, y: 100 }, { x: 200, y: 100 }, 0);
            layers.distance.add(line);
            await dragTo(el, [150, 100], [150, 120]);
            let load!: (value: null) => void;
            vi.mocked(getSegmentationData).mockReturnValueOnce(
                new Promise((resolve) => (load = resolve)) as never,
            );
            const { stroke, pixels } = drawable(31, viewer.image);
            const landed = stroke(0);
            await undo(el);
            expect(ends(line)[0]).toEqual([100, 120]);
            load(null);
            await landed;
            expect(pixels(0)).toEqual([1, 0, 0, 0]);
            await undo(el);
            await vi.waitFor(() => expect(pixels(0)).toEqual([0, 0, 0, 0]));
            expect(ends(line)[0]).toEqual([100, 120]);
        }));

    it("keeps a stroke made right after Ctrl+Z", () =>
        withMasks(async () => {
            const { viewer, el } = renderObjects();
            const { stroke, pixels } = drawable(31, viewer.image);
            await stroke(0);
            await undo(el);
            await stroke(0);
            await new Promise((done) => setTimeout(done, 20));
            expect(pixels(0)).toEqual([1, 0, 0, 0]);
        }));

    it.each([
        [
            "another tool is armed",
            (el: HTMLElement) => fireEvent.keyDown(el, { key: "d" }),
        ],
        ["the viewport loses focus", (el: HTMLElement) => fireEvent.blur(el)],
    ])("drops the object and saves it when %s mid-drag", async (_, end) => {
        addGrid(11, ME);
        const { layers, el } = renderObjects();
        layers.grids.setShown(11, true);
        await press(el, [300, 300], [320, 320]);
        await end(el);
        expect(putFormAnnotationValue).toHaveBeenCalledWith(
            11,
            expect.objectContaining({ fovea: { x: 320, y: 320 } }),
        );
        await fireEvent.pointerMove(el, at([340, 340]));
        expect(formData(11)).toMatchObject({ fovea: { x: 320, y: 320 } });
    });
});

describe("a removed OCT", () => {
    it("takes its localizer lines and its projection from the other images; opened again, they are back", async () => {
        const open = writable(["inst-1", "oct-1", "oct-2"]);
        const openIds = fromStore(open);
        const painted: string[] = [];
        const locators = ["oct-1", "oct-2"].map((oct, i) => {
            const at = 100 * (i + 1);
            const locator = new LinePhotoLocator(
                "img-colour",
                oct,
                { x: 10, y: at },
                { x: 90, y: at },
                0,
                512,
            );
            vi.spyOn(locator, "paint").mockImplementation(
                () => void painted.push(oct),
            );
            return locator;
        });
        const { layers, viewer } = renderViewport({}, {}, undefined, {
            get instanceIds() {
                return openIds.current;
            },
            photoLocators: new Map([["img-colour", locators]]),
            enfaceProjectionManagers: new Map(
                ["oct-1", "oct-2"].map((oct) => [
                    oct,
                    { octImage: { width: 512, depth: 49 } },
                ]),
            ),
            registration: {
                revision: 0,
                getPosition: vi.fn(),
                setPosition: vi.fn(),
                getLinkedImgIds: () => new Set(),
                getPath: (from: string, to: string) => [from, to],
                getRegistrationItem: (from: string, to: string) =>
                    new AffineRegistration(from, to, Matrix.identity),
                mapPosition: (_from: string, _to: string, p: unknown) => p,
            },
        });
        Object.assign(viewer.image, { getRenderBounds: () => ({}) });
        layers.localizer.set("all");
        layers.localizer.toggle();
        /** The OCTs with a localizer line, with a drawn one, and with a projection. */
        const octs = () => {
            painted.length = 0;
            drawn(viewer);
            return [
                layers.localizer.locators().map((l) => l.octImageId),
                [...painted],
                layers.projectionSources.map((s) => s.octPublicId),
            ];
        };
        const both = ["oct-1", "oct-2"];
        await tick();
        expect(octs()).toEqual([both, both, both]);

        layers.selection.select({ kind: "projection", octId: "oct-1" });
        open.set(["inst-1", "oct-2"]);
        await tick();
        expect(octs()).toEqual([["oct-2"], ["oct-2"], ["oct-2"]]);
        expect(layers.selection.value).toBeNull();

        layers.selection.select({ kind: "localizer" });
        open.set(["inst-1"]);
        await tick();
        expect(octs()).toEqual([[], [], []]);
        expect(layers.selection.value).toBeNull();

        open.set(["inst-1", "oct-1", "oct-2"]);
        await tick();
        expect(octs()).toEqual([both, both, both]);
    });
});

describe("another tool armed in mid-drag", () => {
    beforeAll(() => {
        Element.prototype.setPointerCapture ??= () => {};
        Element.prototype.releasePointerCapture ??= () => {};
    });
    beforeEach(() => vi.mocked(putFormAnnotationValue).mockClear());
    afterEach(() => {
        pointArming.session = null;
        formAnnotations.clear();
        formAnnotationSavers.clear();
        formSchemas.clear();
        formSchemasByName.clear();
        instances.clear();
    });

    async function dragWithoutRelease(
        el: HTMLElement,
        from: number,
        to: number,
    ) {
        const at = (px: number) => ({
            pointerId: 1,
            button: 0,
            clientX: px,
            clientY: px,
        });
        await fireEvent.pointerMove(el, at(from));
        await fireEvent.pointerDown(el, at(from));
        await fireEvent.pointerMove(el, at(to));
    }

    it("saves a registration's point where R left it in the view", async () => {
        showRegistration();
        reg(21, ME, { "inst-1": [{ x: 100, y: 100 }] });
        const { workspace, el } = renderObjects({}, {}, "fixed");
        openView(workspace, 21);
        await tick();
        await dragWithoutRelease(el, 100, 120);
        await fireEvent.keyDown(el, { key: "v" });
        expect(vi.mocked(putFormAnnotationValue).mock.calls).toEqual([
            [21, { "inst-1": [{ x: 120, y: 120 }] }],
        ]);
    });

    it("saves a form's point where the field left it", async () => {
        const { workspace, el } = renderObjects();
        openWithForm(workspace);
        const save = vi.fn();
        pointArming.session = new FormPointSession({
            key: "form:9101:lesions",
            formId: 9101,
            canEdit: true,
            pointStyle: "circle",
            radius: 12,
            color: "red",
            form: "Lesions #1",
            analysis: {
                cardinality: "list",
                coordinateSpace: "enface2d",
                addressing: "byImage",
                sparse: false,
                enumExtras: [],
            } as never,
            initialValue: { "inst-1": [{ x: 100, y: 100 }] },
            setFieldValue: save,
        });
        await tick();
        await dragWithoutRelease(el, 100, 120);
        workspace.arm("segment");
        await tick();
        expect(save).toHaveBeenLastCalledWith({
            "inst-1": [{ x: 120, y: 120 }],
        });
    });
});

describe("Distance", () => {
    beforeAll(() => {
        Element.prototype.setPointerCapture ??= () => {};
        Element.prototype.releasePointerCapture ??= () => {};
    });

    it("hands back to the Cursor when the line is finished, with the line selected and the keys in the viewport", async () => {
        const { workspace, layers, el } = renderObjects();
        const other = document.createElement("button");
        document.body.append(other);
        workspace.arm("distance");
        await tick();
        await click(el, 100, 100);
        expect(workspace.armedTool).toBe("distance");
        other.focus();
        await click(el, 200, 150);
        other.remove();
        const [line] = layers.distance.lines;
        expect(workspace.armedTool).toBe("cursor");
        expect(layers.selection.line()).toBe(line);
        expect(document.activeElement).toBe(el);
        // The next click selects; it doesn't start another line.
        await click(el, 300, 300);
        expect(layers.distance.lines).toEqual([line]);
        expect(layers.selection.value).toBeNull();
    });

    it("drops a line without its end when another tool is armed, but not when another viewport is selected", async () => {
        const { workspace, layers, el } = renderObjects();
        workspace.arm("distance");
        await tick();
        await click(el, 100, 100);
        workspace.select(1);
        await tick();
        expect(layers.distance.lines).toHaveLength(1);
        expect(layers.distance.drawing).toBe(layers.distance.lines[0]);

        workspace.arm("cursor");
        expect(layers.distance.lines).toEqual([]);
        workspace.arm("distance");
        await tick();
        await click(el, 300, 300);
        expect(layers.distance.lines).toHaveLength(1);
        expect(layers.distance.drawing).toBeDefined();
    });
});

describe("Esc", () => {
    beforeAll(() => {
        Element.prototype.setPointerCapture ??= () => {};
        Element.prototype.releasePointerCapture ??= () => {};
    });
    beforeEach(() => vi.mocked(putFormAnnotationValue).mockClear());
    afterEach(() => {
        pointArming.session = null;
        formAnnotations.clear();
        formAnnotationSavers.clear();
        formSchemas.clear();
        formSchemasByName.clear();
        instances.clear();
    });

    const esc = (el: HTMLElement) => fireEvent.keyDown(el, { key: "Escape" });
    const SPACE = { key: " ", code: "Space" };
    const at = (clientX: number, clientY: number) => ({
        pointerId: 1,
        button: 0,
        clientX,
        clientY,
    });
    /** Presses at a point and moves 20 px right and down, without the release. */
    async function pressAndMove(el: HTMLElement, x: number, y: number) {
        await fireEvent.pointerMove(el, at(x, y));
        await fireEvent.pointerDown(el, at(x, y));
        await fireEvent.pointerMove(el, at(x + 20, y + 20));
    }
    /** The rest of a press that Esc cancelled. */
    async function moveOnAndRelease(el: HTMLElement) {
        await fireEvent.pointerMove(el, at(350, 350));
        await fireEvent.pointerUp(el, at(350, 350));
    }
    const formData = (id: number) => formAnnotations.get(id)!.form_data;

    it("takes back one thing per press, in order, then does nothing; in the registration view the selection isn't one of them", async () => {
        const { workspace, layers, viewer, el } = renderObjects(
            {},
            {},
            "fixed",
        );
        const line = new Line({ x: 300, y: 300 }, { x: 400, y: 300 }, 0);
        layers.distance.add(line);
        workspace.openRegistrationView(20, "img-colour", null);
        workspace.setViewTarget("fixed");
        workspace.arm("zoom");
        await tick();
        viewer.zoom(10, 10, 3);
        const view = viewer.transform;
        layers.selection.select({ kind: "line", line, lines: layers.distance });
        await fireEvent.keyDown(el, { key: "Enter" });
        await fireEvent.keyDown(el, SPACE);
        const tooltip = document.createElement("div");
        tooltip.dataset.slot = "tooltip-content";
        tooltip.dataset.state = "delayed-open";
        document.body.append(tooltip);

        const open = () =>
            [
                viewer.keyboardCursor.pressed && "press",
                viewer.keyboardCursor.on && "keyboard cursor",
                workspace.armedTool !== "cursor" && "tool",
                layers.selection.value && "selection",
                workspace.registrationView && "registration view",
            ].filter(Boolean);
        const all = [
            "press",
            "keyboard cursor",
            "tool",
            "selection",
            "registration view",
        ];
        expect(open()).toEqual(all);
        // The tooltip closes itself on this one.
        await esc(el);
        expect(open()).toEqual(all);
        tooltip.remove();
        for (const left of [
            ["keyboard cursor", "tool", "selection", "registration view"],
            ["tool", "selection", "registration view"],
            ["selection", "registration view"],
            ["selection"],
        ]) {
            await esc(el);
            expect(open()).toEqual(left);
        }
        await esc(el);
        expect(open()).toEqual(["selection"]);
        expect(viewer.transform).toEqual(view);
        expect(layers.distance.lines).toEqual([line]);
    });

    it("puts ETDRS grid down and keeps the grid selected; the next one deselects", async () => {
        addGrid(11, ME);
        const { workspace, layers, el } = renderObjects();
        layers.grids.setShown(11, true);
        layers.selection.select({ kind: "grid", id: 11 });
        workspace.arm("etdrs");
        await tick();
        await esc(el);
        expect(workspace.armedTool).toBe("cursor");
        expect(layers.selection.value).toEqual({ kind: "grid", id: 11 });
        await esc(el);
        expect(layers.selection.value).toBeNull();
    });

    it("G, a Radius fraction, Enter, Esc, Esc changes the fraction and keeps the grid selected", async () => {
        addGrid(11, ME);
        const { workspace, layers, el } = renderObjects();
        render(ToolOptionsBar, {
            context: new Map<string, unknown>([
                ["workspace", workspace],
                ["globalContext", { user: { id: ME }, canEdit: () => true }],
            ]),
        });
        layers.grids.setShown(11, true);
        layers.selection.select({ kind: "grid", id: 11 });
        el.focus();
        // Each key goes where the focus is, as in a browser.
        const key = (init: object) =>
            fireEvent.keyDown(document.activeElement!, init);
        await key({ key: "g", code: "KeyG" });
        const field = await screen.findByLabelText("Radius fraction");
        field.focus();
        await fireEvent.input(field, { target: { value: "0.7" } });
        await key({ key: "Enter" });
        await key({ key: "Escape" });
        expect(workspace.armedTool).toBe("etdrs");
        await key({ key: "Escape" });
        expect(workspace.armedTool).toBe("cursor");
        expect(workspace.etdrsFraction).toBe(0.7);
        expect(layers.selection.value).toEqual({ kind: "grid", id: 11 });
    });

    it("drops a line's first point, and the next line starts afresh", async () => {
        const { workspace, layers, el } = renderObjects();
        workspace.arm("distance");
        await tick();
        await click(el, 100, 100);
        await esc(el);
        expect(layers.distance.lines).toEqual([]);
        expect(workspace.armedTool).toBe("distance");
        await click(el, 300, 300);
        expect(layers.distance.lines).toHaveLength(1);
        expect(layers.distance.drawing).toBeDefined();
    });

    it("drops a first point from any viewport's keys before it puts the tool away", async () => {
        const { workspace, layers, el } = renderObjects();
        workspace.arm("distance");
        await tick();
        await click(el, 100, 100);
        const other = viewerOf("colour", { workspace, imageId: "other" });
        workspace.select(1);
        other.forwardEvent("keydown", {
            event: new KeyboardEvent("keydown", { key: "Escape" }),
            viewerContext: other,
            modifiers: {},
        } as never);
        expect(layers.distance.lines).toEqual([]);
        expect(workspace.armedTool).toBe("distance");
    });

    it.each(["cursor", "distance"] as const)(
        "puts a line's end back mid-drag with %s armed",
        async (tool) => {
            const { workspace, layers, el } = renderObjects();
            const line = new Line({ x: 100, y: 100 }, { x: 200, y: 100 }, 0);
            layers.distance.add(line);
            workspace.arm(tool);
            await tick();
            await pressAndMove(el, 200, 100);
            expect(line.end).toEqual({ x: 220, y: 120 });
            await esc(el);
            await moveOnAndRelease(el);
            expect(line.end).toEqual({ x: 200, y: 100 });
            expect(workspace.armedTool).toBe(tool);
            expect(layers.selection.line()).toBe(line);
        },
    );

    it("puts a grid back and saves nothing while the Cursor moves its fovea", async () => {
        addGrid(11, ME);
        const { workspace, layers, el } = renderObjects();
        layers.grids.setShown(11, true);
        layers.selection.select({ kind: "grid", id: 11 });
        const before = formData(11);
        await pressAndMove(el, 300, 300);
        expect(formData(11)).not.toEqual(before);
        await esc(el);
        await moveOnAndRelease(el);
        expect(formData(11)).toEqual(before);
        expect(putFormAnnotationValue).not.toHaveBeenCalled();
        expect(workspace.armedTool).toBe("cursor");
    });

    it("puts a registration back and saves nothing while R moves a point in the view", async () => {
        showRegistration();
        reg(21, ME, { "inst-1": [{ x: 100, y: 100 }] });
        const { workspace, el } = renderObjects({}, {}, "fixed");
        openView(workspace, 21);
        await tick();
        const before = formData(21);
        await pressAndMove(el, 100, 100);
        expect(formData(21)).not.toEqual(before);
        await esc(el);
        await moveOnAndRelease(el);
        expect(formData(21)).toEqual(before);
        expect(putFormAnnotationValue).not.toHaveBeenCalled();
    });

    it("takes back a form's point mid-drag; the next one stops placing", async () => {
        const { workspace, el } = renderObjects();
        openWithForm(workspace);
        let points: unknown = [{ x: 100, y: 100 }];
        const persist = vi.fn();
        pointArming.session = {
            key: "form:9101:lesions",
            formId: 9101,
            canEdit: true,
            analysis: { cardinality: "list", coordinateSpace: "image" },
            getPoints: () => points,
            setPoints: (_: string, next: unknown) => (points = next),
            persist,
            persistChanges: vi.fn(),
        } as never;
        await tick();
        await pressAndMove(el, 100, 100);
        expect(points).toEqual([{ x: 120, y: 120 }]);
        await esc(el);
        await moveOnAndRelease(el);
        expect(points).toEqual([{ x: 100, y: 100 }]);
        expect(persist).not.toHaveBeenCalled();
        await esc(el);
        expect(pointArming.session).toBeNull();
        expect(workspace.armedTool).toBe("cursor");
    });

    it("with the keyboard cursor, cancels a held Space: no click, and what it dragged goes back", async () => {
        const { layers, viewer, el } = renderObjects();
        // The cursor starts in the middle of a viewport of 100 × 100.
        const line = new Line({ x: 50, y: 20 }, { x: 50, y: 90 }, 0);
        layers.distance.add(line);
        await fireEvent.keyDown(el, { key: "Enter" });
        await fireEvent.keyDown(el, SPACE);
        await esc(el);
        await fireEvent.keyUp(el, SPACE);
        expect(layers.selection.value).toBeNull();
        expect(viewer.keyboardCursor.on).toBe(true);

        await fireEvent.keyDown(el, SPACE);
        await fireEvent.keyDown(el, { key: "ArrowRight" });
        expect(line.start.x).toBe(51);
        await esc(el);
        await fireEvent.keyDown(el, { key: "ArrowRight" });
        await fireEvent.keyUp(el, SPACE);
        expect(line.start.x).toBe(50);
        expect(viewer.keyboardCursor.on).toBe(true);
    });

    it("leaves undo working after it cancels a held Space", async () => {
        const { layers, el } = renderObjects();
        const line = new Line({ x: 50, y: 20 }, { x: 50, y: 90 }, 0);
        layers.distance.add(line);
        await fireEvent.keyDown(el, { key: "Enter" });
        await fireEvent.keyDown(el, SPACE);
        await fireEvent.keyDown(el, { key: "ArrowRight" });
        await fireEvent.keyUp(el, SPACE);
        expect(line.start.x).toBe(51);

        await fireEvent.keyDown(el, SPACE);
        await esc(el);
        await fireEvent.keyUp(el, SPACE);
        await fireEvent.keyDown(el, { key: "z", ctrlKey: true });
        expect(line.start.x).toBe(50);
    });

    it.each([
        ["a pan", "cursor", {}],
        ["a zoom", "zoom", {}],
        ["a Shift+drag", "distance", { shiftKey: true }],
    ] as const)(
        "puts the view back where %s started, not at fit",
        async (_, tool, keys) => {
            const { workspace, viewer, el } = renderObjects();
            workspace.arm(tool);
            await tick();
            viewer.zoom(10, 10, 3);
            const view = viewer.transform;
            const to = (x: number, y: number) => ({ ...at(x, y), ...keys });
            await fireEvent.pointerMove(el, to(300, 300));
            await fireEvent.pointerDown(el, to(300, 300));
            await fireEvent.pointerMove(el, to(320, 320));
            expect(viewer.transform).not.toEqual(view);
            await esc(el);
            await fireEvent.pointerMove(el, to(350, 350));
            await fireEvent.pointerUp(el, to(350, 350));
            expect(viewer.transform).toEqual(view);
            expect(workspace.armedTool).toBe(tool);
        },
    );

    it("ends a Cross-hair drag and puts the cross-hair back", async () => {
        const { workspace, viewer, el } = renderObjects();
        workspace.arm("crosshair");
        await tick();
        const { registration } = viewer;
        const before = { x: 5, y: 6, index: 0 };
        vi.mocked(registration.getPosition).mockReturnValue(before);
        await pressAndMove(el, 100, 100);
        await esc(el);
        await moveOnAndRelease(el);
        expect(registration.setPosition).toHaveBeenLastCalledWith(
            viewer.image.image_id,
            before,
        );
        expect(workspace.armedTool).toBe("crosshair");
    });
});

it("Reset view fits the viewport again and keeps its lines", async () => {
    const { workspace, layers, viewer } = renderObjects();
    layers.distance.add(new Line({ x: 1, y: 1 }, { x: 9, y: 9 }, 0));
    viewer.zoom(10, 10, 3);
    workspace.toggleTool("reset");
    expect(viewer.transform).toEqual(viewer.getInitTransform());
    expect(layers.distance.lines).toHaveLength(1);
});

describe("the B-scans marked as having segmentation", () => {
    afterEach(() => {
        cleanup();
        segmentations.clear();
        modelSegmentations.clear();
    });

    it("are the selected segmentation's, or those of every shown one while none is selected", async () => {
        const items = new SvelteMap<string, unknown>();
        const { segmentationContext, layers } = renderViewport({
            is3D: true,
            is2D: false,
            depth: 128,
            orientation: "axial",
            segmentationItems: items,
            // As the real image: an item is made once, and its B-scans grow when one is saved.
            getOrCreateSegmentationItem: (segmentation: {
                id: number;
                annotation_type: string;
            }) => {
                const key = `${segmentation.annotation_type}_${segmentation.id}`;
                if (!items.has(key))
                    items.set(key, {
                        segmentation,
                        savedScanIndices: [2, 30, 64],
                        isEmptyForSlice: () => true,
                        getMask: () => undefined,
                    });
                return items.get(key);
            },
        });
        const mine = graderSegmentation(1, ME, "Drusen", {
            scan_indices: [2, 64],
        });
        const ai = {
            ...modelSegmentation(2, "Fluid"),
            scan_indices: [64, 127],
        };
        const closed = graderSegmentation(3, 9, "Drusen", {
            scan_indices: [9],
        });
        segmentations.set(1, mine);
        modelSegmentations.set(2, ai);
        segmentations.set(3, closed);
        const marked = async () => {
            await tick();
            return [...document.querySelectorAll(".tick")].map((t) =>
                t.getAttribute("title"),
            );
        };
        expect(await marked()).toEqual([]);

        segmentationContext.toggleShowSegmentation(mine);
        segmentationContext.toggleShowSegmentation(ai);
        expect(await marked()).toEqual(["B-scan 3", "B-scan 65", "B-scan 128"]);

        segmentationContext.activateSegmentationItem(
            segmentationContext.getSegmentationItem(mine),
        );
        expect(await marked()).toEqual(["B-scan 3", "B-scan 31", "B-scan 65"]);

        // With a B-scan saved since the page loaded. The marks follow the selection, not what Segment paints into.
        layers.selection.select({ kind: "aiGrid" });
        expect(await marked()).toEqual([
            "B-scan 3",
            "B-scan 31",
            "B-scan 65",
            "B-scan 128",
        ]);
    });
});
