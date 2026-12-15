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
import { formSchemasByName, segmentations } from "$lib/data/stores.svelte";
import { pointArming } from "$lib/forms/pointArming.svelte";
import { BlendStyles } from "$lib/layers/blendStyles";
import { Line } from "$lib/layers/distanceLines.svelte";
import { PointsetState } from "$lib/layers/pointsets";
import { reg } from "$lib/layers/testContexts";
import { Matrix } from "$lib/matrix";
import { viewerOf, type ImageKind } from "$lib/viewer/testViewer";
import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
import type { AbstractImage } from "$lib/webgl/abstractImage";
import { entry, NO_URL } from "$lib/workspace/testUtils";
import ThumbnailStrip from "$lib/workspace/ThumbnailStrip.svelte";
import ToolOptionsBar from "$lib/workspace/tools/ToolOptionsBar.svelte";
import ViewportGrid from "$lib/workspace/ViewportGrid.svelte";
import { Workspace } from "$lib/workspace/workspace.svelte";
import MainViewer from "./MainViewer.svelte";
import StripViewer from "./StripViewer.svelte";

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

const NO_SEGMENTATION = "Select a segmentation to draw";
const IN_VIEW = "Not available in the registration view";

/** A 2D context whose every method does nothing. */
const fake2d = new Proxy(
    {},
    { get: () => () => ({ a: 1, width: 0 }), set: () => true },
);

/**
 * The options bar over a row of real viewers on synthetic images.
 * `images` gives each open image's kind; `shown` the image each viewport shows; `over` changes every image.
 */
function stage(
    images: Record<string, ImageKind>,
    shown: string[],
    over: object = {},
) {
    const workspace = new Workspace();
    const loaded = new SvelteMap<string, AbstractImage>();
    for (const [id, kind] of Object.entries(images)) {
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
        Object.assign(image.instance, {
            id: `inst-${id}`,
            patient: { id: 1 },
            study: { id: 2, date: "2024-03-12" },
            laterality: "R",
            modality: "ColorFundus",
        });
        loaded.set(id, image);
    }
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
                pointsets: new PointsetState(),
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
    return { workspace, context };
}

const cell = (name: RegExp) => screen.getByRole("group", { name });
const viewport = (n: number) => cell(new RegExp(`^Viewport ${n}:`));
const imageIn = (frame: HTMLElement) =>
    frame.querySelector<HTMLElement>(".viewer")!;
/** The refusal's note in a viewport, or null. */
const noteIn = (frame: HTMLElement) =>
    frame.querySelector<HTMLElement>("[data-slot=refusal-note]");
/** Row 2's live region. */
const row2 = () =>
    document.querySelector<HTMLElement>(
        "[data-slot=tool-options] [role=status]",
    )!;

const viewerAt = (workspace: Workspace, position: number): ViewerContext =>
    workspace.handleAt(position)!.layers!.viewerContext;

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

/** Selects an editable segmentation in a viewport and returns a spy on its strokes. */
function segmentationIn(workspace: Workspace, position: number) {
    const { segmentationContext } =
        workspace.handleAt(position)!.layers!.mainViewerContext;
    segmentations.set(7, { id: 7 } as never);
    segmentationContext.segmentationItem = {
        segmentation: {
            id: 7,
            annotation_type: "grader_segmentation",
            data_representation: "Binary",
            feature: { id: 1, name: "Drusen", subfeatures: [] },
            image_projection_matrix: null,
        },
        savedScanIndices: [],
    } as never;
    vi.spyOn(segmentationContext, "getCtx").mockReturnValue(fake2d as never);
    return vi.spyOn(segmentationContext, "draw").mockResolvedValue();
}

/** Arms a form's point field that goes on this kind of image. */
function armFormPoints(coordinateSpace: "volume" | "enface2d") {
    pointArming.session = {
        key: "form:1:lesions",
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
    formSchemasByName.clear();
    segmentations.clear();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    localStorage.clear();
});

describe("a refused click or stroke", () => {
    it("selects its viewport and says why in a note there for about 4 s, and on row 2 after that", async () => {
        const { workspace } = stage({ a: "colour", b: "colour" }, ["a", "b"]);
        workspace.arm("brush");
        await tick();
        vi.useFakeTimers();
        await drag(imageIn(viewport(2)));
        expect(noteIn(viewport(2))).toHaveTextContent(NO_SEGMENTATION);
        expect(noteIn(viewport(1))).toBeNull();
        expect(workspace.selected).toBe(1);
        // A second refusal starts the 4 s again.
        await vi.advanceTimersByTimeAsync(3000);
        await drag(imageIn(viewport(2)));
        await vi.advanceTimersByTimeAsync(3000);
        expect(noteIn(viewport(2))).toHaveTextContent(NO_SEGMENTATION);
        await vi.advanceTimersByTimeAsync(1500);
        expect(noteIn(viewport(2))).toBeNull();
        expect(row2()).toHaveTextContent(NO_SEGMENTATION);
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
        workspace.arm("brush");
        await tick();
        const el = imageIn(viewport(1));
        await drag(el);
        await hover(el);
        await tick();
        const note = noteIn(viewport(1))!;
        expect(note).toHaveAttribute("aria-hidden", "true");
        expect(note.closest("[role=status], [aria-live]")).toBeNull();
        expect(note.querySelector("button")).toBeNull();
        expect(announced).toEqual([NO_SEGMENTATION]);
        observer.disconnect();
    });

    it("loses its note at once when a target is picked or another tool is armed, and it doesn't come back", async () => {
        const { workspace } = stage({ a: "colour" }, ["a"]);
        workspace.arm("brush");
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
        workspace.arm("polygon");
        await tick();
        expect(noteIn(viewport(1))).toBeNull();
    });

    it("is also the keyboard cursor's Space, and a held Space with the pointer over the image", async () => {
        const { workspace } = stage({ a: "colour", b: "colour" }, ["a", "b"]);
        workspace.arm("brush");
        await tick();
        const space = { key: " ", code: "Space" };
        const first = imageIn(viewport(1));
        // Without the pointer over it, Space does nothing here.
        await fireEvent.keyDown(first, space);
        expect(noteIn(viewport(1))).toBeNull();
        await hover(first);
        await fireEvent.keyDown(first, space);
        expect(noteIn(viewport(1))).toHaveTextContent(NO_SEGMENTATION);

        const second = imageIn(viewport(2));
        await fireEvent.keyDown(second, { key: "Enter", code: "Enter" });
        expect(noteIn(viewport(2))).toBeNull();
        await fireEvent.keyDown(second, space);
        expect(noteIn(viewport(2))).toHaveTextContent(NO_SEGMENTATION);
    });

    it("leaves Shift+drag, the right button and a held Space of a tool that has no use for it alone", async () => {
        const { workspace } = stage({ a: "colour" }, ["a"]);
        workspace.arm("point");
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
            "Select a registration to add points",
        );
    });

    it("still pans when Shift goes down during the drag", async () => {
        const { workspace } = stage({ a: "colour" }, ["a"]);
        workspace.arm("brush");
        await tick();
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

        workspace.arm("brush");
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

describe("a form's point field that can place here", () => {
    it("is the one tool that acts: the tool armed under it draws, paints and places nothing", async () => {
        const { workspace } = stage({ a: "colour" }, ["a"]);
        const el = imageIn(viewport(1));
        const grid = {
            id: 9,
            image_id: "inst-a",
            creator: { id: 5 },
            form_data: {},
        };
        formAnnotations.set(9, grid as never);
        const { selection, distance } = workspace.handleAt(0)!.layers!;

        workspace.arm("distance");
        armFormPoints("enface2d");
        await tick();
        await drag(el);
        expect.soft(distance.lines).toHaveLength(0);

        const draw = segmentationIn(workspace, 0);
        workspace.arm("brush");
        armFormPoints("enface2d");
        await tick();
        await drag(el);
        expect.soft(draw).not.toHaveBeenCalled();

        selection.select({ kind: "grid", id: 9 });
        workspace.arm("etdrs");
        armFormPoints("enface2d");
        await tick();
        await drag(el);
        expect.soft(formAnnotations.get(9)!.form_data).toEqual({});

        // Once the form lets go of the clicks, the armed tool takes them again.
        pointArming.session = null;
        await tick();
        await drag(el);
        expect(formAnnotations.get(9)!.form_data).toHaveProperty("fovea");
    });
});

describe("the pointer over an image", () => {
    /** The pointer's look in a viewport after a repaint. */
    function pointer(workspace: Workspace, position: number) {
        flushSync();
        const viewer = viewerAt(workspace, position);
        // jsdom has no layout, so a measured viewer would skip the repaint.
        viewer.measure = null;
        viewer.repaint();
        return viewer.canvas2D.style.cursor;
    }

    it("is not-allowed only where the armed tool can't act, overlays hidden or not", () => {
        const { workspace } = stage({ a: "colour", b: "colour" }, ["a", "b"]);
        segmentationIn(workspace, 0);
        workspace.arm("brush");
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
        workspace.arm("point");
        armFormPoints("enface2d");
        expect(pointer(workspace, 0)).not.toBe("not-allowed");
        expect(pointer(workspace, 1)).toBe("not-allowed");
        // Over a Brush that could paint, whose outline hides the pointer.
        segmentationIn(workspace, 0);
        workspace.arm("brush");
        armFormPoints("volume");
        expect(pointer(workspace, 0)).toBe("not-allowed");
    });

    it("stays normal where a region box waits, in the Blend cell and on a strip tile", async () => {
        const { workspace, context } = stage({ a: "colour", b: "colour" }, [
            "a",
        ]);
        workspace.arm("brush");
        const { segmentationContext } =
            workspace.handleAt(0)!.layers!.mainViewerContext;
        segmentationContext.regionToolActive = true;
        expect(pointer(workspace, 0)).not.toBe("not-allowed");
        expect(row2()).toHaveTextContent(
            "Drag a box on the image · Esc cancels",
        );
        segmentationContext.regionToolActive = false;

        // A pointset that isn't there: Fixed and Moving refuse it, Blend takes no tool.
        workspace.openRegistrationView(20, "a", "b");
        expect(pointer(workspace, -1)).toBe("not-allowed");
        expect(pointer(workspace, -3)).not.toBe("not-allowed");
        await drag(imageIn(cell(/^Blend/)));
        expect(noteIn(cell(/^Blend/))).toBeNull();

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

describe("row 2 while the pointer is over another viewport", () => {
    it("says that viewport shows another image, and goes back when the pointer leaves", async () => {
        const { workspace } = stage({ a: "colour", b: "colour" }, ["a", "b"]);
        segmentationIn(workspace, 0);
        workspace.arm("brush");
        await tick();
        expect(row2()).toBeEmptyDOMElement();
        await hover(imageIn(viewport(2)));
        expect(row2()).toHaveTextContent("Viewport 2 shows another image");
        await leave(imageIn(viewport(2)));
        expect(row2()).toBeEmptyDOMElement();
        // A press there selects it, so its own reason takes over.
        await hover(imageIn(viewport(2)));
        await drag(imageIn(viewport(2)));
        expect(row2()).toHaveTextContent(NO_SEGMENTATION);
        expect(noteIn(viewport(2))).toHaveTextContent(NO_SEGMENTATION);
    });

    it("gives that viewport's own reason when it shows the same image", async () => {
        const { workspace } = stage({ a: "colour" }, ["a", "a"]);
        segmentationIn(workspace, 0);
        workspace.arm("brush");
        await hover(imageIn(viewport(2)));
        expect(row2()).toHaveTextContent(NO_SEGMENTATION);
    });

    it("keeps the selected viewport's reason when that one can't act either", async () => {
        const { workspace } = stage({ a: "bscan", b: "colour" }, ["a", "b"]);
        workspace.arm("point");
        await hover(imageIn(viewport(2)));
        expect(row2()).toHaveTextContent(
            "Registration points go on a fundus or en-face image. Select one.",
        );
    });
});

describe("the key of a tool greyed out in the registration view", () => {
    /** The view on images a and b, with a pointset of this grader's, so Point can act. */
    async function inView() {
        formAnnotations.set(20, {
            id: 20,
            creator: { id: 5 },
            form_data: {},
        } as never);
        const s = stage({ a: "colour", b: "colour" }, ["a"]);
        s.workspace.openRegistrationView(20, "a", "b");
        await tick();
        expect(row2()).toBeEmptyDOMElement();
        return s;
    }

    it("arms nothing and says why in the viewport it was pressed in, and on row 2 until the next action", async () => {
        const { workspace } = await inView();
        const moving = cell(/^Moving/);
        imageIn(moving).focus();
        await fireEvent.keyDown(imageIn(moving), { key: "b", code: "KeyB" });
        expect(workspace.armedTool).toBe("point");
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
        expect(row2()).toBeEmptyDOMElement();

        await fireEvent.keyDown(imageIn(moving), { key: "d", code: "KeyD" });
        expect(row2()).toHaveTextContent(IN_VIEW);
        await fireEvent.pointerDown(document.body);
        expect(row2()).toBeEmptyDOMElement();

        await fireEvent.keyDown(imageIn(moving), { key: "d", code: "KeyD" });
        workspace.setViewTarget("fixed");
        await tick();
        expect(row2()).toBeEmptyDOMElement();

        await fireEvent.keyDown(imageIn(moving), { key: "d", code: "KeyD" });
        workspace.arm("cursor");
        await tick();
        expect(row2()).toBeEmptyDOMElement();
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
        const blend = () => cell(/^Blend/);
        expect(shown(blend())).toEqual(["field"]);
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
        await waitFor(() => expect(shown(blend())).toEqual(["field"]));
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

    /** Arms each tool that can place or paint on image a, and counts what it placed. */
    const placing = {
        distance: (workspace: Workspace) => {
            workspace.arm("distance");
            return () => workspace.distanceLinesFor("a").lines.length;
        },
        brush: (workspace: Workspace) => {
            const draw = segmentationIn(workspace, 0);
            workspace.arm("brush");
            return () => draw.mock.calls.length;
        },
        etdrs: (workspace: Workspace) => {
            formAnnotations.set(9, {
                id: 9,
                image_id: "inst-a",
                creator: { id: 5 },
                form_data: {},
            } as never);
            workspace
                .handleAt(0)!
                .layers!.selection.select({ kind: "grid", id: 9 });
            workspace.arm("etdrs");
            return () =>
                Object.keys(formAnnotations.get(9)!.form_data as object).length;
        },
        "form points": () => {
            armFormPoints("enface2d");
            return () =>
                vi.mocked(pointArming.session!.setPoints).mock.calls.length;
        },
    };

    it.each([
        ["distance", "measure"],
        ["brush", "paint"],
        ["etdrs", "place a grid"],
        ["form points", "place points"],
    ] as const)(
        "refuses %s's click or stroke while it is on, not while H is held",
        async (tool, todo) => {
            const { workspace } = stage({ a: "colour" }, ["a"]);
            const placed = placing[tool](workspace);
            await tick();
            const el = imageIn(viewport(1));
            const reason = `Overlays are hidden in viewport 1. Show them to ${todo}`;
            await fireEvent.click(toggle(1));
            await drag(el);
            expect.soft(placed()).toBe(0);
            expect.soft(noteIn(viewport(1))?.textContent).toContain(reason);
            expect.soft(row2()).toHaveTextContent(reason);

            await fireEvent.click(toggle(1));
            await fireEvent.keyDown(el, { key: "h", code: "KeyH" });
            await drag(el);
            expect(noteIn(viewport(1))).toBeNull();
            expect(placed()).toBeGreaterThan(0);
        },
    );

    it.each([
        ["distance", "measure"],
        ["etdrs", "place a grid"],
        ["point", "place points"],
        ["form points", "place points"],
    ] as const)(
        "refuses Del over an object with %s while it is on, not while H is held",
        async (tool, todo) => {
            const { workspace } = stage({ a: "colour" }, ["a"]);
            const here = { x: 20, y: 20 };
            const viewer = viewerAt(workspace, 0);
            viewer.transform = Matrix.identity;
            const { selection } = workspace.handleAt(0)!.layers!;
            let left: () => unknown;
            if (tool === "distance") {
                const lines = workspace.distanceLinesFor("a");
                lines.add(new Line({ ...here }, { x: 90, y: 90 }, 0));
                left = () => lines.lines.length;
            } else if (tool === "etdrs") {
                formAnnotations.set(9, {
                    id: 9,
                    image_id: "inst-a",
                    creator: { id: 5 },
                    form_data: { fovea: here },
                } as never);
                selection.select({ kind: "grid", id: 9 });
                left = () =>
                    Object.keys(formAnnotations.get(9)!.form_data as object)
                        .length;
            } else if (tool === "point") {
                const name =
                    BUILTIN_VIEWER_FORM_SCHEMA_NAMES.POINTSET_REGISTRATION;
                formSchemasByName.set(name, {
                    id: 4,
                    name,
                    schema: {},
                } as never);
                reg(20, 5, { "inst-a": [here] });
                selection.select({ kind: "pointset", id: 20 });
                left = () =>
                    (
                        formAnnotations.get(20)!.form_data as Record<
                            string,
                            unknown[]
                        >
                    )["inst-a"]?.length ?? 0;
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
            const reason = `Overlays are hidden in viewport 1. Show them to ${todo}`;
            await fireEvent.click(toggle(1));
            // The pointer is elsewhere, so Del has nothing to say.
            await fireEvent.keyDown(el, del);
            expect.soft(noteIn(viewport(1))).toBeNull();
            await hover(el);
            await fireEvent.keyDown(el, del);
            expect.soft(left()).toBe(1);
            expect.soft(noteIn(viewport(1))?.textContent).toContain(reason);
            expect.soft(row2()).toHaveTextContent(reason);

            await fireEvent.click(toggle(1));
            await fireEvent.keyDown(el, { key: "h", code: "KeyH" });
            await fireEvent.keyDown(el, del);
            expect(noteIn(viewport(1))).toBeNull();
            expect(left()).toBe(0);
        },
    );

    it("refuses a waiting region box's drag", async () => {
        const { workspace } = stage({ a: "colour" }, ["a"]);
        workspace.handleAt(
            0,
        )!.layers!.mainViewerContext.segmentationContext.regionToolActive =
            true;
        await fireEvent.click(toggle(1));
        await drag(imageIn(viewport(1)));
        expect(noteIn(viewport(1))).toHaveTextContent(
            "Overlays are hidden in viewport 1. Show them to paint",
        );
    });

    it("leaves the Cursor, Zoom and Cross-hair, and every tool in other viewports, working", async () => {
        const { workspace, context } = stage({ a: "colour", b: "colour" }, [
            "a",
            "b",
        ]);
        await fireEvent.click(toggle(1));
        const viewer = viewerAt(workspace, 0);
        const el = imageIn(viewport(1));
        const left = () => viewer.imageToViewerCoordinates({ x: 0, y: 0 }).x;
        const before = left();
        await drag(el);
        expect(left() - before).toBeCloseTo(40);

        workspace.arm("zoom");
        await tick();
        const scale = viewer.transform.scale;
        await fireEvent.pointerDown(el, { clientX: 20, clientY: 20 });
        await fireEvent.pointerMove(el, { clientX: 20, clientY: 60 });
        await fireEvent.pointerUp(el, { clientX: 20, clientY: 60 });
        expect(viewer.transform.scale).toBeGreaterThan(scale);

        workspace.arm("crosshair");
        await tick();
        const { registration } = context.get("viewerWindowContext") as {
            registration: { setPosition: ReturnType<typeof vi.fn> };
        };
        registration.setPosition.mockClear();
        await fireEvent.pointerDown(el, { clientX: 20, clientY: 20 });
        expect(registration.setPosition).toHaveBeenCalled();
        await fireEvent.pointerUp(el, { clientX: 20, clientY: 20 });
        expect(noteIn(viewport(1))).toBeNull();

        workspace.arm("distance");
        await tick();
        await drag(imageIn(viewport(2)));
        expect(noteIn(viewport(2))).toBeNull();
        expect(workspace.distanceLinesFor("b").lines).toHaveLength(1);
    });

    it("is the reason row 2 gives while the pointer is over that viewport", async () => {
        const { workspace } = stage({ a: "colour", b: "colour" }, ["a", "b"]);
        await fireEvent.pointerEnter(viewport(2));
        await fireEvent.click(toggle(2));
        workspace.select(0);
        workspace.arm("distance");
        await hover(imageIn(viewport(2)));
        expect(row2()).toHaveTextContent(
            "Overlays are hidden in viewport 2. Show them to measure",
        );
    });

    it("names Fixed or Moving in the registration view, which have no number", async () => {
        const { workspace } = stage({ a: "colour", b: "colour" }, ["a"]);
        workspace.openRegistrationView(20, "a", "b");
        await tick();
        const moving = cell(/^Moving/);
        await fireEvent.pointerEnter(moving);
        await fireEvent.click(
            within(moving).getByRole("button", { name: "Hide overlays" }),
        );
        await drag(imageIn(moving));
        expect(noteIn(moving)).toHaveTextContent(
            "Overlays are hidden in Moving. Show them to place points",
        );
    });
});
