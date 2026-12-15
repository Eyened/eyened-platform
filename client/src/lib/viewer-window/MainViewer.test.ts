import { fireEvent, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { pointArming } from "$lib/forms/pointArming.svelte";
import { BlendStyles } from "$lib/layers/blendStyles";
import { PointsetState } from "$lib/layers/pointsets";
import { viewerOf } from "$lib/viewer/testViewer";
import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
import { Workspace } from "$lib/workspace/workspace.svelte";
import MainViewer from "./MainViewer.svelte";

vi.mock("$lib/webgl/imageRenderer", () => ({ BaseImageRenderer: class {} }));
vi.mock("cornerstone-wado-image-loader", () => ({
    external: {},
    configure: vi.fn(),
}));
vi.mock("cornerstone-core", () => ({}));
vi.mock("dicom-parser", () => ({}));

/** A viewport with the real MainViewer on a synthetic colour image; `over` changes the image. */
function renderViewport(over: object = {}) {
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
        },
        addViewer: (v: ViewerContext) => {
            viewer = v;
            return () => {};
        },
    } as Record<string, unknown>;
    win.pointsets = new PointsetState();
    win.blendStyles = new BlendStyles();
    const { container } = render(MainViewer, {
        props: { image },
        context: new Map<string, unknown>([
            ["viewerWindowContext", win],
            ["workspace", workspace],
            ["globalContext", { user: { id: 5 }, canEdit: () => true }],
            ["viewportPosition", () => 0],
        ]),
    });
    return {
        workspace,
        viewer,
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
