import {
    cleanup,
    fireEvent,
    render,
    screen,
    within,
} from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BUILTIN_VIEWER_FORM_SCHEMA_NAMES } from "$lib/config/builtinFormSchemas";
import { formSchemasByName } from "$lib/data/stores.svelte";
import type { PhotoLocator } from "$lib/registration/photoLocators";
import { viewerOf } from "$lib/viewer/testViewer";
import { expectNoAxeViolations, workspaceWith } from "$lib/workspace/testUtils";
import { LocalizerLines } from "./localizerLines.svelte";
import { layersContexts } from "./testContexts";

vi.mock("$lib/webgl/imageRenderer", () => ({ BaseImageRenderer: class {} }));
vi.mock(
    "$lib/viewer-window/panelSegmentation/NewSegmentationRegion.svelte",
    () => ({ default: () => {} }),
);

const { default: LayersPanel } = await import("./LayersPanel.svelte");
const { ETDRS_GRID, POINTSET_REGISTRATION } = BUILTIN_VIEWER_FORM_SCHEMA_NAMES;

afterEach(() => {
    cleanup();
    formSchemasByName.clear();
    localStorage.clear();
});

/** Overlays, its OCT types open, for a real viewer on `imageId`: an OCT volume with an angio flow, or a 2D image with a projection of each of `octs` and a localizer line for each entry. */
function renderOverlays(
    imageId: string,
    { octs = [], hide = [] }: { octs?: string[]; hide?: string[] } = {},
) {
    for (const name of [ETDRS_GRID, POINTSET_REGISTRATION])
        formSchemasByName.set(name, { id: 3, name } as never);
    const is3D = octs.length === 0;
    const ctx = layersContexts(imageId, { is3D });
    const viewer = viewerOf(is3D ? "bscan" : "grey", { imageId });
    viewer.instance.id = imageId;
    Object.assign(viewer.instance, { patient: { id: 1 }, laterality: "R" });
    Object.assign(viewer.viewerWindowContext, {
        octaFlowReady: new Map([[imageId, is3D]]),
        twins: new Map(),
        images: new Map(),
    });
    const localizer = new LocalizerLines(() =>
        octs.map((octImageId) => ({ octImageId }) as PhotoLocator),
    );
    const ws = workspaceWith(1);
    ws.attachViewport(0, {
        zoomPercent: 100,
        zoomBy: vi.fn(),
        reset: vi.fn(),
        layers: {
            viewerContext: viewer,
            mainViewerContext: ctx.mainViewerContext as never,
            selection: ctx.selection,
            grids: ctx.grids,
            scale: null,
            distance: ctx.distance,
            localizer,
            projectionSources: [...new Set(octs)].map((octPublicId) => ({
                octPublicId,
                manager: { octImage: { depth: 49 }, source: undefined },
            })) as never,
            pointTarget: { id: null, canEdit: false, reason: null },
            drawTarget: {
                name: null,
                readOnly: false,
                color: null,
                representation: null,
                reason: null,
            },
            gridDraft: {} as never,
            pointTool: undefined,
            pointTools: new Map(),
            blend: {} as never,
        },
    });
    for (const id of ["localizer", "projection", "angio"] as const)
        ws.setLayerSection(id, true);
    const context = new Map(ctx.context);
    context.set("workspace", ws);
    context.set("taskContext", {
        task: { task_definition: { config: { layout: { hide } } } },
    });
    const { container } = render(LayersPanel, {
        props: {
            panel: "overlays",
            name: "Overlays",
            reach: { where: "Viewport 1", image: "test" },
            titleId: "layers-title",
        },
        context,
    });
    return { container, viewer, localizer, selection: ctx.selection };
}

const types = () =>
    screen
        .getAllByRole("heading", { level: 3 })
        .map((h) => h.textContent?.trim());
const button = (name: string | RegExp) => screen.getByRole("button", { name });

describe("Overlays", () => {
    it("lists the types that apply to the image, each with its rows counted", () => {
        renderOverlays("faf-1", { octs: ["oct-1", "oct-2"] });
        expect(types()).toEqual([
            "ETDRS grids 0",
            "Registrations · OD 0",
            "Distance lines 0",
            "Localizer lines 1",
            "En-face projection 2",
        ]);
        cleanup();
        renderOverlays("oct-1");
        expect(types()).toEqual(["Distance lines 0", "Angio flow 1"]);
    });

    it("a task that hides Segmentation or Rendering still hides the projection or the angio flow", () => {
        const hide = ["Segmentation", "Rendering"];
        renderOverlays("faf-1", { octs: ["oct-1"], hide });
        expect(types()).not.toContain("En-face projection 1");
        expect(types()).toContain("Localizer lines 1");
        cleanup();
        renderOverlays("oct-1", { hide });
        expect(types()).toEqual(["Distance lines 0"]);
    });
});

describe("the Localizer lines row", () => {
    it("has an eye that opens on Current and names O, and Current or All in the pane", async () => {
        const { container, localizer } = renderOverlays("faf-1", {
            octs: ["oct-1", "oct-1"],
        });
        const eye = button("Show localizer lines");
        expect(eye).toHaveAttribute("aria-keyshortcuts", "O");
        await fireEvent.click(eye);
        expect(localizer.mode).toBe("current");

        await fireEvent.click(button("Localizer lines, OCT oct-1 · 2 B-scans"));
        const pane = screen.getByRole("region", { name: "Localizer lines" });
        expect(
            within(pane).getByText("OCT oct-1 · 2 B-scans"),
        ).toBeInTheDocument();
        expect(
            within(pane).getByRole("radio", { name: "Current slice" }),
        ).toBeChecked();
        expect(
            within(pane).queryByRole("button", { name: "Delete" }),
        ).toBeNull();
        await fireEvent.click(
            within(pane).getByRole("radio", { name: "All slices" }),
        );
        expect(localizer.mode).toBe("all");
        await expectNoAxeViolations(container);

        await fireEvent.click(button("Hide localizer lines"));
        expect(localizer.mode).toBe("off");
    });

    it("stands for every OCT the image localizes, listed in the pane", async () => {
        renderOverlays("faf-1", { octs: ["oct-1", "oct-1", "oct-2"] });
        await fireEvent.click(button("Localizer lines, 2 OCTs"));
        const pane = screen.getByRole("region", { name: "Localizer lines" });
        expect(
            within(pane)
                .getAllByRole("listitem")
                .map((li) => li.textContent),
        ).toEqual(["OCT oct-1 · 2 B-scans", "OCT oct-2 · 1 B-scans"]);
    });
});

describe("an En-face projection row", () => {
    it("has its own eye and its own Mask or Thickness in the pane, kept while the eye is closed", async () => {
        const { container, viewer } = renderOverlays("faf-1", {
            octs: ["oct-1", "oct-2"],
        });
        const modes = () =>
            ["oct-1", "oct-2"].map((oct) => viewer.projectionMode(oct));
        expect(modes()).toEqual(["off", "off"]);
        const row = screen.getByRole("group", {
            name: "En-face projection, OCT oct-2 · 49 B-scans",
        });
        await fireEvent.click(
            within(row).getByRole("button", {
                name: "En-face projection, OCT oct-2 · 49 B-scans",
            }),
        );
        const pane = screen.getByRole("region", { name: "En-face projection" });
        expect(within(pane).getByRole("radio", { name: "Mask" })).toBeChecked();
        expect(
            within(pane).queryByRole("button", { name: "Delete" }),
        ).toBeNull();
        await fireEvent.click(
            within(pane).getByRole("radio", { name: "Thickness" }),
        );
        expect(modes()).toEqual(["off", "off"]);

        await fireEvent.click(
            within(row).getByRole("button", { name: "Show projection" }),
        );
        expect(modes()).toEqual(["off", "heatmap"]);
        await expectNoAxeViolations(container);
        await fireEvent.click(
            within(row).getByRole("button", { name: "Hide projection" }),
        );
        expect(modes()).toEqual(["off", "off"]);
    });
});

describe("the Angio flow row", () => {
    it("has an eye, closed for the structural OCT, and Angio flow or Flow overlay in the pane", async () => {
        const { container, viewer } = renderOverlays("oct-1");
        expect(viewer.angioDisplayMode).toBe("structural");
        await fireEvent.click(button("Show angio flow"));
        expect(viewer.angioDisplayMode).toBe("flow");

        await fireEvent.click(button(/^Angio flow, OCT oct-1/));
        const pane = screen.getByRole("region", { name: "Angio flow" });
        expect(
            within(pane).getByRole("radio", { name: "Angio flow" }),
        ).toBeChecked();
        expect(
            within(pane).queryByRole("button", { name: "Delete" }),
        ).toBeNull();
        await fireEvent.click(
            within(pane).getByRole("radio", { name: /^Flow overlay/ }),
        );
        expect(viewer.angioDisplayMode).toBe("overlay");
        await expectNoAxeViolations(container);

        // The viewport's Hide overlays hides the flow too.
        viewer.hideToggle.on = true;
        expect(viewer.angioDisplayMode).toBe("structural");
        viewer.hideToggle.on = false;

        await fireEvent.click(button("Hide angio flow"));
        expect(viewer.angioDisplayMode).toBe("structural");
    });
});
