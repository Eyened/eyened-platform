import { describe, expect, it, vi } from "vitest";
import { Workspace } from "$lib/workspace/workspace.svelte";
import { UpdatePosition } from "../controls/updatePosition";
import { viewerOf } from "../testViewer";
import type { ViewerEvent } from "../viewer-utils";
import { createViewTool, CrosshairTool, ZoomTool } from "./viewTools";

vi.mock("$lib/webgl/imageRenderer", () => ({ BaseImageRenderer: class {} }));

type Viewer = ReturnType<typeof viewerOf>;

function fitted(viewer: Viewer): Viewer {
    viewer.viewerSize = { width: 400, height: 400 };
    viewer.initTransform();
    return viewer;
}

const at = (viewer: Viewer, x: number, y: number, shift = false) =>
    ({
        event: { button: 0 },
        viewerContext: viewer,
        cursor: { x, y },
        position: viewer.viewerToImageCoordinates({ x, y }),
        modifiers: { shift, ctrl: false, alt: false, meta: false },
    }) as unknown as ViewerEvent<PointerEvent>;

function expectAt(
    viewer: Viewer,
    image: { x: number; y: number },
    x: number,
    y: number,
) {
    const p = viewer.imageToViewerCoordinates(image);
    expect(p.x).toBeCloseTo(x);
    expect(p.y).toBeCloseTo(y);
}

describe("view tools", () => {
    it("Zoom: dragging down zooms in about the press point, up zooms out", () => {
        const viewer = fitted(viewerOf("colour"));
        const fit = viewer.transform.scale;
        const pressed = viewer.viewerToImageCoordinates({ x: 100, y: 100 });
        const zoom = new ZoomTool();
        zoom.pointerdown(at(viewer, 100, 100));
        zoom.pointermove(at(viewer, 100, 160));
        expect(viewer.transform.scale).toBeGreaterThan(fit);
        expectAt(viewer, pressed, 100, 100);
        zoom.pointermove(at(viewer, 100, 40));
        expect(viewer.transform.scale).toBeLessThan(fit);
        zoom.pointerup(at(viewer, 100, 40));
    });

    it("Zoom: a click centres the clicked point at the same zoom, even when the press wobbles; a drag doesn't centre", () => {
        const viewer = fitted(viewerOf("colour"));
        const fit = viewer.transform.scale;
        const zoom = new ZoomTool();
        const clicked = viewer.viewerToImageCoordinates({ x: 100, y: 120 });
        zoom.pointerdown(at(viewer, 100, 120));
        zoom.pointermove(at(viewer, 101, 122));
        zoom.pointerup(at(viewer, 101, 122));
        expectAt(viewer, clicked, 200, 200);
        expect(viewer.transform.scale).toBeCloseTo(fit);

        const pressed = viewer.viewerToImageCoordinates({ x: 300, y: 300 });
        zoom.pointerdown(at(viewer, 300, 300));
        zoom.pointermove(at(viewer, 300, 340));
        zoom.pointermove(at(viewer, 300, 300));
        zoom.pointerup(at(viewer, 300, 300));
        expectAt(viewer, pressed, 300, 300);
    });

    it("Cursor: a drag moves the image with the pointer, and stops at the release or when the press is cancelled", () => {
        const viewer = fitted(viewerOf("colour"));
        const cursor = createViewTool("cursor")!;
        const grabbed = viewer.viewerToImageCoordinates({ x: 200, y: 200 });
        cursor.pointerdown!(at(viewer, 200, 200));
        cursor.pointermove!(at(viewer, 230, 210));
        expectAt(viewer, grabbed, 230, 210);
        cursor.pointerup!(at(viewer, 230, 210));
        cursor.pointermove!(at(viewer, 300, 300));
        expectAt(viewer, grabbed, 230, 210);
        cursor.pointerdown!(at(viewer, 300, 300));
        cursor.pointercancel!(at(viewer, 300, 300));
        cursor.pointermove!(at(viewer, 350, 350));
        expectAt(viewer, grabbed, 230, 210);
    });

    it("Cursor: pressing Shift during a drag keeps the image under the pointer", () => {
        const viewer = fitted(viewerOf("colour"));
        viewer.addOverlay(createViewTool("cursor")!);
        const grabbed = viewer.viewerToImageCoordinates({ x: 200, y: 200 });
        viewer.forwardEvent("pointerdown", at(viewer, 200, 200));
        viewer.forwardEvent("pointermove", at(viewer, 250, 200));
        viewer.forwardEvent("pointermove", at(viewer, 260, 200, true));
        expectAt(viewer, grabbed, 260, 200);
        viewer.forwardEvent("pointermove", at(viewer, 270, 200));
        expectAt(viewer, grabbed, 270, 200);
    });

    it("Cross-hair: while armed, hover leaves the crosshair and a click sets it", () => {
        const workspace = new Workspace();
        workspace.arm("crosshair");
        const viewer = fitted(viewerOf("colour", { workspace }));
        new UpdatePosition().pointermove(at(viewer, 10, 10));
        expect(viewer.registration.setPosition).not.toHaveBeenCalled();
        new CrosshairTool().pointerdown(at(viewer, 10, 10));
        expect(viewer.registration.setPosition).toHaveBeenCalledWith(
            "img-colour",
            expect.objectContaining({ index: viewer.index }),
        );
    });
});
