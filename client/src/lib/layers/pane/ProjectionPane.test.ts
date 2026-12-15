import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { segmentations } from "$lib/data/stores.svelte";
import { viewerOf } from "$lib/viewer/testViewer";
import { graderSegmentation, layersContexts, ME } from "../testContexts";
import ProjectionPane from "./ProjectionPane.svelte";

vi.mock("$lib/webgl/imageRenderer", () => ({ BaseImageRenderer: class {} }));

afterEach(() => {
    cleanup();
    segmentations.clear();
});

/** The pane of an OCT whose projection comes from `from`, or from no viewport. */
function renderPane(from?: unknown) {
    const viewer = viewerOf("grey");
    Object.assign(viewer.viewerWindowContext, { twins: new Map() });
    const source = {
        octPublicId: "oct-1",
        manager: { octImage: { depth: 49 }, source: from },
    } as never;
    const context = new Map(layersContexts("faf-1").context);
    context.set("viewerContext", viewer);
    render(ProjectionPane, { props: { id: "name", source }, context });
}

describe("ProjectionPane", () => {
    it("names the source viewport with its shown segmentations and opacity", async () => {
        const oct = layersContexts("oct-1", { is3D: true });
        oct.mainViewerContext.alpha = 0.6;
        segmentations.set(
            1,
            graderSegmentation(1, ME, "Drusen", { image_id: "oct-1" } as never),
        );
        renderPane({
            mainViewerContext: oct.mainViewerContext,
            position: () => 2,
        });
        expect(
            screen.getByText("From viewport 3: no segmentations shown"),
        ).toBeInTheDocument();
        oct.segmentationContext.shownSegmentations.add("grader_segmentation_1");
        expect(
            await screen.findByText(
                "From viewport 3: 1 segmentation, opacity 60 %",
            ),
        ).toBeInTheDocument();
    });

    it("says what to do when the OCT isn't open in a viewport", () => {
        renderPane();
        expect(
            screen.getByText(
                "Not open in a viewport. Drag its tile into one to project it.",
            ),
        ).toBeInTheDocument();
    });
});
