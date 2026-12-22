import { fireEvent, render } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("$lib/webgl/imageRenderer", () => ({ BaseImageRenderer: class {} }));
vi.mock("cornerstone-wado-image-loader", () => ({
    external: {},
    configure: vi.fn(),
}));
vi.mock("cornerstone-core", () => ({}));
vi.mock("dicom-parser", () => ({}));

import { DistanceLines, Line } from "$lib/layers/distanceLines.svelte";
import { LayerSelection } from "$lib/layers/layerSelection.svelte";
import { viewerOf } from "$lib/viewer/testViewer";
import type { ViewerEvent } from "$lib/viewer/viewer-utils";
import Viewer from "$lib/viewer/Viewer.svelte";
import { workspaceContext } from "../testUtils";
import { readPaint } from "../workspacePrefs";
import { Workspace } from "../workspace.svelte";
import { Keymap } from "./keymap";
import { hiddenTools } from "./registry";
import ToolOptionsBar from "./ToolOptionsBar.svelte";

type ViewerCtx = ReturnType<typeof viewerOf>;

function press(
    viewer: ViewerCtx,
    init: Partial<KeyboardEvent>,
    type: "keydown" | "keyup" = "keydown",
): void {
    new Keymap()[type]({
        event: {
            key: "",
            code: "",
            repeat: false,
            ctrlKey: false,
            metaKey: false,
            altKey: false,
            shiftKey: false,
            preventDefault: () => {},
            ...init,
        },
        viewerContext: viewer,
    } as unknown as ViewerEvent<KeyboardEvent>);
}

function attachSelected(
    workspace: Workspace,
    viewer: ViewerCtx,
    isDrawing = false,
    regionToolActive = false,
    representation = "Binary",
) {
    const segmentationContext = { isDrawing, regionToolActive };
    workspace.attachViewport(0, {
        zoomPercent: 100,
        zoomBy: vi.fn(),
        reset: vi.fn(),
        layers: {
            viewerContext: viewer,
            mainViewerContext: { segmentationContext },
            distance: new DistanceLines(),
            selection: new LayerSelection(),
            scale: { x: 11.2, y: 11.2 },
            gridDraft: { step: 1 },
            drawTarget: { representation, reason: null },
        } as never,
    });
}

/** The options bar, whose ‹ › and size `[` `]` press. */
const renderBar = (workspace: Workspace) =>
    render(ToolOptionsBar, { context: workspaceContext(workspace) });

const ENHANCE_ONLY = "Enhance works on probability segmentations only";
const armed = (workspace: Workspace) => [workspace.armedTool, workspace.method];

/** Records three changes to the viewer's image, so each press has one to take back. */
function changed({ image }: ViewerCtx) {
    const step = { undo: vi.fn(), redo: vi.fn() };
    for (let i = 0; i < 3; i++) image.history.record(step);
    return step;
}

describe("Keymap", () => {
    afterEach(() => localStorage.clear());

    it("V arms the Cursor, and so does the armed tool's key again", () => {
        const workspace = new Workspace();
        const viewer = viewerOf("colour", { workspace });
        press(viewer, { key: "b", code: "KeyB" });
        expect(workspace.armedTool).toBe("segment");
        press(viewer, { key: "b", code: "KeyB" });
        expect(workspace.armedTool).toBe("cursor");
        press(viewer, { key: "z", code: "KeyZ" });
        press(viewer, { key: "v", code: "KeyV" });
        expect(workspace.armedTool).toBe("cursor");
    });

    it("a letter that opens the Paint into list isn't typed into it", () => {
        const workspace = new Workspace();
        const viewer = viewerOf("colour", { workspace });
        attachSelected(workspace, viewer);
        Object.assign(workspace.handleAt(0)!.layers!.drawTarget, {
            name: null,
        });
        const preventDefault = vi.fn();
        press(viewer, { key: "s", code: "KeyS", preventDefault });
        expect(workspace.paintInto).not.toBeNull();
        expect(preventDefault).toHaveBeenCalled();
    });

    it("arms a tool by its letter only while a viewport has focus, not while typing in a field", async () => {
        const workspace = new Workspace();
        workspace.arm("segment");
        const viewerContext = viewerOf("colour", { workspace });
        const { container } = render(Viewer, {
            context: new Map<string, unknown>([
                ["viewerContext", viewerContext],
                ["viewerWindowContext", { addViewer: () => () => {} }],
            ]),
        });
        const field = document.body.appendChild(
            document.createElement("input"),
        );
        field.focus();
        await fireEvent.keyDown(field, { key: "v", code: "KeyV" });
        expect(workspace.armedTool).toBe("segment");
        field.remove();
        const viewport = container.querySelector<HTMLElement>(".viewer")!;
        viewport.focus();
        await fireEvent.keyDown(viewport, { key: "v", code: "KeyV" });
        expect(workspace.armedTool).toBe("cursor");
    });

    it("ignores letters with Ctrl, Meta or Alt, matches either case, and T arms nothing", () => {
        const workspace = new Workspace();
        const viewer = viewerOf("colour", { workspace });
        press(viewer, { key: "z", ctrlKey: true });
        press(viewer, { key: "d", metaKey: true });
        press(viewer, { key: "j", altKey: true });
        press(viewer, { key: "t" });
        expect(workspace.armedTool).toBe("cursor");
        press(viewer, { key: "J" });
        expect(workspace.armedTool).toBe("crosshair");
    });

    it("picks render presets by the digit's physical key, and skips a mode the image lacks", () => {
        const colour = viewerOf("colour");
        press(colour, { key: "é", code: "Digit2" });
        expect(colour.renderMode).toBe("Contrast enhanced");
        press(colour, { key: "à", code: "Digit0" });
        expect(colour.renderMode).toBe("Blue");
        press(colour, { key: "&", code: "Digit1" });
        expect(colour.renderMode).toBe("Original");
        const grey = viewerOf("grey");
        press(grey, { key: "2", code: "Digit2" });
        expect(grey.renderMode).toBe("Original");
        press(grey, { key: "4", code: "Digit4" });
        expect(grey.renderMode).toBe("CLAHE");
    });

    it("hides overlays while H is held; Space no longer does", () => {
        const viewer = viewerOf("colour");
        press(viewer, { key: " ", code: "Space" });
        expect(viewer.hideOverlays).toBe(false);
        press(viewer, { key: "h", code: "KeyH" });
        expect(viewer.hideOverlays).toBe(true);
        expect(viewer.renderMode).toBe("Original");
        press(viewer, { key: "h", code: "KeyH" }, "keyup");
        expect(viewer.hideOverlays).toBe(false);
    });

    it("shows overlays again when the viewport loses focus while H is held", async () => {
        const workspace = new Workspace();
        const viewerContext = viewerOf("colour", { workspace });
        const { container } = render(Viewer, {
            context: new Map<string, unknown>([
                ["viewerContext", viewerContext],
                ["viewerWindowContext", { addViewer: () => () => {} }],
            ]),
        });
        const viewport = container.querySelector<HTMLElement>(".viewer")!;
        viewport.focus();
        await fireEvent.keyDown(viewport, { key: "h", code: "KeyH" });
        expect(viewerContext.hideOverlays).toBe(true);
        await fireEvent.blur(viewport);
        expect(viewerContext.hideOverlays).toBe(false);
    });

    it("Esc on a strip tile takes back the window's last step and leaves the view and the lines", () => {
        const workspace = new Workspace();
        const tile = viewerOf("colour", {
            workspace,
            imageId: "a",
            tile: true,
        });
        const lines = workspace.distanceLinesFor("a");
        lines.add(new Line({ x: 0, y: 0 }, { x: 1, y: 1 }, 0));
        workspace.arm("zoom");
        tile.zoom(10, 10, 3);
        const view = tile.transform;
        press(tile, { key: "Escape", code: "Escape" });
        expect(workspace.armedTool).toBe("cursor");
        press(tile, { key: "Escape", code: "Escape" });
        expect(tile.transform).toEqual(view);
        expect(lines.lines).toHaveLength(1);
    });

    it("Esc is marked as handled, so the window doesn't take a second step", () => {
        const viewer = viewerOf("colour", { workspace: new Workspace() });
        const preventDefault = vi.fn();
        press(viewer, { key: "Escape", code: "Escape", preventDefault });
        expect(preventDefault).toHaveBeenCalled();
    });

    it("Esc held down takes back one thing only", () => {
        const workspace = new Workspace();
        const viewer = viewerOf("colour", { workspace });
        workspace.openRegistrationView(20, "a", "b");
        workspace.arm("registration");
        press(viewer, { key: "Escape", code: "Escape" });
        press(viewer, { key: "Escape", code: "Escape", repeat: true });
        expect(workspace.armedTool).toBe("cursor");
        expect(workspace.registrationView).not.toBeNull();
    });

    it("M shows and hides the Magnifier and keeps the armed tool; Esc leaves it on", () => {
        const workspace = new Workspace();
        const viewer = viewerOf("colour", { workspace });
        workspace.arm("segment");
        press(viewer, { key: "m", code: "KeyM" });
        expect(workspace.magnifier.on).toBe(true);
        expect(workspace.armedTool).toBe("segment");
        press(viewer, { key: "Escape", code: "Escape" });
        expect(workspace.magnifier.on).toBe(true);
        press(viewer, { key: "M", code: "KeyM" });
        expect(workspace.magnifier.on).toBe(false);
    });

    it("Ctrl+Z and ⌘Z undo the selected viewport's image once per press, with any tool; Ctrl+Y and ⇧⌘Z redo", () => {
        const workspace = new Workspace();
        const viewer = viewerOf("bscan", { workspace });
        attachSelected(workspace, viewer);
        const step = changed(viewer);
        workspace.arm("zoom");
        press(viewer, { key: "z", ctrlKey: true });
        press(viewer, { key: "z", metaKey: true });
        press(viewer, { key: "z", ctrlKey: true, repeat: true });
        expect(step.undo).toHaveBeenCalledTimes(2);
        press(viewer, { key: "y", ctrlKey: true });
        press(viewer, { key: "Z", metaKey: true, shiftKey: true });
        expect(step.redo).toHaveBeenCalledTimes(2);
        expect(workspace.armedTool).toBe("zoom");
    });

    it("X switches Paint and Erase for Brush and Polygon, Increase and Decrease for Enhance; during a stroke X, a tool letter, ] and ⌘Z do nothing", () => {
        const workspace = new Workspace();
        const viewer = viewerOf("colour", { workspace });
        workspace.arm("segment");
        press(viewer, { key: "x" });
        expect(workspace.armedTool).toBe("segment");
        expect(workspace.remove).toBe(true);
        workspace.arm("segment", "polygon");
        press(viewer, { key: "X" });
        expect(workspace.remove).toBe(false);
        workspace.method = "enhance";
        press(viewer, { key: "x" });
        expect(workspace.remove).toBe(true);
        workspace.remove = false;

        workspace.arm("segment");
        attachSelected(workspace, viewer, true);
        const step = changed(viewer);
        press(viewer, { key: "x" });
        press(viewer, { key: "z" });
        press(viewer, { key: "]" });
        press(viewer, { key: "z", metaKey: true });
        expect(workspace.remove).toBe(false);
        expect(workspace.armedTool).toBe("segment");
        expect(workspace.paint.size2D).toBe(4);
        expect(step.undo).not.toHaveBeenCalled();
    });

    it("B, L and E arm Segment with their method and switch the armed one; S, or the current method's key, returns to the Cursor", () => {
        const workspace = new Workspace();
        const viewer = viewerOf("colour", { workspace });
        attachSelected(workspace, viewer, false, false, "Probability");
        press(viewer, { key: "l" });
        expect(armed(workspace)).toEqual(["segment", "polygon"]);
        press(viewer, { key: "e" });
        expect(armed(workspace)).toEqual(["segment", "enhance"]);
        press(viewer, { key: "b" });
        expect(armed(workspace)).toEqual(["segment", "brush"]);
        press(viewer, { key: "b" });
        expect(workspace.armedTool).toBe("cursor");
        press(viewer, { key: "s" });
        press(viewer, { key: "s" });
        expect(workspace.armedTool).toBe("cursor");
    });

    it("S arms the method used last, with Brush in place of Enhance when the target isn't a probability segmentation", () => {
        const workspace = new Workspace();
        const viewer = viewerOf("colour", { workspace });
        press(viewer, { key: "s" });
        expect(armed(workspace)).toEqual(["segment", "brush"]);
        press(viewer, { key: "l" });
        press(viewer, { key: "z" });
        press(viewer, { key: "s" });
        expect(armed(workspace)).toEqual(["segment", "polygon"]);

        attachSelected(workspace, viewer, false, false, "Probability");
        press(viewer, { key: "e" });
        press(viewer, { key: "v" });
        press(viewer, { key: "s" });
        expect(armed(workspace)).toEqual(["segment", "enhance"]);
        press(viewer, { key: "v" });
        attachSelected(workspace, viewer);
        press(viewer, { key: "s" });
        expect(armed(workspace)).toEqual(["segment", "brush"]);
    });

    it("E on a target that isn't a probability segmentation, or with none, changes nothing and says why", () => {
        const workspace = new Workspace();
        const viewer = viewerOf("colour", { workspace });
        press(viewer, { key: "e" });
        expect(armed(workspace)).toEqual(["cursor", "brush"]);
        expect(workspace.warning).toBe(ENHANCE_ONLY);

        attachSelected(workspace, viewer);
        press(viewer, { key: "l" });
        expect(workspace.warning).toBeNull();
        press(viewer, { key: "e" });
        expect(armed(workspace)).toEqual(["segment", "polygon"]);
        expect(workspace.warning).toBe(ENHANCE_ONLY);
    });

    it.each(["s", "b", "l"])(
        "%s cancels a waiting region box, also when it switches the armed Segment; an E that is refused leaves it",
        (key) => {
            const workspace = new Workspace();
            const viewer = viewerOf("colour", { workspace });
            workspace.arm("segment", key === "b" ? "polygon" : "brush");
            attachSelected(workspace, viewer, false, true);
            const { segmentationContext } =
                workspace.selectedViewport!.layers!.mainViewerContext;
            press(viewer, { key: "e" });
            expect(segmentationContext.regionToolActive).toBe(true);
            press(viewer, { key });
            expect(segmentationContext.regionToolActive).toBe(false);
        },
    );

    it("S, B, L and E do nothing in a task that hides Segmentation", () => {
        const workspace = new Workspace({
            hiddenTools: hiddenTools(["Segmentation"]),
        });
        const viewer = viewerOf("colour", { workspace });
        attachSelected(workspace, viewer, false, false, "Probability");
        for (const key of ["s", "b", "l", "e"]) {
            press(viewer, { key });
            expect(armed(workspace)).toEqual(["cursor", "brush"]);
        }
        expect(workspace.warning).toBeNull();
    });

    it("] sizes Brush and Enhance, and leaves the size alone with Polygon", () => {
        const workspace = new Workspace();
        const viewer = viewerOf("colour", { workspace });
        attachSelected(workspace, viewer, false, false, "Probability");
        renderBar(workspace);
        press(viewer, { key: "s" });
        flushSync();
        press(viewer, { key: "]" });
        expect(workspace.paint.size2D).toBe(5);
        press(viewer, { key: "l" });
        flushSync();
        press(viewer, { key: "]" });
        expect(workspace.paint.size2D).toBe(5);
        press(viewer, { key: "e" });
        flushSync();
        press(viewer, { key: "]" });
        expect(workspace.paint.size2D).toBe(6.25);
    });

    it("] and [ step the brush size for the selected viewport's kind of image only, and store it", () => {
        const workspace = new Workspace();
        const fundus = viewerOf("colour", { workspace });
        const bscan = viewerOf("bscan", { workspace });
        attachSelected(workspace, fundus);
        renderBar(workspace);
        workspace.arm("segment");
        flushSync();
        press(fundus, { key: "]" });
        expect(workspace.paint).toMatchObject({ size2D: 5, sizeBscan: 4 });
        attachSelected(workspace, bscan);
        flushSync();
        press(bscan, { key: "[" });
        expect(workspace.paint).toMatchObject({ size2D: 5, sizeBscan: 3.2 });
        expect(readPaint()).toMatchObject({ size2D: 5, sizeBscan: 3.2 });
    });

    it("] and [ step the ETDRS circle size and stop at the ends", () => {
        const workspace = new Workspace();
        const viewer = viewerOf("colour", { workspace });
        attachSelected(workspace, viewer);
        renderBar(workspace);
        workspace.arm("circle");
        flushSync();
        for (let i = 0; i < 8; i++) press(viewer, { key: "]" });
        expect(workspace.circleSize).toBe("O2");
        press(viewer, { key: "[" });
        expect(workspace.circleSize).toBe("O1");
    });
});
