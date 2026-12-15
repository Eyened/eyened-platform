import { fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { expectNoAxeViolations } from "$lib/workspace/testUtils";
import { viewerOf, type ImageKind } from "./testViewer";
import SliceScrollbar from "./SliceScrollbar.svelte";

vi.mock("$lib/webgl/imageRenderer", () => ({ BaseImageRenderer: class {} }));

async function renderEdge(
    kind: ImageKind,
    { scans = [] }: { scans?: number[] } = {},
) {
    const viewerContext = viewerOf(kind);
    viewerContext.index = 64;
    const result = render(SliceScrollbar, {
        context: new Map<string, unknown>([
            ["viewerContext", viewerContext],
            [
                "mainViewerContext",
                { segmentationContext: { scan_indices: scans } },
            ],
        ]),
    });
    await tick();
    return { ...result, viewerContext };
}

describe("SliceScrollbar", () => {
    afterEach(() => vi.restoreAllMocks());

    it("reads out 1-based while the stored index stays 0-based", async () => {
        const { container, viewerContext } = await renderEdge("bscan");
        expect(viewerContext.index).toBe(64);
        const slider = screen.getByRole("slider", { name: "Slice" });
        expect(slider).toHaveAttribute("aria-valuetext", "B-scan 65 of 128");
        await expectNoAxeViolations(container);
    });

    it("announces a slice with data", async () => {
        await renderEdge("bscan", { scans: [64] });
        expect(screen.getByRole("slider", { name: "Slice" })).toHaveAttribute(
            "aria-valuetext",
            "B-scan 65 of 128, has segmentation",
        );
    });

    it("steps with the arrows, top to bottom, while Lock is on", async () => {
        const { viewerContext } = await renderEdge("bscan");
        viewerContext.lockScroll = true;
        await tick();
        const slider = screen.getByRole("slider", { name: "Slice" });
        await fireEvent.keyDown(slider, { key: "ArrowDown" });
        expect(viewerContext.index).toBe(65);
        await tick();
        await fireEvent.keyDown(slider, { key: "ArrowUp" });
        expect(viewerContext.index).toBe(64);
        await tick();
        await fireEvent.keyDown(slider, { key: "End" });
        expect(viewerContext.index).toBe(127);
    });

    it("puts nothing over the image: no readout, links, field or Lock", async () => {
        const { container } = await renderEdge("bscan", { scans: [3, 64] });
        expect(container).toHaveTextContent(/^$/);
        expect(screen.queryByRole("textbox")).toBeNull();
        expect(screen.queryByRole("button")).toBeNull();
        expect(container.querySelectorAll(".tick")).toHaveLength(2);
    });

    it("a press on a tick goes to its slice and the track does not move there too", async () => {
        const { container, viewerContext } = await renderEdge("bscan", {
            scans: [10],
        });
        const track = container.querySelector(".track") as HTMLElement;
        vi.spyOn(track, "getBoundingClientRect").mockReturnValue(
            new DOMRect(0, 0, 14, 127),
        );
        const slider = track.querySelector("[data-slider-root]") as HTMLElement;
        await fireEvent.pointerDown(slider, { button: 0, clientY: 10 });
        expect(viewerContext.index).toBe(10);
        expect(document.activeElement).not.toBe(
            screen.getByRole("slider", { name: "Slice" }),
        );
    });

    it("returns focus to the image after a mouse drag, not after a key", async () => {
        const { viewerContext } = await renderEdge("bscan");
        const image = document.createElement("div");
        image.tabIndex = 0;
        image.append(viewerContext.canvas2D);
        document.body.append(image);
        const slider = screen.getByRole("slider", { name: "Slice" });

        slider.focus();
        await fireEvent.keyDown(slider, { key: "ArrowDown" });
        expect(document.activeElement).toBe(slider);

        await fireEvent.pointerDown(slider, { button: 0 });
        await fireEvent.pointerUp(slider);
        expect(document.activeElement).toBe(image);
        image.remove();
    });
});
