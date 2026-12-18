import { cleanup, render, screen, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
    formAnnotations,
    modelSegmentations,
    segmentations,
} from "$lib/data/stores.svelte";
import { formAnnotationSavers } from "$lib/saving/formAnnotationSavers";
import { expectNoAxeViolations } from "$lib/workspace/testUtils";
import { Line } from "./distanceLines.svelte";
import type { LayerPanel } from "./layerSections";
import type { Selected } from "./layerSelection.svelte";
import SelectedPane from "./SelectedPane.svelte";
import {
    graderSegmentation,
    layersContexts,
    ME,
    modelSegmentation,
    reg,
} from "./testContexts";

afterEach(() => {
    cleanup();
    segmentations.clear();
    modelSegmentations.clear();
    formAnnotations.clear();
    formAnnotationSavers.clear();
});

vi.mock("$lib/data/helpers", async (original) => ({
    ...(await original<typeof import("$lib/data/helpers")>()),
    putFormAnnotationValue: vi.fn(async () => {}),
}));

type Contexts = ReturnType<typeof layersContexts>;

/** The pane's region once `select` has picked an item. */
function renderPane(panel: LayerPanel, select: (ctx: Contexts) => Selected) {
    const ctx = layersContexts();
    ctx.selection.select(select(ctx));
    render(SelectedPane, {
        props: {
            panel,
            target: {
                viewerContext: ctx.viewerContext,
                mainViewerContext: ctx.mainViewerContext,
                selection: ctx.selection,
                grids: ctx.grids,
                scale: null,
            } as never,
        },
        context: ctx.context,
    });
    // The segmentation pane's own sections are regions too; the pane comes first.
    return screen.getAllByRole("region")[0];
}

const segmentation =
    (creator: number) =>
    (ctx: Contexts): Selected => {
        const s = graderSegmentation(1, creator, "Drusen");
        segmentations.set(1, s);
        return {
            kind: "segmentation",
            item: ctx.segmentationContext.getSegmentationItem(s),
        };
    };
const aiSegmentation = (ctx: Contexts): Selected => {
    const s = modelSegmentation(11, "Drusen AI");
    modelSegmentations.set(11, s);
    return {
        kind: "segmentation",
        item: ctx.segmentationContext.getSegmentationItem(s),
    };
};
const annotation =
    (kind: "grid" | "pointset", creator: number, image_id = "inst-1") =>
    () => {
        reg(20, creator, {}, { image_id });
        return { kind, id: 20 } satisfies Selected;
    };
const line = ({ distance }: Contexts): Selected => {
    const l = new Line({ x: 0, y: 0 }, { x: 3, y: 4 }, 0);
    distance.add(l);
    return { kind: "line", line: l, lines: distance };
};

describe("SelectedPane", () => {
    it.each([
        ["overlays", "ETDRS grid · Yours", annotation("grid", ME)],
        ["overlays", "Registration · Yours", annotation("pointset", ME)],
        ["overlays", "Distance line · Yours", line],
        ["segmentations", "Segmentation · AI · read only", aiSegmentation],
        [
            "segmentations",
            "Segmentation · Grader 9 · read only",
            segmentation(9),
        ],
        [
            "overlays",
            "ETDRS grid · Yours · read only",
            annotation("grid", ME, "another-image"),
        ],
        [
            "overlays",
            "ETDRS grid · Grader 9 · read only",
            annotation("grid", 9),
        ],
        [
            "overlays",
            "ETDRS grid · AI · read only",
            () => ({ kind: "aiGrid" }) satisfies Selected,
        ],
        [
            "overlays",
            "Registration · Grader 9 · read only",
            annotation("pointset", 9),
        ],
    ] as const)("%s: the kind line says %s", async (panel, text, select) => {
        const pane = renderPane(panel, select);
        expect(within(pane).getByText(text)).toBeInTheDocument();
        // The Cursor edits, so no pane offers a tool.
        expect(within(pane).queryByText("Edit with")).toBeNull();
        await expectNoAxeViolations(pane);
    });

    it.each([
        ["segmentations", segmentation(ME)],
        ["overlays", annotation("grid", ME)],
        ["overlays", annotation("pointset", ME)],
    ] as const)(
        "%s: the save state of your own item is announced politely",
        (panel, select) => {
            const pane = renderPane(panel, select);
            expect(within(pane).getByRole("status")).toHaveTextContent("Saved");
        },
    );

    it("another grader's registration shows no save state", () => {
        const pane = renderPane("overlays", annotation("pointset", 9));
        expect(within(pane).queryByText("Saved")).toBeNull();
    });

    it("your own grid is called Yours", () => {
        const pane = renderPane("overlays", annotation("grid", ME));
        expect(
            within(pane).getByRole("heading", { name: "ETDRS grid, Yours" }),
        ).toBeInTheDocument();
    });
});
