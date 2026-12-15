import {
    cleanup,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BUILTIN_VIEWER_FORM_SCHEMA_NAMES } from "$lib/config/builtinFormSchemas";
import {
    formAnnotations,
    formSchemasByName,
    segmentations,
} from "$lib/data/stores.svelte";
import { pointArming } from "$lib/forms/pointArming.svelte";
import { Line } from "./distanceLines.svelte";
import { workspaceWith } from "$lib/workspace/testUtils";
import type { Workspace } from "$lib/workspace/workspace.svelte";
import type { LayerPanel } from "./layerSections";
import { LocalizerLines } from "./localizerLines.svelte";
import { graderSegmentation, layersContexts, ME, reg } from "./testContexts";

vi.mock(
    "$lib/viewer-window/panelSegmentation/NewSegmentationRegion.svelte",
    () => ({ default: () => {} }),
);
vi.mock("$lib/data/api", async (original) => ({
    ...(await original<typeof import("$lib/data/api")>()),
    deleteSegmentation: vi.fn(async (id: number) => {
        segmentations.delete(id);
    }),
}));

const { default: LayersPanel } = await import("./LayersPanel.svelte");

afterEach(() => {
    cleanup();
    pointArming.session = null;
    segmentations.clear();
    formAnnotations.clear();
    formSchemasByName.delete(BUILTIN_VIEWER_FORM_SCHEMA_NAMES.ETDRS_GRID);
    formSchemasByName.delete(
        BUILTIN_VIEWER_FORM_SCHEMA_NAMES.POINTSET_REGISTRATION,
    );
    localStorage.clear();
});

function attach(
    ws: Workspace,
    position: number,
    instanceId: string,
    extra: object = {},
    over: Parameters<typeof layersContexts>[1] = {},
) {
    const ctx = layersContexts(instanceId, over);
    ws.attachViewport(position, {
        zoomPercent: 100,
        zoomBy: vi.fn(),
        reset: vi.fn(),
        layers: {
            viewerContext: ctx.viewerContext as never,
            mainViewerContext: ctx.mainViewerContext as never,
            selection: ctx.selection,
            grids: ctx.grids,
            scale: null,
            distance: ctx.distance,
            projectionSources: [],
            localizer: new LocalizerLines(() => []),
            pointTarget: { id: null, canEdit: false, reason: null },
            drawTarget: { name: null, color: null, reason: null },
            etdrsTarget: { name: null, reason: null },
            etdrsTool: undefined,
            pointTool: undefined,
            blend: {} as never,
            ...extra,
        },
    });
    return ctx;
}

function renderPanel(
    ws: Workspace,
    hide: string[] = [],
    panel: LayerPanel = "segmentations",
) {
    const ctx = layersContexts();
    const context = new Map(ctx.context);
    context.set("workspace", ws);
    context.set("viewerWindowContext", ctx.win);
    context.set("taskContext", {
        task: { task_definition: { config: { layout: { hide } } } },
    });
    return render(LayersPanel, {
        props: {
            panel,
            name: "Segmentations",
            reach: { where: "Viewport 1", image: "test" },
            shown: true,
            titleId: "layers-title",
        },
        context,
    });
}

describe("LayersPanel", () => {
    it("lists the selected viewport's segmentations and follows the selection", async () => {
        segmentations.set(
            1,
            graderSegmentation(1, ME, "Drusen v2", {
                image_id: "inst-a",
            } as never),
        );
        segmentations.set(
            2,
            graderSegmentation(2, ME, "Geographic atrophy", {
                image_id: "inst-b",
            } as never),
        );
        const ws = workspaceWith(2);
        attach(ws, 0, "inst-a");
        attach(ws, 1, "inst-b");
        renderPanel(ws);
        expect(
            screen.getByRole("button", { name: "Drusen v2" }),
        ).toBeInTheDocument();
        ws.select(1);
        expect(
            await screen.findByRole("button", { name: "Geographic atrophy" }),
        ).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Drusen v2" })).toBeNull();
    });

    it("says No layers for a slot with no image and when the task hides every section", () => {
        const ws = workspaceWith(1, { layout: "2x1" });
        attach(ws, 0, "inst-a");
        ws.select(1);
        const first = renderPanel(ws);
        expect(screen.getByText("No layers")).toBeInTheDocument();
        first.unmount();
        ws.select(0);
        renderPanel(ws, ["Segmentation", "ETDRS", "Registration", "Measure"]);
        expect(screen.getByText("No layers")).toBeInTheDocument();
        expect(
            screen.queryByRole("button", { name: /Segmentations/ }),
        ).toBeNull();
    });

    it("Display shows Angio flow once an OCT volume's flow attaches, unless the task hides Rendering", async () => {
        const ws = workspaceWith(1);
        const ctx = attach(ws, 0, "oct-a", {}, { is3D: true });
        const first = renderPanel(ws, [], "display");
        expect(screen.getByText("No layers")).toBeInTheDocument();

        ctx.win.octaFlowReady.set("oct-a", true);
        expect(
            await screen.findByRole("button", { name: /Angio flow/ }),
        ).toBeInTheDocument();
        first.unmount();

        renderPanel(ws, ["Rendering"], "display");
        expect(screen.getByText("No layers")).toBeInTheDocument();
    });

    it("does not say No layers while the slot's image is still loading", () => {
        renderPanel(workspaceWith(1));
        expect(screen.queryByText("No layers")).toBeNull();
    });

    it.each([
        [
            "segmentations",
            "segmentations",
            "Use + to add one, then Brush (B) to draw.",
            "brush",
        ],
        [
            "overlays",
            "etdrs",
            "Use + to add one, then Place ETDRS grid (G).",
            "etdrs",
        ],
        ["overlays", "distance", "Use Distance (D) to draw one.", "distance"],
    ] as const)(
        "in %s, the hint of an empty %s section names its tool and hides while that tool is armed",
        async (panel, section, hint, tool) => {
            const name = BUILTIN_VIEWER_FORM_SCHEMA_NAMES.ETDRS_GRID;
            formSchemasByName.set(name, { id: 3, name } as never);
            const ws = workspaceWith(1);
            attach(ws, 0, "inst-a");
            ws.setLayerSection(section, true);
            renderPanel(ws, [], panel);
            expect(screen.getByText(hint)).toBeInTheDocument();

            ws.arm(tool);
            await tick();
            expect(screen.queryByText(hint)).toBeNull();

            // A form question's point field takes the clicks, so the tool under it isn't armed.
            pointArming.session = {} as never;
            await tick();
            expect(screen.getByText(hint)).toBeInTheDocument();
        },
    );

    it("keeps a viewport's grids, current grid and lines while another is selected", async () => {
        const name = BUILTIN_VIEWER_FORM_SCHEMA_NAMES.ETDRS_GRID;
        formSchemasByName.set(name, { id: 3, name } as never);
        formAnnotations.set(11, {
            id: 11,
            form_schema_id: 3,
            image_id: "inst-a",
            annotation_type: "grader_form",
            sub_task_id: null,
            creator: { id: ME, name: `Grader ${ME}` },
            form_data: {},
        } as never);
        const ws = workspaceWith(2);
        const a = attach(ws, 0, "inst-a");
        attach(ws, 1, "inst-b");
        a.distance.add(new Line({ x: 0, y: 0 }, { x: 3, y: 4 }, 0));
        renderPanel(ws, [], "overlays");
        await fireEvent.click(
            screen.getByRole("button", { name: "ETDRS grids 1" }),
        );
        await fireEvent.click(
            screen.getByRole("button", { name: "Distance lines 1" }),
        );
        await fireEvent.click(
            screen.getByRole("button", { name: "ETDRS grid, Mine" }),
        );

        ws.select(1);
        await tick();
        expect(screen.queryByRole("button", { name: "Line 1" })).toBeNull();
        ws.select(0);

        expect(
            await screen.findByRole("button", { name: "ETDRS grid, Mine" }),
        ).toHaveAttribute("aria-pressed", "true");
        expect(
            screen.getByRole("button", { name: "Line 1" }),
        ).toBeInTheDocument();
    });

    it("the pane says what to do with nothing selected; a row click names the item in the pane's region", async () => {
        segmentations.set(
            1,
            graderSegmentation(1, ME, "Drusen v2", {
                image_id: "inst-a",
            } as never),
        );
        const ws = workspaceWith(1);
        attach(ws, 0, "inst-a");
        renderPanel(ws);
        expect(
            screen.getByText("Select a layer to see its options."),
        ).toBeInTheDocument();
        await fireEvent.click(
            screen.getByRole("button", { name: "Drusen v2" }),
        );
        expect(
            screen.getByRole("region", { name: "Drusen v2" }),
        ).toBeInTheDocument();
        expect(
            screen.queryByText("Select a layer to see its options."),
        ).toBeNull();
    });

    it("a selected grid's pane shows its fovea and disc edge", async () => {
        const name = BUILTIN_VIEWER_FORM_SCHEMA_NAMES.ETDRS_GRID;
        formSchemasByName.set(name, { id: 3, name } as never);
        formAnnotations.set(11, {
            id: 11,
            form_schema_id: 3,
            image_id: "inst-a",
            annotation_type: "grader_form",
            sub_task_id: null,
            creator: { id: ME, name: `Grader ${ME}` },
            form_data: {
                fovea: { x: 512, y: 498 },
                disc_edge: { x: 801, y: 470 },
            },
        } as never);
        const ws = workspaceWith(1);
        attach(ws, 0, "inst-a");
        renderPanel(ws, [], "overlays");
        await fireEvent.click(
            screen.getByRole("button", { name: "ETDRS grids 1" }),
        );
        await fireEvent.click(
            screen.getByRole("button", { name: "ETDRS grid, Mine" }),
        );
        const pane = screen.getByRole("region", {
            name: "ETDRS grid, Mine",
        });
        expect(within(pane).getByText("ETDRS grid · Mine")).toBeInTheDocument();
        expect(within(pane).getByText("512, 498")).toBeInTheDocument();
        expect(within(pane).getByText("801, 470")).toBeInTheDocument();
    });

    it("a linked grid's pane is read-only, though the grid is your own", async () => {
        const name = BUILTIN_VIEWER_FORM_SCHEMA_NAMES.ETDRS_GRID;
        formSchemasByName.set(name, { id: 3, name } as never);
        formAnnotations.set(13, {
            id: 13,
            form_schema_id: 3,
            image_id: "inst-b",
            annotation_type: "grader_form",
            sub_task_id: null,
            creator: { id: ME, name: `Grader ${ME}` },
            form_data: {},
        } as never);
        const ws = workspaceWith(1);
        const a = attach(ws, 0, "inst-a", {}, { linked: ["inst-b"] });
        a.grids.setCurrent(13);
        renderPanel(ws, [], "overlays");
        const pane = screen.getByRole("region", { name: "ETDRS grid, Mine" });
        expect(
            within(pane).queryByRole("button", { name: "Delete" }),
        ).toBeNull();
        expect(
            within(pane).queryByRole("group", { name: "Edit with" }),
        ).toBeNull();
    });

    it("Edit with shows on your own grid's pane, not on a colleague's", async () => {
        const name = BUILTIN_VIEWER_FORM_SCHEMA_NAMES.ETDRS_GRID;
        formSchemasByName.set(name, { id: 3, name } as never);
        for (const [id, creator] of [
            [11, ME],
            [12, 9],
        ] as const)
            formAnnotations.set(id, {
                id,
                form_schema_id: 3,
                image_id: "inst-a",
                annotation_type: "grader_form",
                sub_task_id: null,
                creator: { id: creator, name: `Grader ${creator}` },
                form_data: {},
            } as never);
        const ws = workspaceWith(1);
        attach(ws, 0, "inst-a");
        renderPanel(ws, [], "overlays");
        await fireEvent.click(
            screen.getByRole("button", { name: "ETDRS grids 2" }),
        );
        await fireEvent.click(
            screen.getByRole("button", { name: "ETDRS grid, Mine" }),
        );
        expect(
            within(
                screen.getByRole("region", {
                    name: "ETDRS grid, Mine",
                }),
            ).getByRole("group", { name: "Edit with" }),
        ).toBeInTheDocument();
        await fireEvent.click(
            screen.getByRole("button", { name: "ETDRS grid, Grader 9" }),
        );
        expect(screen.queryByRole("group", { name: "Edit with" })).toBeNull();
    });

    it("Delete in the pane removes the selected segmentation, empties the pane and moves focus to the next row", async () => {
        for (const [id, name] of [
            [1, "Drusen v2"],
            [2, "Geographic atrophy"],
        ] as const)
            segmentations.set(
                id,
                graderSegmentation(id, ME, name, {
                    image_id: "inst-a",
                } as never),
            );
        const ws = workspaceWith(1);
        const a = attach(ws, 0, "inst-a");
        renderPanel(ws);
        await fireEvent.click(
            screen.getByRole("button", { name: "Drusen v2" }),
        );
        const pane = screen.getByRole("region", { name: "Drusen v2" });
        await fireEvent.click(
            within(pane).getByRole("button", { name: "Delete" }),
        );
        const dialog = await screen.findByRole("dialog");
        await fireEvent.click(
            within(dialog).getByRole("button", { name: "Delete" }),
        );
        await waitFor(() => expect(a.selection.value).toBeNull());
        await waitFor(
            () =>
                expect(
                    screen.getByRole("button", { name: "Geographic atrophy" }),
                ).toHaveFocus(),
            { timeout: 3000 },
        );
        expect(
            screen.getByText("Select a layer to see its options."),
        ).toBeInTheDocument();
    });

    it("› opens the registration view; ‹ back leaves it, keeps the armed tool and focuses the row's ›", async () => {
        const schema = BUILTIN_VIEWER_FORM_SCHEMA_NAMES.POINTSET_REGISTRATION;
        formSchemasByName.set(schema, { id: 4, name: schema } as never);
        reg(20, ME, { "inst-a": [{ x: 1, y: 2 }] });
        const ws = workspaceWith(1);
        attach(ws, 0, "inst-a");
        // Registration starts closed, and a closed section renders no rows.
        ws.setLayerSection("registration", true);
        renderPanel(ws, [], "display");
        await fireEvent.click(
            screen.getByRole("button", { name: "Open Registration [20]" }),
        );
        expect(ws.registrationView?.id).toBe(20);
        expect(ws.armedTool).toBe("point");
        ws.arm("zoom");
        await fireEvent.click(
            await screen.findByRole("button", { name: "Back to the grid" }),
        );
        expect(ws.registrationView).toBeNull();
        expect(ws.armedTool).toBe("zoom");
        await waitFor(() =>
            expect(document.activeElement).toBe(
                screen.getByRole("button", { name: "Open Registration [20]" }),
            ),
        );
    });
});
