import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from "@testing-library/svelte";
import { flushSync, tick, type Snippet } from "svelte";
import { SvelteMap } from "svelte/reactivity";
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
import { formAnnotations } from "$lib/data";
import { createFormAnnotation } from "$lib/data/api";
import { getSegmentationData } from "$lib/data/helpers";
import {
    formSchemas,
    formSchemasByName,
    instances,
    segmentations,
} from "$lib/data/stores.svelte";
import { FormPointSession, pointArming } from "$lib/forms/pointArming.svelte";
import { formWindow } from "$lib/forms/formWindow.svelte";
import PointField from "$lib/forms/PointField.svelte";
import { imageAbout, storeForm } from "$lib/forms/testForms";
import { BlendStyles } from "$lib/layers/blendStyles";
import { Line } from "$lib/layers/distanceLines.svelte";
import { graderSegmentation, ME } from "$lib/layers/testContexts";
import { Matrix } from "$lib/matrix";
import { viewerOf, type ImageKind } from "$lib/viewer/testViewer";
import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
import { AbstractImage } from "$lib/webgl/abstractImage";
import { ProbabilityMask, type PaintSettings } from "$lib/webgl/mask.svelte";
import { SegmentationItem } from "$lib/webgl/segmentationItem.svelte";
import { constructors } from "$lib/webgl/segmentationState.svelte";
import { entry, NO_URL } from "$lib/workspace/testUtils";
import ThumbnailStrip from "$lib/workspace/ThumbnailStrip.svelte";
import ToolOptionsBar from "$lib/workspace/tools/ToolOptionsBar.svelte";
import ViewportGrid from "$lib/workspace/ViewportGrid.svelte";
import { Workspace } from "$lib/workspace/workspace.svelte";
import MainViewer from "./MainViewer.svelte";
import StripViewer from "./StripViewer.svelte";
import { instanceIdFromImageId } from "./viewerViewState";

vi.mock("$lib/webgl/imageRenderer", () => ({
    BaseImageRenderer: class {
        renderImage() {}
    },
    getBaseUniforms: () => ({}),
}));
const blendShader = vi.hoisted(() => ({ fails: false, tries: 0 }));
vi.mock("$lib/webgl/blendRenderer", () => ({
    BlendRenderer: class {
        setLayers() {
            blendShader.tries++;
            if (blendShader.fails) throw new Error("compile failed");
        }
        setComposite() {}
        renderImage() {}
        dispose() {}
    },
}));
/** Every image is registered to every other. */
const linked = vi.hoisted(() => ({ all: false }));
vi.mock("$lib/registration/glslPathBetween", () => ({
    glslPathBetween: () => (linked.all ? "map" : null),
}));
vi.mock("$lib/data/helpers", async (original) => ({
    ...(await original<typeof import("$lib/data/helpers")>()),
    getSegmentationData: vi.fn(async () => null),
    updateSegmentationData: vi.fn(async () => ({ json: async () => ({}) })),
}));
vi.mock("$lib/data/api", async (original) => ({
    ...(await original<typeof import("$lib/data/api")>()),
    createFormAnnotation: vi.fn(),
}));
vi.mock("$lib/webgl/imageEncoder", () => ({
    Base64Serializer: class {
        serialize() {
            return "";
        }
    },
}));
vi.mock("cornerstone-wado-image-loader", () => ({
    external: {},
    configure: vi.fn(),
}));
vi.mock("cornerstone-core", () => ({}));
vi.mock("dicom-parser", () => ({}));

const noTarget = (viewport: number) =>
    `Viewport ${viewport} has nothing to paint into. Choose one in the list, or press I over a mask`;
const IN_VIEW = "Not available in the registration view";

/** A 2D context whose every method does nothing. */
const fake2d = new Proxy(
    {},
    { get: () => () => ({ a: 1, width: 0 }), set: () => true },
);

/**
 * The options bar over a row of real viewers on synthetic images.
 * `images` gives each open image's kind; `shown` the image each viewport shows; `over` changes every image, `about` what one image is about.
 */
function stage(
    images: Record<string, ImageKind>,
    shown: string[],
    over: object = {},
    about: Record<string, object> = {},
) {
    const workspace = new Workspace();
    const loaded = new SvelteMap<string, AbstractImage>();
    /** Loads an image, as the viewer window does. */
    const loadImage = (id: string, kind: ImageKind) => {
        const { image } = viewerOf(kind, { workspace, imageId: id });
        Object.assign(image, {
            webgl: {
                shaders: {},
                gl: { getParameter: () => 16 },
                clear: () => {},
            },
            getRenderBounds: () => ({}),
            ...over,
        });
        // An OCT's projection shares its volume's instance.
        const instanceId = instanceIdFromImageId(id);
        Object.assign(
            image.instance,
            imageAbout(instanceId, about[instanceId]),
        );
        instances.set(instanceId, image.instance as never);
        loaded.set(id, image);
    };
    for (const [id, kind] of Object.entries(images)) loadImage(id, kind);
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(
        fake2d as never,
    );
    workspace.hydrate(
        Object.keys(images).map((id) => entry(id)),
        {
            ...NO_URL,
            layout: `1x${shown.length}`,
            v: shown.map((id) => ({ id })),
        },
    );
    const context = new Map<string, unknown>([
        [
            "viewerWindowContext",
            {
                viewState: workspace,
                topViewers: new Map(),
                images: loaded,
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
                },
                addViewer: () => () => {},
                blendStyles: new BlendStyles(),
            },
        ],
        ["workspace", workspace],
        ["globalContext", { user: { id: 5 }, canEdit: () => true }],
    ]);
    // A snippet is called with its anchor and its arguments as getters.
    const viewer = ((anchor: never, id: () => string) =>
        MainViewer(anchor, {
            image: loaded.get(id())!,
        })) as unknown as Snippet<[string]>;
    render(ToolOptionsBar, { context });
    render(ViewportGrid, {
        props: { viewer, titleFor: () => null, onchooseimage: () => {} },
        context,
    });
    return { workspace, context, loadImage };
}

const cell = (name: RegExp) => screen.getByRole("group", { name });
const viewport = (n: number) => cell(new RegExp(`^Viewport ${n}:`));
const imageIn = (frame: HTMLElement) =>
    frame.querySelector<HTMLElement>(".viewer")!;
/** The refusal's note in a viewport, or null. */
const noteIn = (frame: HTMLElement) =>
    frame.querySelector<HTMLElement>("[data-slot=refusal-note]");
/** A failed stroke's or a failed grid's note in a viewport, or null. */
const failureIn = (frame: HTMLElement) =>
    frame.querySelector<HTMLElement>("[data-slot=failure-note]");
/** Row 2's live region. */
const row2 = () =>
    document.querySelector<HTMLElement>(
        "[data-slot=tool-options] [role=status]",
    )!;
/** What row 2 shows, in its live region or after it. */
const shownInRow2 = () => row2().parentElement!.textContent;
/** Every text a live region gets from now on, row 2's by default. */
function announcements(region = row2()) {
    const texts: string[] = [];
    let last = "";
    const observer = new MutationObserver(() => {
        const text = region.textContent!.trim();
        if (text && text !== last) texts.push(text);
        last = text;
    });
    observer.observe(region, {
        childList: true,
        subtree: true,
        characterData: true,
    });
    return texts;
}

const viewerAt = (workspace: Workspace, position: number): ViewerContext =>
    workspace.handleAt(position)!.layers!.viewerContext;

/** The pointer's look in a viewport after a repaint. */
function pointer(workspace: Workspace, position: number) {
    flushSync();
    const viewer = viewerAt(workspace, position);
    // jsdom has no layout, so a measured viewer would skip the repaint.
    viewer.measure = null;
    viewer.repaint();
    return viewer.canvas2D.style.cursor;
}

/** Moves the pointer onto an image. */
async function hover(el: HTMLElement) {
    await fireEvent.pointerEnter(el, { pointerId: 1 });
    await fireEvent.pointerMove(el, { pointerId: 1, clientX: 20, clientY: 20 });
}
const leave = (el: HTMLElement) => fireEvent.pointerLeave(el, { pointerId: 1 });

/** A press at (20, 20), a 40 px drag to the right and the release. */
async function drag(el: HTMLElement, init: PointerEventInit = {}) {
    const at = (clientX: number) => ({
        pointerId: 1,
        button: 0,
        clientX,
        clientY: 20,
        ...init,
    });
    await fireEvent.pointerMove(el, at(20));
    await fireEvent.pointerDown(el, at(20));
    await fireEvent.pointerMove(el, at(60));
    await fireEvent.pointerUp(el, at(60));
}

/** The texts a viewport's next repaint draws on its image, and where: a list's points are numbered, a single one has its question's title. */
function labels(workspace: Workspace, position: number) {
    flushSync();
    const found: { text: string; x: number; y: number }[] = [];
    const viewer = viewerAt(workspace, position);
    viewer.context2D = new Proxy(
        {},
        {
            get: (_, name) =>
                name === "fillText"
                    ? (text: string, x: number, y: number) =>
                          found.push({ text, x, y })
                    : () => ({ a: 1, width: 0 }),
            set: () => true,
        },
    ) as never;
    viewer.measure = null;
    viewer.repaint();
    return found;
}
const drawn = (workspace: Workspace, position: number) =>
    labels(workspace, position).map(({ text }) => text);

/** Shows a question of form 9101, which is about image a, as the form window does; an answer comes back as its value. Returns a spy on its answers, and what takes it away. */
function question(
    context: Map<string, unknown>,
    {
        title = "Fovea",
        list = false,
        value = undefined as unknown,
        extras = {},
    } = {},
) {
    storeForm("ImageInstance", { image_id: "a" });
    const point = {
        type: "object",
        properties: {
            x: { type: "number" },
            y: { type: "number" },
            ...extras,
        },
        required: ["x", "y"],
    };
    const answered = vi.fn((value: unknown) => void rerender({ value }));
    const { rerender, unmount } = render(PointField, {
        props: {
            schema: {
                "x-eyened-widget": "keypoint",
                title,
                ...(list ? { type: "array", items: point } : point),
            } as never,
            fieldPath: title,
            value,
            onchange: answered,
        },
        context: new Map([...context, ["pointFormAnnotationId", 9101]]),
    });
    return Object.assign(answered, { unmount });
}

/** Selects an editable segmentation in a viewport and returns a spy on its strokes. */
function segmentationIn(
    workspace: Workspace,
    position: number,
    data_representation = "Binary",
) {
    const { segmentationContext } =
        workspace.handleAt(position)!.layers!.mainViewerContext;
    segmentations.set(7, { id: 7 } as never);
    segmentationContext.segmentationItem = {
        segmentation: {
            id: 7,
            annotation_type: "grader_segmentation",
            data_representation,
            feature: { id: 1, name: "Drusen", subfeatures: [] },
            image_projection_matrix: null,
        },
        savedScanIndices: [],
    } as never;
    vi.spyOn(segmentationContext, "getCtx").mockReturnValue(fake2d as never);
    return vi.spyOn(segmentationContext, "draw").mockResolvedValue();
}

/** Arms Segment and closes the list, which opens where there is no target. */
async function armSegment(workspace: Workspace) {
    workspace.arm("segment");
    workspace.paintInto = null;
    await tick();
}

/** Arms a form's point field that goes on this kind of image. */
function armFormPoints(coordinateSpace: "volume" | "enface2d") {
    storeForm();
    pointArming.session = {
        key: "form:9101:lesions",
        formId: 9101,
        canEdit: true,
        analysis: { cardinality: "list", coordinateSpace },
        getPoints: () => [],
        setPoints: vi.fn(),
        persist: vi.fn(),
    } as never;
}

beforeAll(() => {
    // jsdom has no pointer capture.
    Element.prototype.setPointerCapture ??= () => {};
    Element.prototype.releasePointerCapture ??= () => {};
});
beforeEach(() => {
    vi.stubGlobal(
        "Path2D",
        class {
            ellipse() {}
            moveTo() {}
            lineTo() {}
        },
    );
});
afterEach(() => {
    pointArming.session = null;
    formAnnotations.clear();
    formSchemas.clear();
    formSchemasByName.clear();
    instances.clear();
    segmentations.clear();
    Object.assign(blendShader, { fails: false, tries: 0 });
    linked.all = false;
    vi.unstubAllGlobals();
    vi.useRealTimers();
    localStorage.clear();
});

describe("a refused click or stroke", () => {
    it("selects its viewport and says why in a note there for about 4 s, and on row 2 after that", async () => {
        const { workspace } = stage({ a: "colour", b: "colour" }, ["a", "b"]);
        await armSegment(workspace);
        vi.useFakeTimers();
        await drag(imageIn(viewport(2)));
        expect(noteIn(viewport(2))).toHaveTextContent(noTarget(2));
        expect(noteIn(viewport(1))).toBeNull();
        expect(workspace.selected).toBe(1);
        // A second refusal starts the 4 s again.
        await vi.advanceTimersByTimeAsync(3000);
        await drag(imageIn(viewport(2)));
        await vi.advanceTimersByTimeAsync(3000);
        expect(noteIn(viewport(2))).toHaveTextContent(noTarget(2));
        await vi.advanceTimersByTimeAsync(1500);
        expect(noteIn(viewport(2))).toBeNull();
        expect(row2()).toHaveTextContent(noTarget(2));
    });

    it("is announced by row 2 only, once", async () => {
        const { workspace } = stage({ a: "colour" }, ["a"]);
        const announced: string[] = [];
        const observer = new MutationObserver((records) => {
            for (const r of records)
                for (const node of r.addedNodes)
                    if (node.textContent?.trim())
                        announced.push(node.textContent.trim());
        });
        observer.observe(row2(), { childList: true, subtree: true });
        await armSegment(workspace);
        const el = imageIn(viewport(1));
        await drag(el);
        await hover(el);
        await tick();
        const note = noteIn(viewport(1))!;
        expect(note).toHaveAttribute("aria-hidden", "true");
        expect(note.closest("[role=status], [aria-live]")).toBeNull();
        expect(note.querySelector("button")).toBeNull();
        expect(announced).toEqual([noTarget(1)]);
        observer.disconnect();
    });

    it("names Enhance where a press lands on a target it can't work on, and leaves the method", async () => {
        const { workspace } = stage({ a: "colour", b: "colour" }, ["a", "b"]);
        segmentationIn(workspace, 0, "Probability");
        const draw = segmentationIn(workspace, 1);
        await fireEvent.keyDown(imageIn(viewport(1)), { key: "e" });
        await drag(imageIn(viewport(2)));
        expect(workspace.method).toBe("enhance");
        const text = "Enhance works on probability segmentations only";
        expect(noteIn(viewport(2))).toHaveTextContent(text);
        expect(row2()).toHaveTextContent(text);
        expect(draw).not.toHaveBeenCalled();
    });

    it("says so where a press lands with no label ticked, and paints nothing until one is", async () => {
        const { workspace } = stage({ a: "colour" }, ["a"]);
        const draw = segmentationIn(workspace, 0, "MultiLabel");
        workspace.arm("segment");
        await drag(imageIn(viewport(1)));
        const text = "No class is chosen. Choose one in Class to paint";
        expect(noteIn(viewport(1))).toHaveTextContent(text);
        expect(row2()).toHaveTextContent(text);
        expect(pointer(workspace, 0)).toBe("not-allowed");
        expect(draw).not.toHaveBeenCalled();
        workspace.handleAt(
            0,
        )!.layers!.mainViewerContext.segmentationContext.activeIndices = [2];
        await tick();
        await drag(imageIn(viewport(1)));
        expect(draw).toHaveBeenCalled();
    });

    it("says a segmentation is still being created where a press lands meanwhile, and paints nothing; another viewport paints", async () => {
        const { workspace } = stage({ a: "colour", b: "colour" }, ["a", "b"]);
        const draw = segmentationIn(workspace, 0);
        const elsewhere = segmentationIn(workspace, 1);
        const { segmentationContext } =
            workspace.handleAt(0)!.layers!.mainViewerContext;
        workspace.arm("segment");
        segmentationContext.creating = "Geographic atrophy";
        await tick();
        await drag(imageIn(viewport(1)));
        const text =
            "Geographic atrophy is still being created. Try again in a moment";
        expect(noteIn(viewport(1))).toHaveTextContent(text);
        expect(row2()).toHaveTextContent(text);
        expect(pointer(workspace, 0)).toBe("not-allowed");
        expect(draw).not.toHaveBeenCalled();

        await drag(imageIn(viewport(2)));
        expect(noteIn(viewport(2))).toBeNull();
        expect(elsewhere).toHaveBeenCalled();

        segmentationContext.creating = null;
        await tick();
        await drag(imageIn(viewport(1)));
        expect(draw).toHaveBeenCalled();
    });

    it("is G's on a B-scan, with the same reason in the note and on row 2; a fundus beside it takes the fovea", async () => {
        const { workspace } = stage({ a: "bscan", b: "colour" }, ["a", "b"]);
        workspace.arm("etdrs");
        await tick();
        await drag(imageIn(viewport(1)));
        const text =
            "An ETDRS grid goes on a fundus or en-face image, not a B-scan.";
        expect(noteIn(viewport(1))).toHaveTextContent(text);
        expect(row2()).toHaveTextContent(text);
        expect(pointer(workspace, 0)).toBe("not-allowed");
        await drag(imageIn(viewport(2)));
        expect(noteIn(viewport(2))).toBeNull();
        expect(row2()).toHaveTextContent(
            "2 of 2 · Click the disc edge · Esc cancels the grid",
        );
    });

    it("is G's while the grid it placed there is being saved: a double click makes one request, and row 2 says it saves until a press is refused", async () => {
        const { workspace } = stage({ a: "colour", b: "bscan" }, ["a", "b"]);
        formSchemasByName.set(BUILTIN_VIEWER_FORM_SCHEMA_NAMES.ETDRS_GRID, {
            id: 3,
        } as never);
        const { promise, resolve } = Promise.withResolvers<{ id: number }>();
        vi.mocked(createFormAnnotation).mockReturnValue(promise);
        workspace.arm("etdrs");
        await tick();
        const el = imageIn(viewport(1));
        // The fovea lands at (60, 20), so the disc edge goes elsewhere.
        await drag(el);
        const press = async () => {
            const at = { pointerId: 1, button: 0, clientX: 20, clientY: 90 };
            await fireEvent.pointerMove(el, at);
            await fireEvent.pointerDown(el, at);
            await fireEvent.pointerUp(el, at);
        };
        await press();
        expect(row2()).toHaveTextContent("Saving the grid…");
        expect(workspace.warning).toBeNull();
        expect(noteIn(viewport(1))).toBeNull();
        // Over a B-scan it still says so.
        await hover(imageIn(viewport(2)));
        expect(row2()).toHaveTextContent("Saving the grid…");
        await leave(imageIn(viewport(2)));

        await press();
        const text = "The grid is still being saved. Try again in a moment";
        expect(noteIn(viewport(1))).toHaveTextContent(text);
        expect(row2()).toHaveTextContent(text);
        expect(pointer(workspace, 0)).toBe("not-allowed");
        expect(createFormAnnotation).toHaveBeenCalledOnce();

        resolve({ id: 99 });
        await waitFor(() => expect(workspace.armedTool).toBe("cursor"));
        await tick();
        expect(noteIn(viewport(1))).toBeNull();
        expect(row2()).not.toHaveTextContent("grid");
    });

    it("isn't given while a duplicate runs: the stroke paints", async () => {
        const { workspace } = stage({ a: "colour" }, ["a"]);
        const draw = segmentationIn(workspace, 0);
        workspace.handleAt(
            0,
        )!.layers!.mainViewerContext.segmentationContext.duplicating = true;
        workspace.arm("segment");
        await drag(imageIn(viewport(1)));
        expect(noteIn(viewport(1))).toBeNull();
        expect(draw).toHaveBeenCalled();
    });

    it("loses its note at once when a target is picked or another tool is armed, and it doesn't come back", async () => {
        const { workspace } = stage({ a: "colour" }, ["a"]);
        await armSegment(workspace);
        await drag(imageIn(viewport(1)));
        expect(noteIn(viewport(1))).not.toBeNull();
        segmentationIn(workspace, 0);
        await tick();
        expect(noteIn(viewport(1))).toBeNull();
        workspace.handleAt(0)!.layers!.selection.select(null);
        await tick();
        expect(noteIn(viewport(1))).toBeNull();

        await drag(imageIn(viewport(1)));
        expect(noteIn(viewport(1))).not.toBeNull();
        // Polygon's reason reads the same; the note was Brush's.
        workspace.arm("segment", "polygon");
        await tick();
        expect(noteIn(viewport(1))).toBeNull();
    });

    it("is also the keyboard cursor's Space, and a held Space with the pointer over the image", async () => {
        const { workspace } = stage({ a: "colour", b: "colour" }, ["a", "b"]);
        await armSegment(workspace);
        const space = { key: " ", code: "Space" };
        const first = imageIn(viewport(1));
        // Without the pointer over it, Space does nothing here.
        await fireEvent.keyDown(first, space);
        expect(noteIn(viewport(1))).toBeNull();
        await hover(first);
        await fireEvent.keyDown(first, space);
        expect(noteIn(viewport(1))).toHaveTextContent(noTarget(1));

        const second = imageIn(viewport(2));
        await fireEvent.keyDown(second, { key: "Enter", code: "Enter" });
        expect(noteIn(viewport(2))).toBeNull();
        await fireEvent.keyDown(second, space);
        expect(noteIn(viewport(2))).toHaveTextContent(noTarget(2));
    });

    it("leaves Shift+drag, the right button and a held Space of a tool that has no use for it alone", async () => {
        const { workspace } = stage({ a: "bscan" }, ["a"]);
        workspace.arm("registration");
        await tick();
        const viewer = viewerAt(workspace, 0);
        const left = () => viewer.imageToViewerCoordinates({ x: 0, y: 0 }).x;
        const el = imageIn(viewport(1));
        const before = left();
        await drag(el, { shiftKey: true });
        expect(left() - before).toBeCloseTo(40);
        await drag(el, { button: 2 });
        await hover(el);
        await fireEvent.keyDown(el, { key: " ", code: "Space" });
        expect(noteIn(viewport(1))).toBeNull();
        await drag(el);
        expect(noteIn(viewport(1))).toHaveTextContent(
            "Registration works on a fundus or en-face image. Select one.",
        );
    });

    it("still pans when Shift goes down during the drag", async () => {
        const { workspace } = stage({ a: "colour" }, ["a"]);
        await armSegment(workspace);
        const viewer = viewerAt(workspace, 0);
        const left = () => viewer.imageToViewerCoordinates({ x: 0, y: 0 }).x;
        const el = imageIn(viewport(1));
        const before = left();
        const at = (clientX: number, shiftKey = false) => ({
            pointerId: 1,
            clientX,
            clientY: 20,
            shiftKey,
        });
        await fireEvent.pointerMove(el, at(20));
        await fireEvent.pointerDown(el, at(20));
        await fireEvent.pointerMove(el, at(50, true));
        expect(left() - before).toBeCloseTo(30);
    });

    it("places and paints nothing with the tool armed under a form's points", async () => {
        const { workspace } = stage({ a: "colour" }, ["a"]);
        const el = imageIn(viewport(1));
        const draw = segmentationIn(workspace, 0);
        workspace.arm("distance");
        armFormPoints("volume");
        await tick();
        await drag(el);
        expect(workspace.distanceLinesFor("a").lines).toHaveLength(0);
        expect(noteIn(viewport(1))).toHaveTextContent(
            "These points go on an OCT volume. Select one.",
        );

        workspace.arm("segment");
        armFormPoints("volume");
        await tick();
        await drag(el);
        await hover(el);
        await fireEvent.keyDown(el, { key: " ", code: "Space" });
        await fireEvent.keyUp(el, { key: " ", code: "Space" });
        expect(draw).not.toHaveBeenCalled();
        // The same stroke paints once the form lets go of the clicks.
        pointArming.session = null;
        await tick();
        await drag(el);
        expect(draw).toHaveBeenCalledOnce();
    });
});

describe("R in the registration view's Blend", () => {
    const BLEND =
        "Registration places points in Fixed and Moving, not in Blend";

    it("pans on a drag, as the Cursor; a click is refused in the three places", async () => {
        const { workspace } = stage({ a: "colour", b: "colour" }, ["a"]);
        workspace.openRegistrationView(20, "a", "b");
        workspace.arm("registration");
        await tick();
        const blend = () => cell(/^Blend · /);
        const before = viewerAt(workspace, -3).transform;
        await drag(imageIn(blend()));
        expect(viewerAt(workspace, -3).transform).not.toEqual(before);
        expect(noteIn(blend())).toBeNull();

        const at = { pointerId: 1, button: 0, clientX: 20, clientY: 20 };
        await fireEvent.pointerDown(imageIn(blend()), at);
        await fireEvent.pointerUp(imageIn(blend()), at);
        expect(noteIn(blend())).toHaveTextContent(BLEND);
        expect(row2()).toHaveTextContent(BLEND);
        expect(pointer(workspace, -3)).toBe("not-allowed");
    });
});

describe("a stroke that fails", () => {
    const FAILED = "Couldn't draw on Drusen. Try the stroke again";
    const contextAt = (workspace: Workspace, position: number) =>
        workspace.handleAt(position)!.layers!.mainViewerContext
            .segmentationContext;

    /** Two viewports with a target each, after a stroke in the first has failed. */
    async function failed() {
        vi.spyOn(console, "error").mockImplementation(() => {});
        const { workspace } = stage({ a: "colour", b: "colour" }, ["a", "b"]);
        const draw = segmentationIn(workspace, 0);
        segmentationIn(workspace, 1);
        workspace.arm("segment");
        await tick();
        const announced = announcements();
        draw.mockRejectedValueOnce(new Error("500"));
        await drag(imageIn(viewport(1)));
        await waitFor(() => expect(draw).toHaveBeenCalled());
        await tick();
        return { workspace, draw, announced };
    }

    it("warns in row 2 and in a note in its viewport, which stays until a stroke there works", async () => {
        const { workspace } = await failed();
        expect(failureIn(viewport(1))).toHaveTextContent(FAILED);
        expect(failureIn(viewport(2))).toBeNull();
        expect(row2()).toHaveTextContent(FAILED);
        expect(screen.queryByRole("alert")).toBeNull();

        vi.useFakeTimers();
        await vi.advanceTimersByTimeAsync(10_000);
        expect(failureIn(viewport(1))).toHaveTextContent(FAILED);
        vi.useRealTimers();

        // Another viewport's stroke, or another tool, ends nothing.
        await drag(imageIn(viewport(2)));
        expect(row2()).toBeEmptyDOMElement();
        expect(failureIn(viewport(1))).toHaveTextContent(FAILED);
        workspace.select(0);
        workspace.arm("cursor");
        await tick();
        expect(row2()).toHaveTextContent(FAILED);

        workspace.arm("segment");
        await tick();
        await drag(imageIn(viewport(1)));
        await waitFor(() => expect(failureIn(viewport(1))).toBeNull());
        expect(row2()).toBeEmptyDOMElement();
    });

    it("has a Close button in its note, which clears row 2 too and gives the image the focus", async () => {
        await failed();
        const note = within(failureIn(viewport(1))!);
        await fireEvent.click(note.getByRole("button", { name: "Close" }));
        expect(failureIn(viewport(1))).toBeNull();
        expect(row2()).toBeEmptyDOMElement();
        expect(imageIn(viewport(1))).toHaveFocus();
    });

    it("is announced once, by row 2: the note can be read but has no live role, and row 2 doesn't read it again after a refusal", async () => {
        const { announced, draw } = await failed();
        const note = failureIn(viewport(1))!;
        expect(note.closest("[aria-hidden=true]")).toBeNull();
        for (const at of [note, ...note.querySelectorAll("*")])
            expect(at).not.toHaveAttribute("role", /status|alert|log/);
        expect(note.closest("[role=status], [role=alert], [aria-live]")).toBe(
            null,
        );
        await waitFor(() => expect(announced).toEqual([FAILED]));

        const enhance = "Enhance works on probability segmentations only";
        const image = imageIn(viewport(1));
        await fireEvent.keyDown(image, { key: "e" });
        expect(row2()).toHaveTextContent(enhance);
        await fireEvent.keyDown(image, { key: "x" });
        expect(shownInRow2()).toContain(FAILED);
        await tick();
        expect(announced).toEqual([FAILED, enhance]);

        // A later failure is news again.
        await drag(image);
        await waitFor(() => expect(failureIn(viewport(1))).toBeNull());
        draw.mockRejectedValueOnce(new Error("500"));
        await drag(image);
        await waitFor(() =>
            expect(announced).toEqual([FAILED, enhance, FAILED]),
        );
    });

    it("comes in row 2 after a refused press and a failed create, and before what the flow waits for and the tool's own reason", async () => {
        const { workspace } = await failed();
        const context = contextAt(workspace, 0);
        context.createFailed = "Geographic atrophy";
        await tick();
        expect(row2()).toHaveTextContent(
            "Couldn't create Geographic atrophy. Pick it again to retry",
        );
        expect(failureIn(viewport(1))).toHaveTextContent(FAILED);
        context.createFailed = null;

        // What the flow waits for: the create, the open list, the region box.
        context.creating = "Geographic atrophy";
        await tick();
        expect(shownInRow2()).toContain(FAILED);
        await drag(imageIn(viewport(1)));
        expect(row2()).toHaveTextContent(
            "Geographic atrophy is still being created. Try again in a moment",
        );
        context.creating = null;
        workspace.endRefusal();
        workspace.paintInto = { typed: "", choosing: false };
        await tick();
        expect(shownInRow2()).toContain(FAILED);
        workspace.paintInto = null;
        context.regionToolActive = true;
        await tick();
        expect(shownInRow2()).toContain(FAILED);
        context.regionToolActive = false;

        // A standing reason.
        workspace.handleAt(0)!.layers!.selection.select(null);
        await tick();
        expect(shownInRow2()).toContain(FAILED);
        context.drawFailed = null;
        await tick();
        expect(row2()).toHaveTextContent(noTarget(1));
    });
});

describe("a grid that doesn't save", () => {
    const RETRY =
        "Couldn't save the grid. Click the disc edge again to retry · Esc cancels";
    const PLACE_AGAIN = "Couldn't save the grid. Place it again with G";
    const SAVING = "Saving the grid…";
    const STEP_2 = "2 of 2 · Click the disc edge · Esc cancels the grid";
    const settled = () => new Promise((done) => setTimeout(done));

    /** A colour image in viewport 1 and a B-scan in viewport 2, G armed and the fovea placed at (60, 20). Each create waits until the test ends it. */
    async function placing() {
        const { workspace } = stage({ a: "colour", b: "bscan" }, ["a", "b"]);
        formSchemasByName.set(BUILTIN_VIEWER_FORM_SCHEMA_NAMES.ETDRS_GRID, {
            id: 3,
        } as never);
        let end!: PromiseWithResolvers<{ id: number }>;
        const create = vi
            .mocked(createFormAnnotation)
            .mockReset()
            .mockImplementation(
                () => (end = Promise.withResolvers<{ id: number }>()).promise,
            );
        workspace.arm("etdrs");
        await tick();
        const image = imageIn(viewport(1));
        await drag(image);
        const announced = announcements();
        return {
            workspace,
            create,
            image,
            announced,
            async disc() {
                const at = {
                    pointerId: 1,
                    button: 0,
                    clientX: 20,
                    clientY: 90,
                };
                await fireEvent.pointerMove(image, at);
                await fireEvent.pointerDown(image, at);
                await fireEvent.pointerUp(image, at);
            },
            async fail() {
                end.reject(new Error("500"));
                await settled();
            },
            async answer() {
                end.resolve({ id: 99 });
                await settled();
            },
        };
    }
    const draftIn = (workspace: Workspace) =>
        workspace.handleAt(0)!.layers!.gridDraft;

    it("warns in row 2 and in its viewport's note until a retry, which says it saves and makes one grid", async () => {
        const { workspace, create, disc, fail, answer } = await placing();
        await disc();
        await fail();
        expect(row2()).toHaveTextContent(RETRY);
        expect(failureIn(viewport(1))).toHaveTextContent(RETRY);
        expect(failureIn(viewport(2))).toBeNull();

        await disc();
        expect(row2()).toHaveTextContent(SAVING);
        expect(failureIn(viewport(1))).toBeNull();
        await answer();
        expect(create).toHaveBeenCalledTimes(2);
        expect(workspace.armedTool).toBe("cursor");
        expect(failureIn(viewport(1))).toBeNull();
    });

    it("has a Close button in its note, which brings step 2 back, gives the image the focus and leaves the grid for a retry", async () => {
        const { workspace, create, disc, fail } = await placing();
        await disc();
        await fail();
        const note = within(failureIn(viewport(1))!);
        await fireEvent.click(note.getByRole("button", { name: "Close" }));
        expect(failureIn(viewport(1))).toBeNull();
        expect(row2()).toHaveTextContent(STEP_2);
        expect(imageIn(viewport(1))).toHaveFocus();
        expect(Object.keys(draftIn(workspace).points)).toEqual([
            "fovea",
            "disc_edge",
        ]);
        await disc();
        expect(create).toHaveBeenCalledTimes(2);
    });

    it.each([
        [
            "Esc",
            (_: Workspace, image: HTMLElement) =>
                fireEvent.keyDown(image, { key: "Escape" }),
        ],
        ["another tool", (workspace: Workspace) => workspace.arm("cursor")],
    ])("loses its note when %s cancels it", async (_, cancel) => {
        const { workspace, image, disc, fail } = await placing();
        await disc();
        await fail();
        expect(failureIn(viewport(1))).toHaveTextContent(RETRY);
        await cancel(workspace, image);
        await tick();
        expect(draftIn(workspace).points).toEqual({});
        expect(failureIn(viewport(1))).toBeNull();
        expect(shownInRow2()).not.toContain("Couldn't save");
    });

    it("says to place it again only in its note when the grader had left G, until a new grid is started there", async () => {
        const { workspace, image, disc, fail } = await placing();
        await disc();
        workspace.arm("distance");
        await tick();
        await fail();
        expect(draftIn(workspace).points).toEqual({});
        expect(failureIn(viewport(1))).toHaveTextContent(PLACE_AGAIN);
        expect(shownInRow2()).toContain("Click the start of a line");

        // Looking at G and leaving it again starts nothing.
        workspace.arm("etdrs");
        await tick();
        expect(row2()).toHaveTextContent("1 of 2 · Click the fovea");
        workspace.arm("cursor");
        await tick();
        expect(failureIn(viewport(1))).toHaveTextContent(PLACE_AGAIN);

        workspace.arm("etdrs");
        await tick();
        await drag(image);
        expect(failureIn(viewport(1))).toBeNull();
        expect(row2()).toHaveTextContent(STEP_2);
    });

    it("is heard once each time it fails; the note has no live role", async () => {
        const { announced, disc, fail } = await placing();
        await disc();
        await fail();
        const note = failureIn(viewport(1))!;
        expect(note.closest("[aria-hidden=true]")).toBeNull();
        expect(note.closest("[role=status], [role=alert], [aria-live]")).toBe(
            null,
        );
        await disc();
        await fail();
        expect(announced).toEqual([SAVING, RETRY, SAVING, RETRY]);
    });

    it.each([
        [
            "another viewport is selected",
            (workspace: Workspace) => workspace.select(1),
        ],
        [
            "another tool is armed",
            (workspace: Workspace) => workspace.arm("cursor"),
        ],
    ])(
        "is heard once when it fails after %s, also when its viewport is selected again",
        async (_, leave) => {
            const { workspace, announced, disc, fail } = await placing();
            const inGrid = announcements(
                document.querySelector<HTMLElement>("[aria-live=polite]")!,
            );
            await disc();
            leave(workspace);
            await tick();
            await fail();
            for (const position of [0, 1, 0]) {
                workspace.select(position);
                await tick();
            }
            expect(failureIn(viewport(1))).toHaveTextContent(PLACE_AGAIN);
            await settled();
            expect(
                [...announced, ...inGrid].filter((text) =>
                    text.includes("Couldn't save"),
                ),
            ).toEqual([PLACE_AGAIN]);
        },
    );

    it("comes in row 2 after a refused press and before step 2, the B-scan's reason under the pointer and step 1", async () => {
        const { image, disc, fail } = await placing();
        await disc();
        await fail();
        await hover(imageIn(viewport(2)));
        // The same pointer stays over the B-scan to the end.
        await fireEvent.keyDown(image, { key: "e" });
        expect(row2()).toHaveTextContent(
            "Enhance works on probability segmentations only",
        );
        await fireEvent.keyDown(image, { key: "x" });
        expect(shownInRow2()).toContain(RETRY);
        const note = within(failureIn(viewport(1))!);
        await fireEvent.click(note.getByRole("button", { name: "Close" }));
        expect(row2()).toHaveTextContent(STEP_2);
        await disc();
        expect(row2()).toHaveTextContent(SAVING);
        await fail();
        expect(row2()).toHaveTextContent(RETRY);
        await fireEvent.keyDown(image, { key: "Escape" });
        expect(row2()).toHaveTextContent(
            "An ETDRS grid goes on a fundus or en-face image, not a B-scan.",
        );
        await leave(imageIn(viewport(2)));
        expect(row2()).toHaveTextContent("1 of 2 · Click the fovea");
    });

    it("comes in row 2 before a failed stroke there, and each keeps its own note", async () => {
        const { workspace, disc, fail } = await placing();
        const { segmentationContext } =
            workspace.handleAt(0)!.layers!.mainViewerContext;
        const STROKE = "Couldn't draw on Drusen. Try the stroke again";
        segmentationContext.drawFailed = STROKE;
        await disc();
        await fail();
        expect(row2()).toHaveTextContent(RETRY);
        const [stroke, grid] = viewport(1).querySelectorAll<HTMLElement>(
            "[data-slot=failure-note]",
        );
        expect(stroke).toHaveTextContent(STROKE);
        await fireEvent.click(
            within(grid).getByRole("button", { name: "Close" }),
        );
        expect(failureIn(viewport(1))).toHaveTextContent(STROKE);
        expect(row2()).toHaveTextContent(STROKE);
    });
});

describe("a stroke and the segmentation it goes into", () => {
    const real = { ...constructors };
    /** The heights at which each canvas was painted since it was last cleared. */
    let ink: WeakMap<object, Set<number>>;
    beforeEach(() => {
        ink = new WeakMap();
        vi.stubGlobal(
            "Path2D",
            class {
                y = 0;
                ellipse(_x: number, y: number) {
                    this.y = y;
                }
            },
        );
    });
    afterEach(() => void Object.assign(constructors, real));

    /** Gives every canvas its own pixels, as far as the tests look at them: the heights painted. */
    function realCanvases() {
        vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation(
            function (this: HTMLCanvasElement) {
                ink.set(this, new Set());
                return new Proxy(
                    {
                        canvas: this,
                        clearRect: () => void ink.set(this, new Set()),
                        fill: (path: { y: number }) =>
                            void ink.get(this)!.add(path.y),
                    },
                    {
                        get: (target, prop) =>
                            prop in target
                                ? target[prop as "canvas"]
                                : () => {},
                        set: () => true,
                    },
                ) as never;
            },
        );
    }

    /** Picks a real segmentation in a viewport and returns the strokes written into its mask. */
    function pickIn(
        workspace: Workspace,
        position: number,
        id: number,
        data_representation: "Binary" | "Probability" = "Binary",
    ) {
        const { viewerContext, mainViewerContext } =
            workspace.handleAt(position)!.layers!;
        const { image } = viewerContext;
        // The synthetic image has no methods of its own.
        Object.setPrototypeOf(image, AbstractImage.prototype);
        viewerContext.transform = Matrix.identity;
        const written: { at: number[]; settings: PaintSettings }[] = [];
        const { Binary } = constructors;
        constructors.Binary = function (of: never, its: { id: number }) {
            if (its.id !== id) return new Binary(of, its as never);
            return {
                planeWidth: 2,
                planeHeight: 2,
                exportData: () => new Uint8Array(4),
                importData: () => {},
                draw: (drawing: object, settings: PaintSettings) =>
                    void written.push({ at: [...ink.get(drawing)!], settings }),
            };
        } as never;
        const segmentation = graderSegmentation(id, ME, `Mask ${id}`, {
            data_representation,
            scan_indices: [],
        });
        segmentations.set(id, segmentation);
        mainViewerContext.segmentationContext.segmentationItem =
            new SegmentationItem(image, segmentation);
        return written;
    }

    it("keeps the Questionable and Dilate / Erode it started with when a press in another viewport ends it", async () => {
        const { workspace } = stage({ a: "colour", b: "colour" }, ["a", "b"]);
        const written = pickIn(workspace, 0, 31);
        segmentationIn(workspace, 1);
        realCanvases();
        workspace.arm("segment");
        workspace.questionable = true;
        workspace.dilateErode = true;
        await tick();
        const first = imageIn(viewport(1));
        const second = imageIn(viewport(2));
        first.focus();
        await hover(first);
        await fireEvent.keyDown(first, { key: " ", code: "Space" });
        await fireEvent.pointerDown(second, { pointerId: 1, button: 0 });
        second.focus();
        await fireEvent.pointerUp(second, { pointerId: 1, button: 0 });
        await waitFor(() => expect(written).toHaveLength(1));
        expect(written[0].settings).toMatchObject({
            questionable: true,
            dilateErode: true,
        });
        expect(workspace.questionable).toBe(false);
        expect(workspace.dilateErode).toBe(false);
    });

    it("goes into the same segmentation, class and settings after something else is selected", async () => {
        const { workspace } = stage({ a: "colour" }, ["a"]);
        const written = pickIn(workspace, 0, 31);
        realCanvases();
        const layers = workspace.handleAt(0)!.layers!;
        layers.mainViewerContext.segmentationContext.activeIndices = 3;
        workspace.arm("segment");
        workspace.questionable = true;
        const line = new Line({ x: 10, y: 10 }, { x: 60, y: 10 }, 0);
        layers.distance.add(line);
        layers.selection.select({ kind: "line", line, lines: layers.distance });
        await tick();
        expect(layers.drawTarget.name).toBe("Mask 31");
        await drag(imageIn(viewport(1)));
        await waitFor(() => expect(written).toHaveLength(1));
        expect(written[0].settings).toMatchObject({
            activeIndices: 3,
            questionable: true,
        });
        expect(layers.selection.line()).toBe(line);
    });

    it("loads the B-scan's masks again for the stroke after one that failed on them, and the failed one writes nothing", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        const { workspace } = stage({ a: "bscan" }, ["a"]);
        const written = pickIn(workspace, 0, 31);
        realCanvases();
        workspace.arm("segment");
        await tick();
        const image = imageIn(viewport(1));
        const note = () =>
            viewport(1).querySelector("[data-slot=failure-note]");
        vi.mocked(getSegmentationData).mockRejectedValueOnce(new Error("500"));
        await drag(image);
        await waitFor(() =>
            expect(note()).toHaveTextContent(
                "Couldn't draw on Mask 31. Try the stroke again",
            ),
        );
        expect(written).toHaveLength(0);

        await drag(image);
        await waitFor(() => expect(note()).toBeNull());
        expect(written).toHaveLength(1);
    });

    it("does the same for an Enhance stroke, which writes while it is held", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        const { workspace } = stage({ a: "bscan" }, ["a"]);
        pickIn(workspace, 0, 31, "Probability");
        const drawEnhance = vi.fn();
        constructors.Probability = function () {
            return Object.assign(Object.create(ProbabilityMask.prototype), {
                exportData: () => new Uint8Array(4),
                importData: () => {},
                drawEnhance,
            });
        } as never;
        workspace.arm("segment", "enhance");
        await tick();
        const image = imageIn(viewport(1));
        const note = () =>
            viewport(1).querySelector("[data-slot=failure-note]");
        const at = { pointerId: 1, button: 0, clientX: 20, clientY: 20 };
        vi.mocked(getSegmentationData).mockRejectedValueOnce(new Error("500"));
        await fireEvent.pointerDown(image, at);
        await new Promise((done) => setTimeout(done, 100));
        await fireEvent.pointerUp(image, at);
        await waitFor(() =>
            expect(note()).toHaveTextContent(
                "Couldn't draw on Mask 31. Try the stroke again",
            ),
        );
        expect(drawEnhance).not.toHaveBeenCalled();

        await fireEvent.pointerDown(image, at);
        await waitFor(() => expect(drawEnhance).toHaveBeenCalled());
        await fireEvent.pointerUp(image, at);
        await waitFor(() => expect(note()).toBeNull());
    });

    it("writes strokes that waited for their slice each with its own shape into its own segmentation", async () => {
        const { workspace } = stage({ a: "bscan" }, ["a", "a"]);
        const first = pickIn(workspace, 0, 31);
        const second = pickIn(workspace, 1, 32);
        realCanvases();
        workspace.arm("segment");
        await tick();
        let load!: (value: null) => void;
        vi.mocked(getSegmentationData).mockReturnValueOnce(
            new Promise((resolve) => (load = resolve)) as never,
        );
        await drag(imageIn(viewport(1)), { clientY: 20 });
        await drag(imageIn(viewport(1)), { clientY: 60 });
        await drag(imageIn(viewport(2)), { clientY: 100 });
        await waitFor(() => expect(second).toHaveLength(1));
        expect(first).toHaveLength(0);
        load(null);
        await waitFor(() => expect(first).toHaveLength(2));
        const y = (clientY: number) =>
            viewerAt(workspace, 0).viewerToImageCoordinates({
                x: 20,
                y: clientY,
            }).y;
        expect(first.map(({ at }) => at)).toEqual([[y(20)], [y(60)]]);
        expect(second.map(({ at }) => at)).toEqual([[y(100)]]);
    });
});

describe("a press in another viewport while a region box waits", () => {
    it("cancels the box and selects that viewport, and paints or places nothing there", async () => {
        const { workspace } = stage({ a: "colour", b: "colour" }, ["a", "b"]);
        const { segmentationContext } =
            workspace.handleAt(0)!.layers!.mainViewerContext;
        // With a target in each, the Paint into list stays closed.
        segmentationIn(workspace, 0);
        const draw = segmentationIn(workspace, 1);
        for (const tool of ["segment", "distance"] as const) {
            workspace.select(0);
            workspace.arm(tool);
            segmentationContext.regionToolActive = true;
            await tick();
            await drag(imageIn(viewport(2)));
            expect(segmentationContext.regionToolActive).toBe(false);
            expect(workspace.selected).toBe(1);
            expect.soft(draw).not.toHaveBeenCalled();
            expect.soft(workspace.distanceLinesFor("b").lines).toHaveLength(0);
        }
        // The next press is the tool's again.
        workspace.arm("segment");
        await tick();
        await drag(imageIn(viewport(2)));
        expect(draw).toHaveBeenCalledOnce();
    });
});

describe("a press in another viewport while the Paint into list is open", () => {
    it("closes the list and selects that viewport, and paints nothing there", async () => {
        const { workspace } = stage({ a: "colour", b: "colour" }, ["a", "b"]);
        const draw = segmentationIn(workspace, 1);
        workspace.arm("segment");
        await tick();
        expect(workspace.paintInto).not.toBeNull();
        // A browser updates the page between two listeners of one press; jsdom doesn't.
        const select = workspace.select.bind(workspace);
        vi.spyOn(workspace, "select").mockImplementation((position) => {
            select(position);
            flushSync();
        });
        await drag(imageIn(viewport(2)));
        expect(workspace.paintInto).toBeNull();
        expect(workspace.selected).toBe(1);
        expect(draw).not.toHaveBeenCalled();
        await drag(imageIn(viewport(2)));
        expect(draw).toHaveBeenCalledOnce();
    });
});

describe("a form question's points on the form's images only", () => {
    /** Places the form's question, with a point on image a already, and returns a spy on its saves. */
    function armLesions({
        coordinateSpace = "enface2d",
        addressing = "byImage",
    }: { coordinateSpace?: string; addressing?: string } = {}) {
        const save = vi.fn();
        const point = { x: 5, y: 5 };
        pointArming.arm(
            new FormPointSession({
                key: "form:9101:lesions",
                formId: 9101,
                canEdit: true,
                pointStyle: "circle",
                radius: 12,
                color: "red",
                form: "Lesions #9101",
                analysis: {
                    cardinality: "list",
                    coordinateSpace,
                    addressing,
                    sparse: false,
                    enumExtras: [],
                } as never,
                initialValue: addressing === "bare" ? [point] : { a: [point] },
                setFieldValue: save,
            }),
        );
        return save;
    }

    const noteText = (n: number) =>
        noteIn(viewport(n))?.textContent?.trim() ?? null;
    /** Clicks in a viewport and returns the reason its note gives, or null when the click was taken. */
    async function refusalIn(n: number) {
        await drag(imageIn(viewport(n)));
        return noteText(n);
    }

    const ON_A = "These points go on OD · CF · 2024-03-12 (viewport 1)";

    it.each([
        ["stores its points per image", "byImage"],
        ["stores no image", "bare"],
    ])(
        "a question that %s refuses the other eye's image in the three places, says so once, and draws and saves nothing there",
        async (_, addressing) => {
            const { workspace } = stage(
                { a: "colour", b: "colour" },
                ["a", "b"],
                {},
                { b: { laterality: "L" } },
            );
            storeForm("ImageInstance", { image_id: "a" });
            const save = armLesions({ addressing });
            await tick();
            expect(drawn(workspace, 0)).toEqual(["1"]);
            expect(drawn(workspace, 1)).toEqual([]);
            const announced = announcements();
            expect(await refusalIn(2)).toBe(ON_A);
            await tick();
            expect(row2()).toHaveTextContent(ON_A);
            expect(pointer(workspace, 1)).toBe("not-allowed");
            expect(announced).toEqual([ON_A]);
            expect(save).not.toHaveBeenCalled();

            expect(await refusalIn(1)).toBeNull();
            expect(save).toHaveBeenCalledOnce();
            expect(drawn(workspace, 0)).toEqual(["1", "2"]);
        },
    );

    it("refuses Space with the keyboard cursor there", async () => {
        stage(
            { a: "colour", b: "colour" },
            ["a", "b"],
            {},
            { b: { laterality: "L" } },
        );
        storeForm("ImageInstance", { image_id: "a" });
        const save = armLesions();
        const el = imageIn(viewport(2));
        el.focus();
        await fireEvent.keyDown(el, { key: "Enter" });
        await fireEvent.keyDown(el, { key: " ", code: "Space" });
        await fireEvent.keyUp(el, { key: " ", code: "Space" });
        expect(noteText(2)).toBe(ON_A);
        expect(save).not.toHaveBeenCalled();
    });

    it("names the patient first when two are open", async () => {
        stage(
            { a: "colour", b: "colour" },
            ["a", "b"],
            {},
            { b: { patient: { id: 2, identifier: "P-0002" } } },
        );
        storeForm("ImageInstance", { image_id: "a" });
        armLesions();
        expect(await refusalIn(2)).toBe(
            "These points go on P-0001 · OD · CF · 2024-03-12 (viewport 1)",
        );
    });

    it("names the eye and visit, and every viewport that takes the click, for a form about several images; one added later counts too", async () => {
        const { workspace, loadImage } = stage(
            { a: "colour", b: "colour", os: "colour" },
            ["a", "os", "b", "os"],
            {},
            { os: { laterality: "L" } },
        );
        storeForm("StudyEye");
        const save = armLesions();
        expect(await refusalIn(2)).toBe(
            "These points go on OD · 2024-03-12 (viewports 1 and 3)",
        );
        loadImage("added", "colour");
        workspace.addImages([entry("added")]);
        workspace.load(3, "added");
        await tick();
        expect(await refusalIn(2)).toBe(
            "These points go on OD · 2024-03-12 (viewports 1, 3 and 4)",
        );
        expect(save).not.toHaveBeenCalled();
        expect(await refusalIn(4)).toBeNull();
        expect(save).toHaveBeenCalledOnce();
    });

    it("says to open the image first while no viewport shows it, also once it has left the set", async () => {
        const { workspace } = stage(
            { a: "colour", b: "colour" },
            ["b"],
            {},
            { b: { laterality: "L" } },
        );
        storeForm("ImageInstance", { image_id: "a" });
        armLesions();
        const text = "These points go on OD · CF · 2024-03-12. Open it first.";
        expect(await refusalIn(1)).toBe(text);
        workspace.prune(["b"]);
        await tick();
        expect(await refusalIn(1)).toBe(text);
    });

    it("counts an OCT's projection as its image, names a wrong image before a wrong kind, and names only a viewport where both are right", async () => {
        const { workspace } = stage(
            { oct: "bscan", oct_proj: "colour", os: "colour" },
            ["oct_proj", "oct", "os"],
            {},
            { oct: { modality: "OCT" }, os: { laterality: "L" } },
        );
        storeForm("ImageInstance", { image_id: "oct" });
        const save = armLesions({ coordinateSpace: "volume" });
        expect(await refusalIn(3)).toBe(
            "These points go on OD · OCT · 2024-03-12 (viewport 2)",
        );
        expect(await refusalIn(1)).toBe(
            "These points go on an OCT volume. Select one.",
        );
        expect(save).not.toHaveBeenCalled();
        expect(await refusalIn(2)).toBeNull();
        expect(save).toHaveBeenCalledOnce();

        pointArming.disarm();
        armLesions();
        expect(await refusalIn(3)).toBe(
            "These points go on OD · OCT · 2024-03-12 (viewport 1)",
        );
        expect(await refusalIn(2)).toBe(
            "These points go on a fundus or en-face image. Select one.",
        );
        // Its B-scans are open, but take no such points: no viewport is named, and there is nothing to open first.
        workspace.close(0);
        await tick();
        expect(await refusalIn(3)).toBe(
            "These points go on OD · OCT · 2024-03-12",
        );
    });

    it("gives another viewport's own reason while the pointer is over it", async () => {
        stage(
            { a: "colour", b: "colour" },
            ["a", "b"],
            {},
            { b: { laterality: "L" } },
        );
        storeForm("ImageInstance", { image_id: "a" });
        armLesions();
        await hover(imageIn(viewport(2)));
        expect(row2()).toHaveTextContent(ON_A);
        await leave(imageIn(viewport(2)));
        expect(row2()).not.toHaveTextContent(ON_A);
    });

    it("says Fixed and Moving in the registration view, whose Blend takes no points", async () => {
        const { workspace } = stage(
            { a: "colour", b: "colour", c: "colour" },
            ["a"],
            {},
            { b: { study: { id: 3, date: "2025-01-20" } } },
        );
        workspace.openRegistrationView(null, "a", "b");
        await tick();
        storeForm("ImageInstance", { image_id: "a" });
        const save = armLesions();
        await tick();
        const moving = cell(/^Moving/);
        await drag(imageIn(moving));
        expect(noteIn(moving)).toHaveTextContent(
            /^These points go on OD · CF · 2024-03-12 \(Fixed\)$/,
        );
        await drag(imageIn(cell(/^Blend · /)));
        expect(save).not.toHaveBeenCalled();
        await drag(imageIn(cell(/^Fixed/)));
        expect(save).toHaveBeenCalledOnce();
    });

    const CLICK_ON_A =
        "Click on OD · CF · 2024-03-12 (viewport 1) · Esc stops placing";

    it("row 2 asks for the click, once, after a reason and the keyboard cursor's own text", async () => {
        stage(
            { a: "colour", b: "colour" },
            ["a", "b"],
            {},
            { b: { laterality: "L" } },
        );
        storeForm("ImageInstance", { image_id: "a" });
        const announced = announcements();
        armLesions();
        await tick();
        expect(shownInRow2()).toContain(CLICK_ON_A);
        await tick();
        expect(announced).toEqual([CLICK_ON_A]);

        await hover(imageIn(viewport(2)));
        expect(row2()).toHaveTextContent(ON_A);
        expect(shownInRow2()).not.toContain("Click on");
        await leave(imageIn(viewport(2)));
        const cursorText = "Arrows move · Space clicks · Esc leaves";
        const first = imageIn(viewport(1));
        first.focus();
        await fireEvent.keyDown(first, { key: "Enter" });
        expect(shownInRow2()).toContain(cursorText);
        expect(shownInRow2()).not.toContain("Click on");
        await fireEvent.keyDown(first, { key: "Escape" });
        expect(row2()).toHaveTextContent(CLICK_ON_A);

        const second = imageIn(viewport(2));
        second.focus();
        await fireEvent.keyDown(second, { key: "Enter" });
        expect(row2()).toHaveTextContent(ON_A);
        expect(shownInRow2()).not.toContain(cursorText);
    });

    it("the instruction names the patient when two are open, and every viewport that takes the click", async () => {
        stage(
            { a: "colour", b: "colour", c: "colour" },
            ["a", "c", "b"],
            {},
            { c: { patient: { id: 2, identifier: "P-0002" } } },
        );
        storeForm("StudyEye");
        armLesions();
        await tick();
        expect(row2()).toHaveTextContent(
            "Click on P-0001 · OD · 2024-03-12 (viewports 1 and 3) · Esc stops placing",
        );
    });

    it("in the registration view the instruction names Fixed and Moving, after a reason, also before a Moving is picked", async () => {
        const { workspace } = stage(
            { a: "colour", b: "colour", os: "colour" },
            ["a"],
            {},
            { os: { laterality: "L" } },
        );
        workspace.openRegistrationView(null, "a", "b");
        await tick();
        storeForm("StudyEye");
        armLesions();
        await tick();
        expect(row2()).toHaveTextContent(
            "Click on OD · 2024-03-12 (Fixed and Moving) · Esc stops placing",
        );
        pointArming.disarm();
        workspace.openRegistrationView(null, "a", null);
        await tick();
        armLesions();
        await tick();
        expect(row2()).toHaveTextContent(
            "Click on OD · 2024-03-12 (Fixed) · Esc stops placing",
        );
        pointArming.disarm();
        workspace.openRegistrationView(null, "os", null);
        await tick();
        armLesions();
        await tick();
        expect(row2()).toHaveTextContent(
            "These points go on OD · 2024-03-12. Open it first.",
        );
    });

    const stepper = () => screen.getByRole("group", { name: "Points" });

    it("with another viewport selected, Del, [ ] and the bar's buttons act on the first viewport that takes the click", async () => {
        const { workspace } = stage(
            { os: "colour", a: "colour", b: "colour" },
            ["os", "a", "b"],
            {},
            { os: { laterality: "L" } },
        );
        storeForm("StudyEye");
        const save = armLesions();
        await tick();
        // Image a holds one point, in viewport 2; b, in viewport 3, holds none.
        expect(stepper()).toHaveTextContent("Point – of 1");
        const el = imageIn(viewport(1));
        await fireEvent.keyDown(el, { key: "]" });
        expect(row2()).toHaveTextContent("These points go on");
        expect(stepper()).toHaveTextContent("Point 1 of 1");
        // A click leaves the selected viewport the keys.
        const next = within(stepper()).getByRole("button", {
            name: "Next point",
        });
        await fireEvent.pointerDown(next);
        await fireEvent.click(next);
        expect(el).toHaveFocus();
        expect(workspace.selected).toBe(0);
        await fireEvent.keyDown(el, { key: "Delete" });
        expect(save).toHaveBeenCalledExactlyOnceWith({});

        // A selected viewport that takes the click keeps the stepper to itself.
        await drag(imageIn(viewport(3)));
        await fireEvent.click(
            within(stepper()).getByRole("button", { name: "Previous point" }),
        );
        expect(workspace.selected).toBe(2);
        expect(stepper()).toHaveTextContent("Point 1 of 1");
    });

    it("with no viewport that takes the click, the stepper and Delete stay but look off and do nothing", async () => {
        stage(
            { a: "colour", os: "colour" },
            ["os"],
            {},
            { os: { laterality: "L" } },
        );
        storeForm("ImageInstance", { image_id: "a" });
        const save = armLesions();
        await tick();
        const el = imageIn(viewport(1));
        for (const name of ["Previous point", "Next point", "Delete"]) {
            const button = screen.getByRole("button", { name });
            expect(button).toHaveAttribute("aria-disabled", "true");
            await fireEvent.click(button);
        }
        for (const key of ["]", "[", "Delete"])
            await fireEvent.keyDown(el, { key });
        expect(save).not.toHaveBeenCalled();
    });

    it("the form window's icon is on every viewport showing one of the form's images, one added later too", async () => {
        const { workspace, loadImage } = stage(
            { a: "colour", os: "colour" },
            ["a", "os", "os"],
            {},
            { os: { laterality: "L" } },
        );
        storeForm("StudyEye");
        formWindow.formId = 9101;
        formWindow.label = "Lesions #9101";
        loadImage("added", "colour");
        workspace.addImages([entry("added")]);
        workspace.load(2, "added");
        await tick();
        expect(
            [1, 2, 3].filter((n) =>
                within(viewport(n)).queryByRole("button", {
                    name: "Show form window: Lesions #9101",
                }),
            ),
        ).toEqual([1, 3]);
        formWindow.formId = null;
        formWindow.label = "";
    });
});

describe("Place in the form window", () => {
    const ON_A = "These points go on OD · CF · 2024-03-12";

    const press = (name: "Place" | "Stop placing") =>
        fireEvent.click(screen.getByRole("button", { name }));
    const OS = { b: { laterality: "L" } };

    it("is offered with the form's image off screen, says which to open, and works once it is open", async () => {
        const { workspace, context } = stage(
            { a: "colour", b: "colour" },
            ["b", "none"],
            {},
            OS,
        );
        const answered = question(context);
        await press("Place");
        expect(workspace.selected).toBe(0);
        expect(row2()).toHaveTextContent(`${ON_A}. Open it first.`);
        await press("Stop placing");

        workspace.load(1, "a");
        await tick();
        answered.mockClear();
        await press("Place");
        await drag(imageIn(viewport(2)));
        expect(answered).toHaveBeenCalledOnce();
        expect(answered).toHaveBeenCalledWith(
            expect.objectContaining({ x: expect.any(Number) }),
        );
    });

    it("says which image to open while an empty viewport is selected, and to a press there", async () => {
        const { workspace, context } = stage(
            { a: "colour", b: "colour" },
            ["b", "none"],
            {},
            OS,
        );
        question(context);
        workspace.select(1);
        await press("Place");
        expect(workspace.selected).toBe(1);
        expect(row2()).toHaveTextContent(`${ON_A}. Open it first.`);
        expect(workspace.warning).toBe(`${ON_A}. Open it first.`);
        await fireEvent.pointerDown(
            viewport(2).querySelector("[data-empty-viewport]")!,
            { button: 0 },
        );
        expect(noteIn(viewport(2))).toHaveTextContent(
            `${ON_A}. Open it first.`,
        );
    });

    it("selects the first viewport that takes the click, so nothing warns before it", async () => {
        const { workspace, context } = stage(
            { a: "colour", b: "colour" },
            ["b", "a", "a"],
            {},
            OS,
        );
        question(context);
        await press("Place");
        expect(workspace.selected).toBe(1);
        expect(workspace.warning).toBeNull();
    });

    it("keeps the selected viewport when it takes the click", async () => {
        const { workspace, context } = stage({ a: "colour" }, ["a", "a"]);
        question(context);
        workspace.select(1);
        await press("Place");
        expect(workspace.selected).toBe(1);
    });

    it("shows the viewport it selects when another one is maximised", async () => {
        const { workspace, context } = stage(
            { a: "colour", b: "colour" },
            ["a", "b"],
            {},
            OS,
        );
        question(context);
        workspace.select(1);
        workspace.toggleMaximise(1);
        await press("Place");
        expect(workspace.maximised).toBe(0);
    });

    it.each(["Stop placing", "Esc"])(
        "leaves the Cursor armed after %s, not the Brush armed before",
        async (way) => {
            const { workspace, context } = stage({ a: "colour" }, ["a"]);
            question(context);
            segmentationIn(workspace, 0);
            workspace.arm("segment", "brush");
            await press("Place");
            expect(pointArming.session).not.toBeNull();
            if (way === "Esc")
                await fireEvent.keyDown(imageIn(viewport(1)), {
                    key: "Escape",
                });
            else await press("Stop placing");
            expect(pointArming.session).toBeNull();
            expect(workspace.isArmed("cursor")).toBe(true);
        },
    );

    it("pressed while placing only stops: the viewport selected since stays selected", async () => {
        const { workspace, context } = stage(
            { a: "colour", b: "colour" },
            ["a", "b"],
            {},
            OS,
        );
        question(context);
        await press("Place");
        workspace.select(1);
        await tick();
        await press("Stop placing");
        expect(pointArming.session).toBeNull();
        expect(workspace.selected).toBe(1);
    });

    it("ends when the registration view opens; there it picks Fixed or Moving by the same rule", async () => {
        const { workspace, context } = stage({ a: "colour", b: "colour" }, [
            "a",
        ]);
        question(context);
        await press("Place");
        workspace.openRegistrationView(null, "a", "b");
        await tick();
        expect(pointArming.session).toBeNull();

        workspace.setViewTarget("moving");
        await press("Place");
        expect(workspace.registrationView!.target).toBe("fixed");
        await press("Stop placing");

        // About the eye at the visit, so Moving takes the click too.
        storeForm("StudyEye");
        workspace.setViewTarget("moving");
        await press("Place");
        expect(workspace.registrationView!.target).toBe("moving");
    });

    it("says which image to open while the registration view's Moving is empty and selected", async () => {
        const { workspace, context } = stage(
            { a: "colour", b: "colour" },
            ["b"],
            {},
            OS,
        );
        question(context);
        workspace.openRegistrationView(null, "b", null);
        await tick();
        await press("Place");
        expect(workspace.registrationView!.target).toBe("moving");
        expect(row2()).toHaveTextContent(`${ON_A}. Open it first.`);
        expect(workspace.warning).toBe(`${ON_A}. Open it first.`);
    });
});

describe("a one-point question once its point is placed", () => {
    const PLACED = "Point placed · Move in the form window changes it";
    const button = (name: string) => screen.queryByRole("button", { name });
    const press = (name: string) => fireEvent.click(button(name)!);
    const at = (clientX: number, clientY = 20) => ({
        pointerId: 1,
        button: 0,
        clientX,
        clientY,
    });
    async function click(el: HTMLElement, x: number, y = 20) {
        await fireEvent.pointerMove(el, at(x, y));
        await fireEvent.pointerDown(el, at(x, y));
        await fireEvent.pointerUp(el, at(x, y));
    }
    /** Image a in viewport 1, where a pixel is a pixel, and the other eye in viewport 2. */
    function twoEyes() {
        const staged = stage(
            { a: "colour", b: "colour" },
            ["a", "b"],
            {},
            { b: { laterality: "L" } },
        );
        viewerAt(staged.workspace, 0).transform = Matrix.identity;
        return staged;
    }

    it("ends on release with the point saved once and still drawn; the Cursor is back, and a click, a drag, Del and [ ] change nothing", async () => {
        const { workspace, context } = twoEyes();
        const answered = question(context);
        const el = imageIn(viewport(1));
        await press("Place");
        const announced = announcements();
        await fireEvent.pointerMove(el, at(20));
        await fireEvent.pointerDown(el, at(20));
        expect(button("Stop placing")).not.toBeNull();
        await fireEvent.pointerUp(el, at(20));
        await tick();
        expect(answered.mock.calls).toEqual([[{ x: 20, y: 20 }]]);
        expect(row2()).toHaveTextContent(PLACED);
        expect(announced).toEqual([PLACED]);
        expect(button("Move")).not.toBeNull();
        expect(workspace.isArmed("cursor")).toBe(true);
        expect(
            document.querySelector("[data-slot=tool-options]"),
        ).not.toHaveTextContent("Form points");
        expect(drawn(workspace, 0)).toEqual(["Fovea"]);
        expect(drawn(workspace, 1)).toEqual([]);

        await click(el, 80);
        for (const key of ["Delete", "[", "]"])
            await fireEvent.keyDown(el, { key });
        // On the point itself, the Cursor's drag pans.
        await drag(el);
        expect(
            viewerAt(workspace, 0).imageToViewerCoordinates({ x: 0, y: 0 }),
        ).toMatchObject({ x: 40, y: 0 });
        // The other eye's image refuses nothing any more.
        await click(imageIn(viewport(2)), 20);
        expect(noteIn(viewport(2))).toBeNull();
        expect(answered).toHaveBeenCalledOnce();
        expect(drawn(workspace, 0)).toEqual(["Fovea"]);
    });

    it("ends on release with Shift held too, saved once where it was released", async () => {
        const { context } = twoEyes();
        const answered = question(context);
        const el = imageIn(viewport(1));
        await press("Place");
        await fireEvent.pointerMove(el, at(20));
        await fireEvent.pointerDown(el, at(20));
        await fireEvent.pointerMove(el, at(50));
        await fireEvent.pointerUp(el, { ...at(50), shiftKey: true });
        await fireEvent.pointerMove(el, at(150));
        await click(el, 200);
        expect(answered.mock.calls).toEqual([[{ x: 50, y: 20 }]]);
        expect(button("Move")).not.toBeNull();
    });

    it("an interrupted press puts the point back, saves nothing and goes on placing", async () => {
        const { workspace, context } = twoEyes();
        const answered = question(context, { value: { x: 20, y: 20 } });
        const el = imageIn(viewport(1));
        await press("Move");
        const [before] = labels(workspace, 0);
        await fireEvent.pointerMove(el, at(20));
        await fireEvent.pointerDown(el, at(20));
        await fireEvent.pointerMove(el, at(60));
        await fireEvent.pointerCancel(el, at(60));
        await fireEvent.pointerMove(el, at(150));
        expect(labels(workspace, 0)).toEqual([before]);
        expect(answered).not.toHaveBeenCalled();
        expect(button("Stop placing")).not.toBeNull();
    });

    it("ends when the keyboard cursor places it, saved once", async () => {
        const { context } = twoEyes();
        const answered = question(context);
        const el = imageIn(viewport(1));
        await press("Place");
        el.focus();
        await fireEvent.keyDown(el, { key: "Enter" });
        await fireEvent.keyDown(el, { key: " ", code: "Space" });
        await fireEvent.keyUp(el, { key: " ", code: "Space" });
        await tick();
        expect(button("Move")).not.toBeNull();
        expect(row2()).toHaveTextContent(PLACED);
        await fireEvent.keyDown(el, { key: " ", code: "Space" });
        await fireEvent.keyUp(el, { key: " ", code: "Space" });
        expect(answered).toHaveBeenCalledOnce();
    });

    it("Move, then a click elsewhere or a drag of the point, corrects it once and ends again", async () => {
        const { context } = twoEyes();
        const answered = question(context, { value: { x: 20, y: 20 } });
        const el = imageIn(viewport(1));
        await press("Move");
        await click(el, 120);
        await click(el, 200);
        expect(answered.mock.calls).toEqual([[{ x: 120, y: 20 }]]);

        await press("Move");
        await fireEvent.pointerDown(el, at(120));
        await fireEvent.pointerMove(el, at(150));
        await fireEvent.pointerUp(el, at(150));
        await click(el, 200);
        expect(answered.mock.calls.slice(1)).toEqual([[{ x: 150, y: 20 }]]);
        expect(button("Move")).not.toBeNull();
    });

    it("a click that cycles the point's grade goes on placing", async () => {
        const { context } = twoEyes();
        const answered = question(context, {
            value: { x: 20, y: 20 },
            extras: { severity: { type: "string", enum: ["mild", "severe"] } },
        });
        const el = imageIn(viewport(1));
        await press("Move");
        await click(el, 20);
        expect(answered).toHaveBeenLastCalledWith({
            x: 20,
            y: 20,
            severity: "mild",
        });
        expect(button("Stop placing")).not.toBeNull();
        await drag(el);
        expect(button("Move")).not.toBeNull();
    });

    it("Esc in mid-drag puts the point back and placing goes on; Esc again ends it, and the point is no longer drawn", async () => {
        const { workspace, context } = twoEyes();
        question(context, { value: { x: 20, y: 20 } });
        const el = imageIn(viewport(1));
        await press("Move");
        const [before] = labels(workspace, 0);
        await fireEvent.pointerDown(el, at(20));
        await fireEvent.pointerMove(el, at(60));
        expect(labels(workspace, 0)).not.toEqual([before]);
        await fireEvent.keyDown(el, { key: "Escape" });
        await fireEvent.pointerUp(el, at(60));
        expect(labels(workspace, 0)).toEqual([before]);
        expect(button("Stop placing")).not.toBeNull();
        await fireEvent.keyDown(el, { key: "Escape" });
        expect(button("Move")).not.toBeNull();
        expect(drawn(workspace, 0)).toEqual([]);
    });

    it("the point follows its answer in the form window, and goes when the answer is cleared", async () => {
        const { workspace, context } = twoEyes();
        question(context);
        await press("Place");
        await click(imageIn(viewport(1)), 20);
        // A press on the row centres the point.
        await press("20, 20");
        const [before] = labels(workspace, 0);
        await fireEvent.input(screen.getByRole("spinbutton", { name: "x" }), {
            target: { value: "50" },
        });
        await tick();
        expect(labels(workspace, 0)).toEqual([{ ...before, x: before.x + 30 }]);
        await press("Clear answer: Fovea");
        await tick();
        expect(drawn(workspace, 0)).toEqual([]);
    });

    it.each<[string, (staged: ReturnType<typeof stage>) => unknown, string[]]>([
        [
            "goes when another tool is armed",
            ({ workspace }) => workspace.arm("distance"),
            [],
        ],
        [
            "stays when the Cursor is armed again",
            ({ workspace }) => workspace.arm("cursor"),
            ["Fovea"],
        ],
        [
            "stays on Esc",
            () => fireEvent.keyDown(imageIn(viewport(1)), { key: "Escape" }),
            ["Fovea"],
        ],
        [
            "goes when the registration view opens",
            async ({ workspace }) => {
                workspace.openRegistrationView(null, "a", "b");
                await tick();
                workspace.closeRegistrationView();
            },
            [],
        ],
    ])("the point %s", async (_, act, left) => {
        const staged = twoEyes();
        const answered = question(staged.context);
        await press("Place");
        await click(imageIn(viewport(1)), 20);
        await act(staged);
        await tick();
        expect(drawn(staged.workspace, 0)).toEqual(left);
        expect(answered).toHaveBeenCalledOnce();
    });

    it.each<[string, (answered: ReturnType<typeof question>) => unknown]>([
        ["the answer is cleared", () => press("Clear answer: Fovea")],
        [
            "the form goes from the window",
            (answered) => answered.unmount(),
        ],
    ])("row 2 no longer says it is placed once %s", async (_, act) => {
        const { context } = twoEyes();
        const answered = question(context);
        await press("Place");
        await click(imageIn(viewport(1)), 20);
        expect(row2()).toHaveTextContent(PLACED);
        await act(answered);
        await tick();
        expect(shownInRow2()).not.toContain("Point placed");
    });

    it("the point goes when another question is placed, and when the form goes from the window", async () => {
        const { workspace, context } = twoEyes();
        const fovea = question(context);
        await press("Place");
        await click(imageIn(viewport(1)), 20);
        const disc = question(context, { title: "Disc" });
        await press("Place");
        expect(drawn(workspace, 0)).toEqual([]);
        await click(imageIn(viewport(1)), 80);
        expect(drawn(workspace, 0)).toEqual(["Disc"]);
        disc.unmount();
        expect(drawn(workspace, 0)).toEqual([]);
        expect(fovea).toHaveBeenCalledOnce();
        expect(disc).toHaveBeenCalledOnce();
    });

    it("a list question goes on placing: a second click adds a point", async () => {
        const { workspace, context } = twoEyes();
        const answered = question(context, { list: true });
        await press("Place points");
        await click(imageIn(viewport(1)), 20);
        await click(imageIn(viewport(1)), 120);
        expect(answered).toHaveBeenLastCalledWith([
            { x: 20, y: 20 },
            { x: 120, y: 20 },
        ]);
        expect(drawn(workspace, 0)).toEqual(["1", "2"]);
        expect(button("Stop placing")).not.toBeNull();
    });
});

describe("a form's point field that can place here", () => {
    it("is the one tool that acts: the tool armed under it draws, paints and places nothing", async () => {
        const { workspace } = stage({ a: "colour" }, ["a"]);
        const el = imageIn(viewport(1));
        const { distance } = workspace.handleAt(0)!.layers!;

        workspace.arm("distance");
        armFormPoints("enface2d");
        await tick();
        await drag(el);
        expect.soft(distance.lines).toHaveLength(0);

        const draw = segmentationIn(workspace, 0);
        workspace.arm("segment");
        armFormPoints("enface2d");
        await tick();
        await drag(el);
        expect.soft(draw).not.toHaveBeenCalled();

        workspace.arm("etdrs");
        armFormPoints("enface2d");
        await tick();
        await drag(el);

        // Once the form lets go of the clicks, the armed tool takes them again.
        pointArming.session = null;
        await tick();
        expect(row2()).toHaveTextContent("1 of 2 · Click the fovea");
        await drag(el);
        expect(row2()).toHaveTextContent("2 of 2 · Click the disc edge");
    });
});

describe("the pointer over an image", () => {
    it("is not-allowed only where the armed tool can't act, overlays hidden or not", () => {
        const { workspace } = stage({ a: "colour", b: "colour" }, ["a", "b"]);
        segmentationIn(workspace, 0);
        workspace.arm("segment");
        expect(pointer(workspace, 0)).not.toBe("not-allowed");
        expect(pointer(workspace, 1)).toBe("not-allowed");
        viewerAt(workspace, 1).hideHeld = true;
        expect(pointer(workspace, 1)).toBe("not-allowed");
        viewerAt(workspace, 1).hideHeld = false;
        workspace.arm("cursor");
        expect(pointer(workspace, 1)).not.toBe("not-allowed");
    });

    it("is not-allowed for an ETDRS circle without a scale", () => {
        const { workspace } = stage({ a: "colour" }, ["a"], {
            resolution: { x: 0, y: 0, z: 0 },
        });
        workspace.arm("circle");
        expect(pointer(workspace, 0)).toBe("not-allowed");
    });

    it("follows an armed form point field, not the tool under it", () => {
        const { workspace } = stage({ a: "colour", b: "bscan" }, ["a", "b"]);
        workspace.arm("registration");
        armFormPoints("enface2d");
        expect(pointer(workspace, 0)).not.toBe("not-allowed");
        expect(pointer(workspace, 1)).toBe("not-allowed");
        // Over a Brush that could paint, whose outline hides the pointer.
        segmentationIn(workspace, 0);
        workspace.arm("segment");
        armFormPoints("volume");
        expect(pointer(workspace, 0)).toBe("not-allowed");
    });

    it("stays normal where a region box waits and on a strip tile", async () => {
        const { workspace, context } = stage({ a: "colour", b: "colour" }, [
            "a",
        ]);
        workspace.arm("segment");
        const { segmentationContext } =
            workspace.handleAt(0)!.layers!.mainViewerContext;
        segmentationContext.regionToolActive = true;
        expect(pointer(workspace, 0)).toBe("crosshair");
        expect(row2()).toHaveTextContent(
            "Drag a box, or click two corners · Esc cancels",
        );
        segmentationContext.regionToolActive = false;

        // Another grader's registration: Fixed and Moving refuse R's click.
        Object.assign(context.get("globalContext")!, {
            canEdit: (a: { creator: { id: number } }) => a.creator.id === 5,
        });
        formAnnotations.set(20, {
            id: 20,
            creator: { id: 9 },
            form_data: {},
        } as never);
        workspace.openRegistrationView(20, "a", "b");
        workspace.arm("registration");
        expect(pointer(workspace, -1)).toBe("not-allowed");

        const tile = viewerOf("colour", { workspace, tile: true });
        tile.image.getRenderBounds = () => ({}) as never;
        Object.assign(tile.image.webgl, { clear: () => {} });
        Object.assign(tile, { context2D: fake2d });
        render(StripViewer, {
            props: { image: tile.image },
            context: new Map([
                ...context,
                [
                    "viewerWindowContext",
                    {
                        ...(context.get("viewerWindowContext") as object),
                        topViewers: tile.viewerWindowContext.topViewers,
                    },
                ],
            ]),
        });
        flushSync();
        tile.measure = null;
        tile.repaint();
        expect(tile.canvas2D.style.cursor).not.toBe("not-allowed");
    });
});

describe("an empty viewport", () => {
    const EMPTY = "Viewport 2 is empty. Choose an image.";
    const empty = () =>
        viewport(2).querySelector<HTMLElement>("[data-empty-viewport]")!;

    it("says so on row 2 while it is selected, with any tool but the Cursor", async () => {
        const { workspace } = stage({ a: "colour" }, ["a", "none"]);
        workspace.select(1);
        await tick();
        expect(row2()).not.toHaveTextContent(EMPTY);
        for (const tool of ["distance", "segment", "zoom"] as const) {
            workspace.arm(tool);
            await tick();
            expect(row2()).toHaveTextContent(EMPTY);
        }
        workspace.select(0);
        await tick();
        expect(row2()).not.toHaveTextContent(EMPTY);
    });

    it("refuses a press with a note there and the pointer; both go once it has an image", async () => {
        const { workspace } = stage({ a: "colour" }, ["a", "none"]);
        expect(empty().style.cursor).toBe("");
        workspace.arm("distance");
        await tick();
        expect(empty().style.cursor).toBe("not-allowed");
        await fireEvent.pointerDown(empty(), { button: 0 });
        expect(workspace.selected).toBe(1);
        expect(noteIn(viewport(2))).toHaveTextContent(EMPTY);
        expect(noteIn(viewport(1))).toBeNull();
        workspace.load(1, "a");
        await tick();
        expect(noteIn(viewport(2))).toBeNull();
        expect(row2()).not.toHaveTextContent(EMPTY);
    });

    it("gives no note for a press on Choose an image, or with the Cursor", async () => {
        const { workspace } = stage({ a: "colour" }, ["a", "none"]);
        await fireEvent.pointerDown(empty(), { button: 0 });
        expect(noteIn(viewport(2))).toBeNull();
        workspace.arm("distance");
        await fireEvent.pointerDown(
            within(empty()).getByRole("button", { name: "Choose an image" }),
            { button: 0 },
        );
        expect(noteIn(viewport(2))).toBeNull();
    });
});

describe("row 2 while the pointer is over another viewport", () => {
    it("says that viewport shows another image, and goes back when the pointer leaves", async () => {
        const { workspace } = stage({ a: "colour", b: "colour" }, ["a", "b"]);
        segmentationIn(workspace, 0);
        workspace.arm("segment");
        await tick();
        expect(row2()).toBeEmptyDOMElement();
        await hover(imageIn(viewport(2)));
        expect(row2()).toHaveTextContent("Viewport 2 shows another image");
        await leave(imageIn(viewport(2)));
        expect(row2()).toBeEmptyDOMElement();
        // A press there selects it, so its own reason takes over.
        await hover(imageIn(viewport(2)));
        await drag(imageIn(viewport(2)));
        expect(row2()).toHaveTextContent(noTarget(2));
        expect(noteIn(viewport(2))).toHaveTextContent(noTarget(2));
    });

    it("speaks only about the selected viewport while the keyboard cursor is on there", async () => {
        const { workspace } = stage({ a: "colour", b: "colour" }, ["a", "b"]);
        segmentationIn(workspace, 0);
        workspace.arm("segment");
        await hover(imageIn(viewport(2)));
        const first = imageIn(viewport(1));
        first.focus();
        await fireEvent.keyDown(first, { key: "Enter" });
        expect(row2()).toBeEmptyDOMElement();
        expect(
            screen.getByText("Arrows move · Space clicks · Esc leaves"),
        ).toBeInTheDocument();
        await fireEvent.keyDown(first, { key: "Escape" });
        expect(row2()).toHaveTextContent("Viewport 2 shows another image");
    });

    it("gives the B-scan's reason while G asks for the fovea, and goes on asking for the disc edge over one", async () => {
        const { workspace } = stage({ a: "colour", b: "bscan" }, ["a", "b"]);
        workspace.arm("etdrs");
        await tick();
        await hover(imageIn(viewport(2)));
        expect(row2()).toHaveTextContent(
            "An ETDRS grid goes on a fundus or en-face image, not a B-scan.",
        );
        await leave(imageIn(viewport(2)));
        expect(row2()).toHaveTextContent("1 of 2 · Click the fovea");

        await drag(imageIn(viewport(1)));
        await hover(imageIn(viewport(2)));
        expect(row2()).toHaveTextContent(
            "2 of 2 · Click the disc edge · Esc cancels the grid",
        );
    });

    it("gives that viewport's own reason when it shows the same image", async () => {
        const { workspace } = stage({ a: "colour" }, ["a", "a"]);
        segmentationIn(workspace, 0);
        workspace.arm("segment");
        await hover(imageIn(viewport(2)));
        expect(row2()).toHaveTextContent(noTarget(2));
    });

    it("goes on asking for a region box the selected viewport waits for", async () => {
        const { workspace } = stage({ a: "colour", b: "colour" }, ["a", "b"]);
        await armSegment(workspace);
        workspace.handleAt(
            0,
        )!.layers!.mainViewerContext.segmentationContext.regionToolActive =
            true;
        await hover(imageIn(viewport(2)));
        expect(row2()).toHaveTextContent(
            "Drag a box, or click two corners · Esc cancels",
        );
    });

    it("keeps the selected viewport's reason when that one can't act either", async () => {
        const { workspace } = stage({ a: "bscan", b: "colour" }, ["a", "b"]);
        workspace.arm("registration");
        await hover(imageIn(viewport(2)));
        expect(row2()).toHaveTextContent(
            "Registration works on a fundus or en-face image. Select one.",
        );
    });
});

describe("the key of a tool greyed out in the registration view", () => {
    /** The view on images a and b, with a pointset of this grader's, so R can act. */
    async function inView() {
        formAnnotations.set(20, {
            id: 20,
            creator: { id: 5 },
            form_data: {},
        } as never);
        const s = stage({ a: "colour", b: "colour" }, ["a"]);
        s.workspace.openRegistrationView(20, "a", "b");
        s.workspace.arm("registration");
        await tick();
        // R counts the pairs toward 3 until the grader acts.
        expect(row2()).toHaveTextContent("0 of 3 pairs");
        return s;
    }

    it("arms nothing and says why in the viewport it was pressed in, and on row 2 until the next action", async () => {
        const { workspace } = await inView();
        const moving = cell(/^Moving/);
        imageIn(moving).focus();
        await fireEvent.keyDown(imageIn(moving), { key: "b", code: "KeyB" });
        expect(workspace.armedTool).toBe("registration");
        expect(noteIn(moving)).toHaveTextContent(IN_VIEW);
        expect(noteIn(cell(/^Fixed/))).toBeNull();
        expect(row2()).toHaveTextContent(IN_VIEW);

        // Moving the pointer and the key's own repeat are no action.
        await hover(imageIn(moving));
        await fireEvent.keyDown(imageIn(moving), {
            key: "b",
            code: "KeyB",
            repeat: true,
        });
        expect(row2()).toHaveTextContent(IN_VIEW);
        await fireEvent.keyDown(imageIn(moving), { key: "o", code: "KeyO" });
        expect(row2()).not.toHaveTextContent(IN_VIEW);

        await fireEvent.keyDown(imageIn(moving), { key: "d", code: "KeyD" });
        expect(row2()).toHaveTextContent(IN_VIEW);
        await fireEvent.pointerDown(document.body);
        expect(row2()).not.toHaveTextContent(IN_VIEW);

        await fireEvent.keyDown(imageIn(moving), { key: "d", code: "KeyD" });
        workspace.setViewTarget("fixed");
        await tick();
        expect(row2()).not.toHaveTextContent(IN_VIEW);

        await fireEvent.keyDown(imageIn(moving), { key: "d", code: "KeyD" });
        workspace.arm("cursor");
        await tick();
        expect(row2()).not.toHaveTextContent(IN_VIEW);
        expect(noteIn(moving)).toBeNull();
    });

    it("from a strip tile, puts the note in the view's target", async () => {
        const { context } = await inView();
        render(ThumbnailStrip, {
            props: {
                tile: (() => {}) as unknown as Snippet<[string]>,
                titleFor: () => null,
            },
            context,
        });
        const tile = document.querySelector<HTMLElement>("[data-tile-index]")!;
        await fireEvent.keyDown(tile, { key: "c", code: "KeyC" });
        expect(noteIn(cell(/^Fixed/))).toHaveTextContent(IN_VIEW);
        expect(row2()).toHaveTextContent(IN_VIEW);
    });
});

describe("a view bar out of use", () => {
    /** Bars wide enough for everything but Stretch, which is a popover; jsdom has no layout. */
    beforeEach(() => {
        vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(
            2000,
        );
        vi.spyOn(
            HTMLElement.prototype,
            "offsetWidth",
            "get",
        ).mockImplementation(function (this: HTMLElement) {
            return this.dataset.row === "full" ? 3000 : 1000;
        });
    });
    afterEach(() => vi.restoreAllMocks());

    const named = (frame: HTMLElement, role: string, name: RegExp) =>
        within(frame).queryByRole(role, { name });
    /** Which of the bar's controls a grader can see or reach. */
    const shown = (frame: HTMLElement) =>
        Object.entries({
            mode: named(frame, "button", /^Render mode/),
            low: named(frame, "textbox", /^Window low/),
            stretch: named(frame, "button", /^Stretch/),
            hide: named(frame, "button", /^Hide overlays/),
            field: named(frame, "textbox", /B-scan/),
            lock: named(frame, "button", /^Lock/),
        }).flatMap(([control, el]) => (el ? [control] : []));
    const ALL = ["mode", "low", "stretch", "hide", "field", "lock"];

    it("shows only the B-scan, until its viewport is under the pointer or takes focus", async () => {
        stage({ a: "bscan", b: "bscan" }, ["a", "b"]);
        await tick();
        expect(shown(viewport(1))).toEqual(ALL);
        expect(shown(viewport(2))).toEqual(["field"]);

        await fireEvent.pointerEnter(viewport(2));
        expect(shown(viewport(2))).toEqual(ALL);
        expect(shown(viewport(1))).toEqual(ALL);
        await fireEvent.pointerLeave(viewport(2));
        expect(shown(viewport(2))).toEqual(["field"]);

        imageIn(viewport(2)).focus();
        await tick();
        expect(shown(viewport(2))).toEqual(ALL);
        expect(shown(viewport(1))).toEqual(["field"]);
    });

    it("keeps a pressed Hide overlays and a pressed Lock", async () => {
        const { workspace } = stage({ a: "bscan", b: "bscan" }, ["a", "b"]);
        await tick();
        await fireEvent.click(named(viewport(1), "button", /^Hide/)!);
        workspace.select(1);
        await tick();
        expect(shown(viewport(1))).toEqual(["hide", "field"]);
        await fireEvent.click(named(viewport(2), "button", /^Lock/)!);
        workspace.select(0);
        await tick();
        expect(shown(viewport(2))).toEqual(["field", "lock"]);
    });

    it("comes into use in the registration view's Blend while focus is in it or its popover", async () => {
        const { workspace } = stage({ a: "bscan" }, ["a"]);
        workspace.openRegistrationView(20, "a", "a");
        await tick();
        const blend = () => cell(/^Blend · /);
        // Its Hide overlays starts pressed, and a pressed toggle stays in sight.
        expect(shown(blend())).toEqual(["hide", "field"]);
        imageIn(blend()).focus();
        await tick();
        expect(shown(blend())).toEqual(ALL);

        const stretch = named(blend(), "button", /^Stretch/)!;
        stretch.focus();
        await fireEvent.click(stretch);
        (await screen.findByRole("dialog", { name: /^Stretch/ })).focus();
        await tick();
        expect(shown(blend())).toContain("mode");

        await fireEvent.keyDown(document.activeElement!, { key: "Escape" });
        await waitFor(() =>
            expect(named(blend(), "button", /^Stretch/)).toHaveFocus(),
        );
        imageIn(cell(/^Fixed/)).focus();
        await waitFor(() => expect(shown(blend())).toEqual(["hide", "field"]));
    });
});

describe("a flickering blend's Pause on the view bar", () => {
    it("is on its viewport's bar, not on the bar of the registration view's Blend", async () => {
        formSchemasByName.set(
            BUILTIN_VIEWER_FORM_SCHEMA_NAMES.POINTSET_REGISTRATION,
            { id: 4 } as never,
        );
        const points = [
            { x: 0, y: 0 },
            { x: 50, y: 0 },
            { x: 0, y: 50 },
        ];
        formAnnotations.set(12, {
            id: 12,
            form_schema_id: 4,
            form_data: { a: points, b: points },
        } as never);
        const { workspace, context } = stage({ a: "colour", b: "colour" }, [
            "a",
        ]);
        const { images } = context.get("viewerWindowContext") as {
            images: Map<string, AbstractImage>;
        };
        // A stored registration names an image by its ID, as its viewer does.
        for (const [id, image] of images) Object.assign(image.instance, { id });
        const pauseIn = (frame: HTMLElement) =>
            within(frame).queryByRole("button", { name: "Pause flicker" });
        workspace.handleAt(0)!.layers!.blend.setMode("flicker");
        await tick();
        expect(pauseIn(viewport(1))).toBeVisible();

        workspace.openRegistrationView(12, "a", "b");
        workspace.setViewMode("flicker");
        await tick();
        const { blend } = workspace.handleAt(-3)!.layers!;
        expect(blend.playing).toBe(true);
        expect(blend.cause).toBeNull();
        expect(pauseIn(cell(/^Blend · /))).toBeNull();
    });
});

describe("a viewport's Hide overlays toggle", () => {
    const toggle = (n: number) =>
        within(viewport(n)).getByRole("button", { name: "Hide overlays" });

    /** Whether a viewport's next repaint draws its overlays. */
    function draws(workspace: Workspace, position: number): boolean {
        flushSync();
        const viewer = viewerAt(workspace, position);
        viewer.measure = null;
        const repaint = vi.fn();
        const remove = viewer.addOverlay({ repaint });
        viewer.repaint();
        remove();
        return repaint.mock.calls.length > 0;
    }

    it("hides that viewport's overlays until it is pressed again, and holding H doesn't change it", async () => {
        const { workspace } = stage({ a: "colour", b: "colour" }, ["a", "b"]);
        const h = { key: "h", code: "KeyH" };
        const el = imageIn(viewport(1));
        await fireEvent.keyDown(el, h);
        expect(draws(workspace, 0)).toBe(false);
        expect(toggle(1)).toHaveAttribute("aria-pressed", "false");
        await fireEvent.keyUp(el, h);
        expect(draws(workspace, 0)).toBe(true);

        await fireEvent.click(toggle(1));
        expect(toggle(1)).toHaveAttribute("aria-pressed", "true");
        expect(draws(workspace, 0)).toBe(false);
        await fireEvent.pointerEnter(viewport(2));
        expect(toggle(2)).toHaveAttribute("aria-pressed", "false");
        expect(draws(workspace, 1)).toBe(true);

        await fireEvent.keyDown(el, h);
        await fireEvent.keyUp(el, h);
        await fireEvent.blur(el);
        expect(toggle(1)).toHaveAttribute("aria-pressed", "true");
        expect(draws(workspace, 0)).toBe(false);

        await fireEvent.click(toggle(1));
        expect(draws(workspace, 0)).toBe(true);
    });

    it("stays on when the viewport shows another image, in the registration view too", async () => {
        const { workspace } = stage({ a: "colour", b: "colour" }, ["a"]);
        await fireEvent.click(toggle(1));
        workspace.load(0, "b");
        await tick();
        expect.soft(toggle(1)).toHaveAttribute("aria-pressed", "true");
        expect.soft(draws(workspace, 0)).toBe(false);

        workspace.openRegistrationView(20, "a", "a");
        await tick();
        const inMoving = () =>
            within(cell(/^Moving/)).getByRole("button", {
                name: "Hide overlays",
            });
        await fireEvent.pointerEnter(cell(/^Moving/));
        expect(inMoving()).toHaveAttribute("aria-pressed", "false");
        await fireEvent.click(inMoving());
        workspace.setViewTarget("moving");
        workspace.loadSelected("b");
        await tick();
        expect.soft(inMoving()).toHaveAttribute("aria-pressed", "true");
    });

    it("is pressed in the registration view's Blend the first time it opens, then keeps the grader's choice when the view opens again", async () => {
        const { workspace } = stage({ a: "colour", b: "colour" }, ["a"]);
        // The bar shows the toggle while its cell is in use, or while it is pressed.
        async function inCell(name: RegExp) {
            await fireEvent.pointerEnter(cell(name));
            return within(cell(name)).getByRole("button", {
                name: "Hide overlays",
            });
        }
        workspace.openRegistrationView(20, "a", "b");
        await tick();
        expect(await inCell(/^Blend · /)).toHaveAttribute(
            "aria-pressed",
            "true",
        );
        expect(draws(workspace, -3)).toBe(false);

        // Unpressed stays unpressed, and pressed again stays pressed.
        await fireEvent.click(await inCell(/^Blend · /));
        workspace.closeRegistrationView();
        await tick();
        workspace.openRegistrationView(20, "a", "b");
        await tick();
        expect(await inCell(/^Blend · /)).toHaveAttribute(
            "aria-pressed",
            "false",
        );
        expect(draws(workspace, -3)).toBe(true);

        await fireEvent.click(await inCell(/^Blend · /));
        workspace.closeRegistrationView();
        await tick();
        workspace.openRegistrationView(20, "a", "b");
        await tick();
        expect(draws(workspace, -3)).toBe(false);
    });

    /** Arms each tool that can place or paint on image a, and counts what it placed. */
    const placing = {
        distance: (workspace: Workspace) => {
            workspace.arm("distance");
            return () => workspace.distanceLinesFor("a").lines.length;
        },
        brush: (workspace: Workspace) => {
            const draw = segmentationIn(workspace, 0);
            workspace.arm("segment");
            return () => draw.mock.calls.length;
        },
        etdrs: (workspace: Workspace) => {
            workspace.arm("etdrs");
            return () => (row2().textContent?.includes("2 of 2") ? 1 : 0);
        },
        "form points": () => {
            armFormPoints("enface2d");
            return () =>
                vi.mocked(pointArming.session!.setPoints).mock.calls.length;
        },
    };

    /** Hides viewport 1's overlays, by the toggle or by holding H. */
    const hiding = {
        "the toggle on": () => fireEvent.click(toggle(1)),
        "H held": () =>
            fireEvent.keyDown(imageIn(viewport(1)), {
                key: "h",
                code: "KeyH",
            }),
    };

    it.each(
        (["distance", "brush", "etdrs", "form points"] as const).flatMap(
            (tool) =>
                (["the toggle on", "H held"] as const).map(
                    (by) => [tool, by] as const,
                ),
        ),
    )("takes %s's click or stroke with %s", async (tool, by) => {
        const { workspace } = stage({ a: "colour" }, ["a"]);
        const placed = placing[tool](workspace);
        await tick();
        await hiding[by]();
        expect(viewerAt(workspace, 0).hideOverlays).toBe(true);
        await drag(imageIn(viewport(1)));
        expect(noteIn(viewport(1))).toBeNull();
        expect(placed()).toBeGreaterThan(0);
    });

    it.each(["distance", "form points"] as const)(
        "takes Del with %s while the toggle is on",
        async (tool) => {
            const { workspace } = stage({ a: "colour" }, ["a"]);
            const here = { x: 20, y: 20 };
            const viewer = viewerAt(workspace, 0);
            viewer.transform = Matrix.identity;
            let left: () => unknown;
            if (tool === "distance") {
                const lines = workspace.distanceLinesFor("a");
                lines.add(new Line({ ...here }, { x: 90, y: 90 }, 0));
                left = () => lines.lines.length;
            } else {
                armFormPoints("enface2d");
                const session = pointArming.session!;
                let points = [here] as never[];
                session.getPoints = () => points;
                session.setPoints = (_, next) => (points = next as never[]);
                left = () => points.length;
            }
            if (tool !== "form points") workspace.arm(tool);
            await tick();
            const el = imageIn(viewport(1));
            const del = { key: "Delete", code: "Delete" };
            await fireEvent.click(toggle(1));
            await hover(el);
            // Form points delete the stepper's point.
            if (tool !== "distance") await fireEvent.keyDown(el, { key: "]" });
            await fireEvent.keyDown(el, del);
            expect(noteIn(viewport(1))).toBeNull();
            expect(left()).toBe(0);
        },
    );
});

describe("one key rule: Del and [ ] press the options bar's Delete and ‹ ›", () => {
    const key = (key: string) =>
        fireEvent.keyDown(imageIn(viewport(1)), { key });

    it("with the Cursor, Del deletes the selected line wherever the pointer is", async () => {
        const { workspace } = stage({ a: "colour" }, ["a"]);
        const lines = workspace.distanceLinesFor("a");
        const line = new Line({ x: 100, y: 300 }, { x: 200, y: 300 }, 0);
        lines.add(line);
        workspace.handleAt(0)!.layers!.selection.select({
            kind: "line",
            line,
            lines,
        });
        await tick();
        await key("Delete");
        expect(lines.lines).toEqual([]);
    });

    it("placing form points, Del deletes the stepper's point, not the one under the pointer", async () => {
        const { workspace } = stage({ a: "colour" }, ["a"]);
        armFormPoints("enface2d");
        const session = pointArming.session!;
        let points = [
            { x: 20, y: 20 },
            { x: 300, y: 300 },
        ] as never[];
        session.getPoints = () => points;
        session.setPoints = (_, next) => (points = next as never[]);
        viewerAt(workspace, 0).transform = Matrix.identity;
        await tick();
        await hover(imageIn(viewport(1)));
        await key("]");
        await key("]");
        await key("Delete");
        expect(points).toEqual([{ x: 20, y: 20 }]);
        expect(workspace.handleAt(0)!.layers!.formPointTool!.current).toBe(
            undefined,
        );
    });

    it.each([
        [
            "the ETDRS circle on an image with no scale",
            (workspace: Workspace) => {
                workspace.arm("circle");
                return () => workspace.circleSize;
            },
        ],
        [
            "Segment with nothing to paint into",
            async (workspace: Workspace) => {
                await armSegment(workspace);
                return () => workspace.paint.size2D;
            },
        ],
        [
            "form points on the wrong kind of image",
            (workspace: Workspace) => {
                armFormPoints("volume");
                pointArming.session!.getPoints = () => [{ x: 1, y: 1 }];
                return () =>
                    workspace.handleAt(0)!.layers!.formPointTool?.current;
            },
        ],
    ])(
        "[ and ] do nothing with %s, as the bar has no ‹ › or size that works there",
        async (_, arm) => {
            // An image with no scale, so the circle can't act.
            const { workspace } = stage({ a: "colour" }, ["a"], {
                resolution: { x: 0, y: 0, z: 0 },
            });
            const value = await arm(workspace);
            await tick();
            const before = value();
            await key("]");
            await key("]");
            await key("[");
            expect(value()).toBe(before);
            expect(workspace.warning).not.toBeNull();
        },
    );
});

describe("a blend that can't draw", () => {
    const spots = [
        { x: 0, y: 0 },
        { x: 50, y: 0 },
        { x: 0, y: 50 },
    ];
    /** Registration 12 with this many pairs between the images. */
    function register(pairs: number) {
        const points = spots.slice(0, pairs);
        formAnnotations.set(12, {
            id: 12,
            form_schema_id: 4,
            form_data: { a: points, b: points },
        } as never);
    }
    const missing = (pairs: string) =>
        `Blend off: Registration [12] has ${pairs}, it needs 3. Add one in Registration (R).`;
    const SHADER = "Blend off: couldn't blend these images";

    /** Viewport 2 shows image a, in Overlay with b through registration 12. */
    async function blended() {
        formSchemasByName.set(
            BUILTIN_VIEWER_FORM_SCHEMA_NAMES.POINTSET_REGISTRATION,
            { id: 4 } as never,
        );
        register(3);
        const { workspace, context } = stage({ a: "colour", b: "colour" }, [
            "b",
            "a",
        ]);
        const { images } = context.get("viewerWindowContext") as {
            images: Map<string, AbstractImage>;
        };
        // A stored registration names an image by its ID, as its viewer does.
        for (const [id, image] of images) Object.assign(image.instance, { id });
        const { blend } = workspace.handleAt(1)!.layers!;
        const announced = announcements(
            document.querySelector<HTMLElement>("[aria-live=polite].sr-only")!,
        );
        blend.setMode("overlay");
        await tick();
        const close = () =>
            fireEvent.click(
                within(failureIn(viewport(2))!).getByRole("button", {
                    name: "Close",
                }),
            );
        return { workspace, blend, announced, close };
    }
    const settle = () => vi.advanceTimersByTimeAsync(0);

    it("says why in a note that stays until the cause is fixed, announced once with its viewport", async () => {
        vi.useFakeTimers();
        const { blend, announced } = await blended();
        expect(failureIn(viewport(2))).toBeNull();
        register(2);
        await vi.advanceTimersByTimeAsync(10_000);
        const note = failureIn(viewport(2))!;
        expect(note).toHaveTextContent(missing("2 pairs"));
        expect(
            note.closest("[aria-live], [role=status], [role=alert]"),
        ).toBeNull();
        expect(viewport(2)).not.toHaveTextContent("Place 1 more pair");
        expect(failureIn(viewport(1))).toBeNull();
        expect(announced).toEqual([`Viewport 2: ${missing("2 pairs")}`]);
        register(3);
        await settle();
        expect(failureIn(viewport(2))).toBeNull();
        expect(blend.mode).toBe("overlay");
    });

    it("Close hides the note until its text changes, or the cause clears and starts again", async () => {
        const { close } = await blended();
        register(2);
        await tick();
        await close();
        expect(failureIn(viewport(2))).toBeNull();
        expect(imageIn(viewport(2))).toHaveFocus();
        register(1);
        await tick();
        expect(failureIn(viewport(2))).toHaveTextContent(missing("1 pair"));
        await close();
        register(3);
        await tick();
        register(1);
        await tick();
        expect(failureIn(viewport(2))).toHaveTextContent(missing("1 pair"));
    });

    it("a shader failure keeps the mode and isn't tried again by itself or by Close; another mode tries once, and its failure shows again", async () => {
        blendShader.fails = true;
        const { blend, announced, close } = await blended();
        expect(failureIn(viewport(2))).toHaveTextContent(SHADER);
        expect(blend.mode).toBe("overlay");
        await close();
        register(3);
        await tick();
        expect(failureIn(viewport(2))).toBeNull();
        expect(blendShader.tries).toBe(1);
        blend.setMode("checker");
        await tick();
        expect(blendShader.tries).toBe(2);
        expect(failureIn(viewport(2))).toHaveTextContent(SHADER);
        await waitFor(() =>
            expect(announced).toEqual([
                `Viewport 2: ${SHADER}`,
                `Viewport 2: ${SHADER}`,
            ]),
        );
    });

    it("isn't said while the blend is hidden, only once its eye opens", async () => {
        vi.useFakeTimers();
        const { blend, announced } = await blended();
        blend.hidden = true;
        register(2);
        await settle();
        expect(failureIn(viewport(2))).toBeNull();
        expect(announced).toEqual([]);
        blend.hidden = false;
        await settle();
        expect(announced).toEqual([`Viewport 2: ${missing("2 pairs")}`]);
        expect(failureIn(viewport(2))).toHaveTextContent(missing("2 pairs"));
    });

    it("a closed note stays closed, and isn't said again, when the blend is hidden and shown", async () => {
        const { blend, announced, close } = await blended();
        register(2);
        await tick();
        await close();
        blend.hidden = true;
        await tick();
        blend.hidden = false;
        await tick();
        await tick();
        expect(failureIn(viewport(2))).toBeNull();
        expect(announced).toEqual([`Viewport 2: ${missing("2 pairs")}`]);
    });

    it("with no image picked, as no registration has 3 pairs, says no registration lines the images up", async () => {
        const { workspace } = await blended();
        register(2);
        const { blend } = workspace.handleAt(0)!.layers!;
        blend.setMode("overlay");
        await tick();
        expect(viewport(1)).toHaveTextContent(
            "No registration lines these images up",
        );
        expect(failureIn(viewport(1))).toBeNull();
    });
});

describe("Page Up and Page Down", () => {
    /** Viewport 1 shows image b, the second of three a year apart, in a series; viewport 2 shows c. */
    async function series() {
        linked.all = true;
        const { workspace, context } = stage(
            { a: "colour", b: "colour", c: "colour" },
            ["b", "c"],
        );
        const { images } = context.get("viewerWindowContext") as {
            images: Map<string, AbstractImage>;
        };
        for (const [i, image] of [...images.values()].entries())
            Object.assign(image.instance, {
                study: { id: i, date: `202${i}-03-12` },
            });
        const { blend } = workspace.handleAt(0)!.layers!;
        blend.setMode("series");
        await tick();
        const press = (key: "PageUp" | "PageDown", shiftKey = false) =>
            fireEvent.keyDown(document.activeElement!, { key, shiftKey });
        const inGrid = () => workspace.slots.map((slot) => slot.imageId);
        return { workspace, blend, press, inGrid };
    }

    it("go to the next and previous image of a series after a press on the image, and stop at its ends", async () => {
        const { blend, press, inGrid } = await series();
        await drag(imageIn(viewport(1)));
        imageIn(viewport(1)).focus();
        await press("PageDown");
        expect(blend.showing?.image_id).toBe("c");
        await press("PageDown");
        expect(blend.showing?.image_id).toBe("c");
        await press("PageUp");
        await press("PageUp");
        expect(blend.showing?.image_id).toBe("a");
        await press("PageUp");
        expect(blend.showing?.image_id).toBe("a");
        expect(inGrid()).toEqual(["b", "c"]);
        expect(imageIn(viewport(1))).toHaveFocus();
    });

    it("walk the series from the view bar's own controls and from the title bar", async () => {
        const { blend, press } = await series();
        within(viewport(1)).getByRole("slider", { name: "Position" }).focus();
        await press("PageUp");
        expect(blend.showing?.image_id).toBe("a");
        within(viewport(1)).getByRole("button", { name: "Maximise" }).focus();
        await press("PageDown");
        expect(blend.showing?.image_id).toBe("b");
    });

    it("do nothing while the series is hidden or can't draw", async () => {
        const { blend, press, inGrid } = await series();
        imageIn(viewport(1)).focus();
        blend.hidden = true;
        await press("PageDown");
        expect(inGrid()).toEqual(["b", "c"]);
        blend.hidden = false;
        expect(blend.showing?.image_id).toBe("b");
        blend.toggleTick("a");
        blend.toggleTick("c");
        await press("PageDown");
        expect(inGrid()).toEqual(["b", "c"]);
    });

    it("page the grid without a series, and in another viewport", async () => {
        const { blend, press, inGrid } = await series();
        imageIn(viewport(2)).focus();
        await press("PageUp");
        expect(inGrid()).toEqual(["b", "b"]);
        blend.setMode("off");
        imageIn(viewport(1)).focus();
        await press("PageUp");
        expect(inGrid()).toEqual(["a", "b"]);
    });
});
