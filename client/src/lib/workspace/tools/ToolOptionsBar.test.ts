import { pointArming } from "$lib/forms/pointArming.svelte";
import {
    cleanup,
    fireEvent,
    render,
    screen,
    within,
} from "@testing-library/svelte";
import { tick } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    onTestFinished,
    vi,
} from "vitest";
import {
    expectNoAxeViolations,
    mockWidth,
    workspaceContext,
    workspaceWith,
} from "../testUtils";
import { drawBinding, type DrawTarget } from "$lib/layers/drawBinding";
import { VIEW_POSITIONS, Workspace } from "../workspace.svelte";
import { DistanceLines, Line } from "$lib/layers/distanceLines.svelte";
import {
    LayerSelection,
    type Selected,
} from "$lib/layers/layerSelection.svelte";
import { BUILTIN_VIEWER_FORM_SCHEMA_NAMES } from "$lib/config/builtinFormSchemas";
import {
    formAnnotations,
    formSchemas,
    formSchemasByName,
    instances,
    modelSegmentations,
    segmentations,
} from "$lib/data/stores.svelte";
import {
    graderSegmentation,
    layersContexts,
    ME,
    modelSegmentation,
    reg,
} from "$lib/layers/testContexts";
import { storeFormOf } from "$lib/forms/testForms";
import type { Scale } from "$lib/layers/imageScale";
import { PointTool } from "$lib/viewer/tools/PointTool.svelte";
import type { SegmentMethod, ToolId } from "./registry";
import ToolOptionsBar from "./ToolOptionsBar.svelte";
import { LocalizerLines } from "$lib/layers/localizerLines.svelte";
import { ImageHistory } from "$lib/webgl/imageHistory.svelte";
import { viewerOf } from "$lib/viewer/testViewer";

vi.mock("$lib/webgl/imageRenderer", () => ({ BaseImageRenderer: class {} }));

const GRID_SCHEMA = BUILTIN_VIEWER_FORM_SCHEMA_NAMES.ETDRS_GRID;

const READ_ONLY: DrawTarget = {
    name: "AI · Vessels",
    readOnly: true,
    color: "#e5c07b",
    representation: "Binary",
    reason: "This model segmentation can't be edited. Duplicate it in the Selected pane to paint on a copy",
};

const EDITABLE: DrawTarget = {
    name: "AMD grading",
    readOnly: false,
    color: null,
    representation: "Binary",
    reason: null,
};

function drawViewport(ws: Workspace, drawTarget: DrawTarget, cursor = false) {
    const segmentationContext = { regionToolActive: false };
    ws.attachViewport(0, {
        zoomPercent: 100,
        zoomBy: vi.fn(),
        reset: vi.fn(),
        layers: {
            drawTarget,
            viewerContext: {
                image: { is2D: true, history: new ImageHistory() },
                index: 0,
                returnFocus: vi.fn(),
                keyboardCursor: { on: cursor },
            },
            mainViewerContext: { segmentationContext },
            gridDraft: { step: 1 },
            selection: new LayerSelection(),
            distance: new DistanceLines(),
        } as never,
    });
    return segmentationContext;
}

/** A viewport's segmentation state with no region box waiting. */
const NO_BOX = { segmentationContext: { regionToolActive: false } };

const STORED: Scale = {
    x: 11.2,
    y: 11.2,
    source: "stored",
    pick: { kind: "stored" },
};

/** What the ETDRS circle's bar reads, on an image with a scale. */
const CIRCLE_LAYERS = {
    scale: STORED,
    mainViewerContext: NO_BOX,
    gridDraft: { step: 1 },
    viewerContext: {
        image: {
            image_id: "inst-1",
            resolution: { x: 11.2, y: 11.2 },
            history: new ImageHistory(),
        },
        keyboardCursor: { on: false },
        returnFocus: vi.fn(),
        focus: vi.fn(),
    },
    grids: { list: () => [], scaleGrids: () => [] },
    distance: new DistanceLines(),
};

/** What G's bar reads on a B-scan. */
const ON_BSCAN = {
    gridDraft: { step: 1 },
    viewerContext: {
        image: { is3D: true, history: new ImageHistory() },
        keyboardCursor: { on: false },
    },
};

/** What a screen reader reads in an element. */
function heard(el: Element): string {
    const copy = el.cloneNode(true) as Element;
    for (const hidden of copy.querySelectorAll("[aria-hidden=true]"))
        hidden.remove();
    return copy.textContent!.replace(/\s+/g, " ").trim();
}

/** An icon button: no words on it, and `tip` in its tooltip. */
async function expectIcon(button: HTMLElement, tip: string) {
    expect(button).toHaveTextContent(/^$/);
    button.focus();
    await vi.waitFor(() =>
        expect(
            document
                .querySelector('[data-slot="tooltip-content"]')
                ?.textContent?.trim(),
        ).toBe(tip),
    );
    button.blur();
}

/** Arms a tool with one selected viewport whose layers handle carries `layers`. */
/** `inView`: in the registration view's Fixed, as R places only there. */
function armWith(tool: ToolId, layers: object, inView = false) {
    const ws = workspaceWith(inView ? 2 : 1);
    if (inView) ws.openRegistrationView(4, "img01", "img02");
    ws.attachViewport(inView ? VIEW_POSITIONS.fixed : 0, {
        zoomPercent: 100,
        zoomBy: vi.fn(),
        reset: vi.fn(),
        // A getter in `layers` stays one, so a test can change what it reads.
        layers: Object.defineProperties(
            {
                viewerContext: {
                    image: {
                        image_id: "inst-1",
                        width: 100,
                        history: new ImageHistory(),
                    },
                    index: 0,
                    viewerSize: { width: 100 },
                    setIndex: vi.fn(),
                    focusPoint: vi.fn(),
                    returnFocus: vi.fn(),
                    keyboardCursor: { on: false },
                },
                mainViewerContext: NO_BOX,
                gridDraft: { step: 1 },
                selection: new LayerSelection(),
                distance: new DistanceLines(),
            },
            Object.getOwnPropertyDescriptors(layers),
        ) as never,
    });
    ws.arm(tool);
    const context = workspaceContext(ws);
    context.set("globalContext", { user: { id: ME }, canEdit: () => true });
    return { ws, ...render(ToolOptionsBar, { context }) };
}

beforeEach(() => mockWidth({ md: true, xlg: true }));

describe("ToolOptionsBar", () => {
    it("names Zoom, shows the selected viewport's zoom and steps it", async () => {
        const ws = workspaceWith(2);
        const zoomBy = vi.fn();
        ws.attachViewport(0, { zoomPercent: 150, zoomBy, reset: vi.fn() });
        ws.arm("zoom");
        const { container } = render(ToolOptionsBar, {
            context: workspaceContext(ws),
        });
        expect(screen.getByText("Zoom")).toBeInTheDocument();
        expect(screen.getByText("150 %")).toBeInTheDocument();
        await fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
        expect(zoomBy).toHaveBeenLastCalledWith(1.25);
        await fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
        expect(zoomBy).toHaveBeenLastCalledWith(0.8);
        await expectNoAxeViolations(container);
    });

    it("shows the keyboard cursor's keys after the tool while it is on", () => {
        const ws = workspaceWith(1);
        ws.attachViewport(0, {
            zoomPercent: 100,
            zoomBy: vi.fn(),
            reset: vi.fn(),
            layers: {
                selection: new LayerSelection(),
                distance: new DistanceLines(),
                mainViewerContext: NO_BOX,
                gridDraft: { step: 1 },
                viewerContext: {
                    image: { history: new ImageHistory() },
                    keyboardCursor: { on: true },
                },
            } as never,
        });
        ws.arm("zoom");
        render(ToolOptionsBar, { context: workspaceContext(ws) });
        expect(
            screen.getByText("Arrows move · Space clicks · Esc leaves"),
        ).toBeInTheDocument();
    });

    it("starts on the Cursor; Keys lists its keys and those that work with any tool, and leaves focus on Keys", async () => {
        render(ToolOptionsBar, { context: workspaceContext(workspaceWith(1)) });
        expect(screen.getByText("Cursor")).toBeInTheDocument();
        const keys = screen.getByRole("button", { name: "Keys" });
        keys.focus();
        await fireEvent.click(keys);
        const dialog = await screen.findByRole("dialog", { name: "Keys" });
        expect(
            within(dialog)
                .getAllByRole("heading")
                .map((h) => h.textContent?.trim()),
        ).toEqual(["Cursor", "With any tool"]);
        expect(within(dialog).getByText("Localizer lines")).toBeInTheDocument();
        expect(
            within(dialog).getByRole("row", { name: /^Esc/ }),
        ).toHaveTextContent(
            "Take back one step: cancel, back to the Cursor, deselect, leave the registration view",
        );
        expect(keys).toHaveFocus();
    });

    it("with the keyboard cursor on and Segment armed, Keys lists the cursor's keys first", async () => {
        const ws = workspaceWith(1);
        drawViewport(ws, EDITABLE, true);
        ws.arm("segment");
        render(ToolOptionsBar, { context: workspaceContext(ws) });
        await fireEvent.click(screen.getByRole("button", { name: "Keys" }));
        const dialog = await screen.findByRole("dialog", { name: "Keys" });
        expect(
            within(dialog)
                .getAllByRole("heading")
                .map((h) => h.textContent?.trim()),
        ).toEqual(["Keyboard cursor", "With any tool"]);
        expect(within(dialog).getByText("Leave")).toBeInTheDocument();
    });

    it("R in the view says on row 2 why a colleague's registration can't take points", () => {
        armWith(
            "registration",
            {
                pointTarget: {
                    id: 640,
                    canEdit: false,
                    reason: "Another grader's registration can't be edited.",
                },
            },
            true,
        );
        expect(screen.getByRole("status")).toHaveTextContent(
            "Another grader's registration can't be edited.",
        );
    });

    it("keeps R's reason it can't act visible while the keyboard cursor is on", () => {
        const ws = workspaceWith(1);
        ws.attachViewport(0, {
            zoomPercent: 100,
            zoomBy: vi.fn(),
            reset: vi.fn(),
            layers: {
                selection: new LayerSelection(),
                distance: new DistanceLines(),
                pointTarget: {
                    id: null,
                    canEdit: false,
                    reason: "Registration works on a fundus or en-face image. Select one.",
                },
                mainViewerContext: NO_BOX,
                gridDraft: { step: 1 },
                viewerContext: {
                    image: { history: new ImageHistory() },
                    keyboardCursor: { on: true },
                },
            } as never,
        });
        ws.arm("registration");
        render(ToolOptionsBar, { context: workspaceContext(ws) });
        expect(screen.getByRole("status")).toHaveTextContent(
            "Registration works on a fundus or en-face image. Select one.",
        );
    });

    it("names the selected viewport's target", async () => {
        const ws = workspaceWith(1);
        drawViewport(ws, EDITABLE);
        ws.arm("segment");
        const { container } = render(ToolOptionsBar, {
            context: workspaceContext(ws),
        });
        expect(screen.getByText("AMD grading")).toBeInTheDocument();
        await expectNoAxeViolations(container);
    });

    it("Distance and the ETDRS circle name the scale and its source, tagged this image; without one, Distance measures in px and the circle says why, keeping the scale button", () => {
        armWith("distance", { scale: STORED, distance: new DistanceLines() });
        expect(
            screen.getByRole("button", { name: /11\.20 µm\/px · stored/ }),
        ).toBeInTheDocument();
        expect(screen.getByText("this image")).toBeInTheDocument();
        cleanup();
        armWith("distance", { scale: null, distance: new DistanceLines() });
        expect(
            screen.getByRole("button", { name: /No scale · lengths in px/ }),
        ).toBeInTheDocument();
        cleanup();
        armWith("circle", { scale: null });
        expect(screen.getByRole("status")).toHaveTextContent(
            "This image has no scale. Pick one in Scale.",
        );
        expect(
            screen.getByRole("button", { name: /No scale/ }),
        ).toBeInTheDocument();
        expect(screen.getByText("this image")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /^Size/ })).toBeNull();
    });

    it("Distance's bar has no Delete, with a line selected too", () => {
        const distance = new DistanceLines();
        const line = new Line({ x: 0, y: 0 }, { x: 3, y: 4 }, 0);
        distance.add(line);
        const selection = new LayerSelection();
        selection.select({ kind: "line", line, lines: distance });
        armWith("distance", { distance, selection, scale: STORED });
        expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
    });

    it("the ETDRS circle's size is a list that follows the size and sets it", async () => {
        const ws = workspaceWith(1);
        ws.attachViewport(0, {
            zoomPercent: 100,
            zoomBy: vi.fn(),
            reset: vi.fn(),
            layers: CIRCLE_LAYERS as never,
        });
        ws.arm("circle");
        const { container } = render(ToolOptionsBar, {
            context: workspaceContext(ws),
        });
        const list = screen.getByRole("button", { name: /^Size/ });
        expect(list).toHaveTextContent("C1");
        ws.circleSize = "I2";
        await tick();
        expect(list).toHaveTextContent("I2");
        await fireEvent.keyDown(list, { key: "Enter" });
        expect(
            (await screen.findAllByRole("option")).map((o) =>
                o.textContent?.trim(),
            ),
        ).toEqual(["C0", "C1", "C2", "I1", "I2", "O1", "O2"]);
        await fireEvent.pointerUp(screen.getByRole("option", { name: "O1" }));
        expect(ws.circleSize).toBe("O1");
        await expectNoAxeViolations(container);
    });

    it("G shows its two steps, the current one marked, and asks for that click; Radius fraction follows, and nothing to delete", async () => {
        const steps = () =>
            within(screen.getByRole("list", { name: "Steps" }))
                .getAllByRole("listitem")
                .map((item) => [
                    item.getAttribute("aria-current"),
                    heard(item),
                ]);
        const first = armWith("etdrs", { gridDraft: { step: 1 } });
        expect(steps()).toEqual([
            ["step", "1 Fovea, current"],
            [null, "2 Disc edge, to do"],
        ]);
        expect(screen.getByRole("status")).toHaveTextContent(
            "1 of 2 · Click the fovea",
        );
        expect(screen.getByText("every grid")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
        await expectNoAxeViolations(first.container);
        cleanup();

        const second = armWith("etdrs", { gridDraft: { step: 2 } });
        expect(steps()).toEqual([
            [null, "1 Fovea, done"],
            ["step", "2 Disc edge, current"],
        ]);
        expect(screen.getByRole("status")).toHaveTextContent(
            "2 of 2 · Click the disc edge · Esc cancels the grid",
        );
        await expectNoAxeViolations(second.container);
    });

    it.each([
        [1, "1 of 2 · Arrows move, Space places the fovea"],
        [
            2,
            "2 of 2 · Arrows move, Space places the disc edge · Esc cancels the grid",
        ],
    ])(
        "with the keyboard cursor on, G says how to place from the keyboard at step %i",
        (step, text) => {
            armWith("etdrs", {
                gridDraft: { step },
                viewerContext: {
                    image: { is3D: false, history: new ImageHistory() },
                    keyboardCursor: { on: true },
                },
            });
            expect(screen.getByRole("status")).toHaveTextContent(text);
        },
    );

    it("G and the circle set the radius fraction on commit; it stays beside G's reason, and so do the steps", async () => {
        const { unmount } = armWith("etdrs", { gridDraft: { step: 1 } });
        const field = screen.getByLabelText("Radius fraction");
        await fireEvent.input(field, { target: { value: "0.9" } });
        await fireEvent.change(field);
        expect(field).toHaveValue(0.9);
        for (const bad of ["", "1.5"]) {
            await fireEvent.input(field, { target: { value: bad } });
            await fireEvent.keyDown(field, { key: "Enter" });
            expect(field).toHaveValue(0.9);
        }
        unmount();

        armWith("etdrs", ON_BSCAN);
        expect(screen.getByRole("status")).toHaveTextContent(
            "An ETDRS grid goes on a fundus or en-face image, not a B-scan.",
        );
        expect(screen.getByLabelText("Radius fraction")).toBeInTheDocument();
        expect(screen.getByRole("list", { name: "Steps" })).toBeInTheDocument();
        cleanup();

        armWith("circle", { scale: STORED });
        expect(screen.getByLabelText("Radius fraction")).toBeInTheDocument();
        expect(screen.getByText("every grid")).toBeInTheDocument();
    });

    describe.each([
        ["etdrs", { gridDraft: { step: 1 } }] as const,
        ["circle", { scale: STORED }] as const,
    ])("Radius fraction on the %s bar", (tool, layers) => {
        /** The field, and a stand-in for the image that takes the focus. */
        function renderField() {
            const image = document.body.appendChild(
                document.createElement("div"),
            );
            image.tabIndex = 0;
            onTestFinished(() => image.remove());
            const { viewerContext } = CIRCLE_LAYERS;
            const { ws } = armWith(tool, {
                ...layers,
                viewerContext: { ...viewerContext, focus: () => image.focus() },
            });
            const field = screen.getByLabelText("Radius fraction");
            field.focus();
            return { ws, image, field };
        }
        const type = (field: HTMLElement, value: string) =>
            fireEvent.input(field, { target: { value } });

        it("Esc puts back a number that isn't applied and goes to the image, with the tool still armed", async () => {
            const { ws, image, field } = renderField();
            await type(field, "0.7");
            await fireEvent.keyDown(field, { key: "Escape" });
            expect(field).toHaveValue(0.85);
            expect(image).toHaveFocus();
            expect(ws.etdrsFraction).toBe(0.85);
            expect(ws.armedTool).toBe(tool);
        });

        it("Enter applies and stays in the field; Esc then keeps the new number", async () => {
            const { ws, image, field } = renderField();
            await type(field, "0.7");
            await fireEvent.keyDown(field, { key: "Enter" });
            expect(ws.etdrsFraction).toBe(0.7);
            expect(field).toHaveFocus();
            await fireEvent.keyDown(field, { key: "Escape" });
            expect(field).toHaveValue(0.7);
            expect(ws.etdrsFraction).toBe(0.7);
            expect(image).toHaveFocus();
        });

        it("focus, a click and Enter each select the number, so the next one typed replaces it", async () => {
            const { field } = renderField();
            // A number field has no selectionStart, so this notes the text each selection covers.
            const selected: string[] = [];
            vi.spyOn(field as HTMLInputElement, "select").mockImplementation(
                function (this: HTMLInputElement) {
                    selected.push(this.value);
                },
            );
            field.blur();
            field.focus();
            expect(selected).toEqual(["0.85"]);
            await fireEvent.click(field);
            expect(selected).toEqual(["0.85", "0.85"]);
            await type(field, "0.70");
            await fireEvent.keyDown(field, { key: "Enter" });
            // The number as applied: writing it after the selection would drop the selection.
            expect(selected).toEqual(["0.85", "0.85", "0.7"]);
        });

        it("says what it applies to and its range", () => {
            const { field } = renderField();
            expect(field).toHaveAccessibleDescription("every grid, 0.01 to 1");
            expect(field).toHaveAttribute("title", "every grid, 0.01 to 1");
        });
    });

    it("Dilate / Erode and Questionable are checkboxes that turn the option on", async () => {
        const ws = workspaceWith(1);
        drawViewport(ws, EDITABLE);
        ws.arm("segment");
        render(ToolOptionsBar, { context: workspaceContext(ws) });
        await fireEvent.click(
            screen.getByRole("checkbox", { name: "Dilate / Erode" }),
        );
        await fireEvent.click(
            screen.getByRole("checkbox", { name: "Questionable" }),
        );
        expect([ws.dilateErode, ws.questionable]).toEqual([true, true]);
    });
});

describe("ToolOptionsBar's method switch", () => {
    const method = (name: string) =>
        within(screen.getByRole("group", { name: "Method" })).getByRole(
            "radio",
            { name },
        );
    function renderSegment(target: DrawTarget) {
        const ws = workspaceWith(1);
        drawViewport(ws, target);
        ws.arm("segment");
        return {
            ws,
            ...render(ToolOptionsBar, { context: workspaceContext(ws) }),
        };
    }

    it("shows Brush, Polygon and Enhance as icons with their keys, and a pick switches the method and its settings", async () => {
        const { ws, container } = renderSegment({
            ...EDITABLE,
            representation: "Probability",
        });
        expect(
            within(screen.getByRole("group", { name: "Method" }))
                .getAllByRole("radio")
                .map((r) => [
                    r.getAttribute("aria-label"),
                    r.getAttribute("aria-keyshortcuts"),
                    r.textContent?.trim(),
                ]),
        ).toEqual([
            ["Brush", "B", ""],
            ["Polygon", "L", ""],
            ["Enhance", "E", ""],
        ]);
        expect(method("Brush")).toBeChecked();
        await fireEvent.click(method("Enhance"));
        expect([ws.armedTool, ws.method]).toEqual(["segment", "enhance"]);
        expect(method("Enhance")).toBeChecked();
        expect(
            screen.getByRole("radio", { name: "Increase" }),
        ).toBeInTheDocument();
        await fireEvent.click(method("Polygon"));
        expect(ws.method).toBe("polygon");
        expect(screen.queryByRole("slider", { name: "Size" })).toBeNull();
        await expectNoAxeViolations(container);
    });

    /** Row 1's options, left to right. */
    const settings = (container: Element) =>
        [...container.querySelectorAll("[data-option]")].map((el) =>
            el.getAttribute("data-option"),
        );

    it.each([
        ["Brush", ["paintErase", "questionable", "size", "dilateErode"]],
        ["Polygon", ["paintErase", "questionable", "dilateErode"]],
        ["Enhance", ["increaseDecrease", "size", "hardness", "pressure"]],
    ])(
        "%s's settings follow the method, what a stroke writes first",
        async (name, after) => {
            const { container } = renderSegment({
                ...EDITABLE,
                representation: "Probability",
            });
            await fireEvent.click(method(name));
            expect(settings(container)).toEqual(["method", ...after]);
        },
    );

    it.each([
        ["Brush", "Paint", "Erase"],
        ["Enhance", "Increase", "Decrease"],
    ])(
        "with %s, %s and %s are icons with their names and X in tooltips",
        async (name, add, remove) => {
            const { ws, container } = renderSegment({
                ...EDITABLE,
                representation: "Probability",
            });
            await fireEvent.click(method(name));
            for (const option of [add, remove]) {
                const radio = screen.getByRole("radio", { name: option });
                expect(radio.textContent?.trim()).toBe("");
                expect(radio.querySelector("svg")).not.toBeNull();
                radio.focus();
                await vi.waitFor(() =>
                    expect(
                        document.querySelector('[data-slot="tooltip-content"]'),
                    ).toHaveTextContent(new RegExp(`^${option}\\s*X$`)),
                );
            }
            await fireEvent.click(screen.getByRole("radio", { name: remove }));
            expect(ws.remove).toBe(true);
            await expectNoAxeViolations(container);
        },
    );

    it("gives a method's name and key in its tooltip", async () => {
        renderSegment(EDITABLE);
        method("Polygon").focus();
        await vi.waitFor(() =>
            expect(
                document.querySelector('[data-slot="tooltip-content"]'),
            ).toHaveTextContent(/^Polygon\s*L$/),
        );
    });

    it("greys out Enhance on a target that isn't a probability segmentation: it keeps its place, says why and can't be picked", async () => {
        const { ws, container } = renderSegment(EDITABLE);
        const enhance = method("Enhance");
        const why = "Enhance works on probability segmentations only";
        expect(enhance).toHaveAttribute("aria-disabled", "true");
        expect(method("Brush")).not.toHaveAttribute("aria-disabled");
        expect(enhance).toHaveAccessibleDescription(why);
        enhance.focus();
        expect(enhance).toHaveFocus();
        await vi.waitFor(() =>
            expect(
                document.querySelector('[data-slot="tooltip-content"]'),
            ).toHaveTextContent(new RegExp(`^Enhance\\s*E\\s*${why}$`)),
        );
        await fireEvent.click(enhance);
        expect(ws.method).toBe("brush");
        expect(method("Brush")).toBeChecked();
        await expectNoAxeViolations(container);
    });

    it("stays, without the settings, while Segment can't act", () => {
        renderSegment(READ_ONLY);
        expect(method("Brush")).toBeChecked();
        expect(screen.queryByRole("radio", { name: "Paint" })).toBeNull();
        expect(screen.queryByRole("checkbox")).toBeNull();
    });
});

/** Segment's bar on a real segmentation state whose target has three classes. */
function segmentOnClasses(
    representation: "MultiClass" | "MultiLabel" | "Binary" | "Probability",
    method: SegmentMethod = "brush",
) {
    const ws = workspaceWith(1);
    const ctx = layersContexts();
    const { segmentationContext } = ctx;
    const target = graderSegmentation(1, ME, "AMD grading", {
        data_representation: representation,
        feature: {
            id: 101,
            name: "AMD grading",
            subfeatures: [
                { index: 0, name: "Background" },
                { index: 1, name: "Drusen" },
                { index: 2, name: "Pigment" },
                { index: 3, name: "Atrophy" },
            ],
        },
    } as never);
    segmentations.set(1, target);
    segmentationContext.activateSegmentationItem(
        segmentationContext.getSegmentationItem(target),
    );
    const image = document.body.appendChild(document.createElement("div"));
    image.tabIndex = -1;
    ws.attachViewport(0, {
        zoomPercent: 100,
        zoomBy: vi.fn(),
        reset: vi.fn(),
        layers: {
            mainViewerContext: ctx.mainViewerContext,
            gridDraft: { step: 1 },
            selection: ctx.selection,
            distance: ctx.distance,
            viewerContext: {
                ...ctx.viewerContext,
                keyboardCursor: { on: false },
                focus: () => image.focus(),
            },
            get drawTarget() {
                return drawBinding({
                    viewport: 1,
                    segmentation:
                        segmentationContext.segmentationItem?.segmentation ??
                        null,
                    color: null,
                    activeIndices: segmentationContext.activeIndices,
                    method: ws.method,
                    canEdit: () => true,
                    creating: segmentationContext.creating,
                });
            },
        } as never,
    });
    ws.arm("segment", method);
    return {
        ws,
        image,
        segmentationContext,
        ...render(ToolOptionsBar, { context: workspaceContext(ws) }),
    };
}

describe("Segment's Class field", () => {
    const field = () => screen.getByRole("combobox", { name: "Class" });
    const options = () =>
        within(screen.getByRole("listbox", { name: "Class" })).getAllByRole(
            "option",
        );
    const option = (name: string) => screen.getByRole("option", { name });
    async function open() {
        field().focus();
        await fireEvent.keyDown(field(), { key: "Enter" });
        await screen.findByRole("listbox", { name: "Class" });
    }
    const byMouse = (name: string) =>
        fireEvent.pointerUp(option(name), { button: 0, pointerType: "mouse" });
    afterEach(() => {
        cleanup();
        segmentations.clear();
        document.body.replaceChildren();
    });

    it.each(["Binary", "Probability"] as const)(
        "isn't there for a %s target",
        (representation) => {
            segmentOnClasses(representation);
            expect(screen.queryByRole("combobox")).toBeNull();
        },
    );

    it("comes right after the target, which no longer names the class", () => {
        const { container } = segmentOnClasses("MultiClass");
        expect(container.querySelector("[data-slot=target]")).toHaveTextContent(
            /^AMD grading$/,
        );
        expect(
            [...container.querySelectorAll("[data-option]")]
                .slice(0, 2)
                .map((el) => el.getAttribute("data-option")),
        ).toEqual(["class", "method"]);
        expect(screen.getAllByText("Drusen")).toHaveLength(1);
        expect(field()).toHaveClass("h-6");
    });

    it("for a multi-class target lists the classes with their colours, and a pick sets the one to paint", async () => {
        const { segmentationContext } = segmentOnClasses("MultiClass");
        expect(field()).toHaveTextContent(/^Drusen$/);
        await open();
        expect(options().map((o) => o.textContent?.trim())).toEqual([
            "Drusen",
            "Pigment",
            "Atrophy",
        ]);
        expect(
            options().map(
                (o) =>
                    o.querySelector<HTMLElement>("[data-slot=class-chip]")
                        ?.style.backgroundColor,
            ),
        ).toEqual(["rgb(0, 82, 204)", "rgb(44, 160, 44)", "rgb(255, 25, 255)"]);
        expect(option("Drusen")).toHaveAttribute("aria-selected", "true");
        await byMouse("Pigment");
        expect(segmentationContext.activeIndices).toBe(2);
        expect(field()).toHaveTextContent(/^Pigment$/);
    });

    it("for a multi-label target starts on label 1, ticks and unticks with the list open, and names the ticked ones in order", async () => {
        const { segmentationContext } = segmentOnClasses("MultiLabel");
        expect(field()).toHaveTextContent(/^Drusen$/);
        await open();
        expect(option("Drusen")).toHaveAttribute("aria-selected", "true");
        await byMouse("Atrophy");
        await byMouse("Pigment");
        expect(segmentationContext.activeIndices).toEqual([1, 2, 3]);
        await byMouse("Drusen");
        expect(segmentationContext.activeIndices).toEqual([2, 3]);
        expect(options()).toHaveLength(3);
        // The names alone: no count and no button that clears all.
        expect(field()).toHaveTextContent(/^Pigment, Atrophy$/);
        expect(screen.queryByRole("button", { name: /clear/i })).toBeNull();
    });

    it("stays with the method switch while no label is ticked, and row 2 says why", async () => {
        const { container, segmentationContext } =
            segmentOnClasses("MultiLabel");
        segmentationContext.activeIndices = [];
        await tick();
        expect(
            [...container.querySelectorAll("[data-option]")].map((el) =>
                el.getAttribute("data-option"),
            ),
        ).toEqual(["class", "method"]);
        expect(screen.getByRole("status")).toHaveTextContent(
            "No class is chosen. Choose one in Class to paint",
        );
    });

    it.each([
        ["MultiClass", 3],
        ["MultiLabel", [3]],
    ] as const)(
        "for %s follows a class picked on the image",
        async (representation, picked) => {
            const { segmentationContext } = segmentOnClasses(representation);
            segmentationContext.activeIndices = picked as never;
            await tick();
            expect(field()).toHaveTextContent(/^Atrophy$/);
        },
    );

    it("shows its whole text in a tooltip on focus", async () => {
        const { segmentationContext } = segmentOnClasses("MultiLabel");
        segmentationContext.activeIndices = [1, 3];
        await tick();
        field().focus();
        await vi.waitFor(() =>
            expect(
                document.querySelector('[data-slot="tooltip-content"]'),
            ).toHaveTextContent(/^Drusen, Atrophy$/),
        );
    });

    it("gives the image the focus after a multi-class pick, by mouse or keyboard, the same class too", async () => {
        const { image } = segmentOnClasses("MultiClass");
        await open();
        // In a browser a press in the list takes the focus there.
        screen.getByRole("listbox").focus();
        await byMouse("Pigment");
        await vi.waitFor(() => expect(image).toHaveFocus());
        await open();
        await fireEvent.keyDown(field(), { key: "Enter" });
        await vi.waitFor(() => expect(image).toHaveFocus());
    });

    it("gives the image the focus when the multi-label list closes, not before", async () => {
        const { image } = segmentOnClasses("MultiLabel");
        await open();
        await byMouse("Pigment");
        await tick();
        expect(field()).toHaveFocus();
        await fireEvent.keyDown(field(), { key: "Escape" });
        await vi.waitFor(() => expect(image).toHaveFocus());
        expect(screen.queryByRole("listbox")).toBeNull();
    });

    it("leaves the focus where Tab takes it", async () => {
        const { image } = segmentOnClasses("MultiLabel");
        const after = document.body.appendChild(
            document.createElement("button"),
        );
        await open();
        // As a browser does: the list closes on the key, then the focus moves.
        fireEvent.keyDown(field(), { key: "Tab" });
        after.focus();
        await vi.waitFor(() =>
            expect(screen.queryByRole("listbox")).toBeNull(),
        );
        await new Promise((done) => setTimeout(done, 50));
        expect(after).toHaveFocus();
        expect(image).not.toHaveFocus();
    });

    it.each(["MultiClass", "MultiLabel"] as const)(
        "has no axe violations with the %s list open",
        async (representation) => {
            segmentOnClasses(representation);
            await open();
            await expectNoAxeViolations(document.body);
        },
    );
});

describe("ToolOptionsBar's two rows", () => {
    /** The elements in document order. */
    function inOrder(...els: Element[]) {
        return els.every(
            (el, i) =>
                i === 0 ||
                (els[i - 1].compareDocumentPosition(el) &
                    Node.DOCUMENT_POSITION_FOLLOWING) !==
                    0,
        );
    }

    it("row 1 runs name, viewport number, target, settings, actions, Keys; row 2 follows", () => {
        armWith("distance", { scale: STORED });
        expect(
            inOrder(
                screen.getByText("Distance"),
                screen.getByText("Viewport 1"),
                screen.getByRole("button", { name: /11\.20 µm\/px/ }),
                screen.getByRole("button", { name: "Keys" }),
                screen.getByRole("status"),
            ),
        ).toBe(true);
        cleanup();
        armWith(
            "registration",
            {
                pointTarget: { id: 4, canEdit: true, reason: null },
                pointTool: new PointTool(),
                pairs: {
                    text: "Pair 1 of 1",
                    canStep: () => false,
                    half: null,
                    complete: 1,
                    indices: [0],
                    cantDelete: null,
                },
            },
            true,
        );
        expect(
            inOrder(
                screen.getByText("Registration"),
                screen.getByText("Fixed"),
                screen.getByRole("group", { name: "Pairs" }),
                screen.getByRole("button", { name: "Delete pair" }),
                screen.getByRole("button", { name: "Keys" }),
                screen.getByRole("status"),
            ),
        ).toBe(true);
        cleanup();
        armWith("etdrs", { gridDraft: { step: 1 } });
        expect(
            inOrder(
                screen.getByText("ETDRS grid"),
                screen.getByText("Viewport 1"),
                screen.getByRole("list", { name: "Steps" }),
                screen.getByLabelText("Radius fraction"),
                screen.getByRole("button", { name: "Keys" }),
                screen.getByRole("status"),
            ),
        ).toBe(true);
    });

    it("names the selected viewport for a tool that acts in it, and Fixed or Moving in the registration view, whose Undo is the view's", async () => {
        const ws = workspaceWith(2, { layout: "1x2" });
        render(ToolOptionsBar, { context: workspaceContext(ws) });
        ws.arm("segment");
        ws.select(1);
        expect(await screen.findByText("Viewport 2")).toBeInTheDocument();
        const named = (name: string) => screen.getByRole("button", { name });
        expect(named("Undo in viewport 2")).toBeInTheDocument();
        ws.openRegistrationView(12, "img01", null);
        expect(await screen.findByText("Moving")).toBeInTheDocument();
        expect(named("Undo in the registration view")).toBeInTheDocument();
        expect(screen.queryByText("Viewport 2")).toBeNull();
    });

    it("the Cursor and Cross-hair name no viewport and tip what they do", () => {
        armWith("cursor", {});
        expect(
            screen.getByText(
                "Drag to pan · click a line, grid, point or mask to select it",
            ),
        ).toBeInTheDocument();
        expect(screen.queryByText("Viewport 1")).toBeNull();
        cleanup();
        armWith("crosshair", {});
        expect(
            screen.getByText(
                "Click or drag to set the cross-hair in every registered viewport",
            ),
        ).toBeInTheDocument();
        expect(screen.queryByText("Viewport 1")).toBeNull();
    });

    it.each(["cursor", "etdrs", "crosshair"] as const)(
        "Undo and Redo sit just before Keys with %s, with nothing to take back",
        (tool) => {
            armWith(tool, tool === "etdrs" ? ON_BSCAN : {});
            const undo = screen.getByRole("button", {
                name: "Undo in viewport 1",
            });
            const redo = screen.getByRole("button", {
                name: "Redo in viewport 1",
            });
            const buttons = screen.getAllByRole("button");
            expect(buttons.slice(-3)).toEqual([
                undo,
                redo,
                screen.getByRole("button", { name: "Keys" }),
            ]);
            expect(undo).toHaveAttribute("aria-disabled", "true");
            expect(redo).toHaveAttribute("aria-disabled", "true");
        },
    );

    it("warns from the moment a tool that can't act is armed, and drops the warning with its tool", async () => {
        const ws = workspaceWith(1);
        drawViewport(ws, READ_ONLY);
        const { container } = render(ToolOptionsBar, {
            context: workspaceContext(ws),
        });
        // The live region is there before the warning, and a tip isn't in it.
        const live = screen.getByRole("status");
        expect(screen.getByText(/^Drag to pan/)).toBeInTheDocument();
        expect(live).toBeEmptyDOMElement();

        ws.arm("segment");
        await tick();
        expect(live).toHaveTextContent(READ_ONLY.reason!);
        // Row 1 ends with Keys, so the reason is on row 2.
        expect(
            inOrder(
                screen.getByRole("button", { name: "Keys" }),
                screen.getByText(READ_ONLY.reason!),
            ),
        ).toBe(true);
        expect(screen.queryByText(/^Drag to paint/)).toBeNull();
        await expectNoAxeViolations(container);

        ws.arm("cursor");
        await tick();
        expect(live).toBeEmptyDOMElement();
    });

    it.each([
        [
            "brush",
            "Drag to paint · X switches Paint and Erase · [ ] or Alt + wheel sizes the brush",
            "Drag to erase · X switches Paint and Erase · [ ] or Alt + wheel sizes the brush",
        ],
        [
            "polygon",
            "Drag round an area to fill it · X switches Paint and Erase · Esc drops the outline",
            "Drag round an area to erase it · X switches Paint and Erase · Esc drops the outline",
        ],
        [
            "enhance",
            "Drag to increase the values · X switches Increase and Decrease · [ ] or Alt + wheel sizes the brush",
            "Drag to decrease the values · X switches Increase and Decrease · [ ] or Alt + wheel sizes the brush",
        ],
    ] as const)(
        "with %s the tip says what a drag does now, as the switch does",
        async (method, add, remove) => {
            const ws = workspaceWith(1);
            drawViewport(ws, { ...EDITABLE, representation: "Probability" });
            ws.arm("segment", method);
            render(ToolOptionsBar, { context: workspaceContext(ws) });
            expect(screen.getByText(add)).toBeInTheDocument();
            ws.remove = true;
            expect(await screen.findByText(remove)).toBeInTheDocument();
        },
    );

    it("on an OCT the tip names the B-scan, and follows it", async () => {
        const ws = new Workspace();
        const viewerContext = viewerOf("bscan", { workspace: ws });
        viewerContext.setIndex(25);
        ws.attachViewport(0, {
            zoomPercent: 100,
            zoomBy: vi.fn(),
            reset: vi.fn(),
            layers: {
                viewerContext,
                mainViewerContext: NO_BOX,
                gridDraft: { step: 1 },
                drawTarget: EDITABLE,
                selection: new LayerSelection(),
                distance: new DistanceLines(),
            } as never,
        });
        ws.arm("segment");
        render(ToolOptionsBar, { context: workspaceContext(ws) });
        expect(
            screen.getByText(/^Drag to paint on B-scan 26 · X switches/),
        ).toBeInTheDocument();
        viewerContext.setIndex(26);
        expect(
            await screen.findByText(/^Drag to paint on B-scan 27 · X switches/),
        ).toBeInTheDocument();
    });

    it("instructs while a region box waits or a line has only its start", async () => {
        const ws = workspaceWith(1);
        const box = drawViewport(ws, READ_ONLY);
        ws.arm("segment");
        box.regionToolActive = true;
        render(ToolOptionsBar, { context: workspaceContext(ws) });
        expect(screen.getByRole("status")).toHaveTextContent(
            "Drag a box, or click two corners · Esc cancels",
        );
        cleanup();

        const distance = new DistanceLines();
        armWith("distance", { distance, scale: STORED });
        expect(screen.getByRole("status")).toBeEmptyDOMElement();
        const line = new Line({ x: 0, y: 0 }, { x: 0, y: 0 }, 0);
        distance.add(line);
        distance.drawing = line;
        await tick();
        expect(screen.getByRole("status")).toHaveTextContent(
            "Click where the line ends · Esc cancels",
        );
        distance.drawing = undefined;
        await tick();
        expect(screen.getByRole("status")).toBeEmptyDOMElement();
    });

    it("a warning and an instruction take Carbon's low-contrast colours, and every kind wraps", () => {
        const wraps = (el: HTMLElement) => {
            expect(el).toHaveClass("whitespace-normal");
            expect(el).not.toHaveClass("truncate");
        };
        armWith("circle", { scale: null });
        const warning = screen.getByText(/^This image has no scale/);
        wraps(warning);
        expect(warning).toHaveClass(
            "bg-notification-background-warning",
            "border-l-support-warning",
        );
        cleanup();

        const distance = new DistanceLines();
        distance.drawing = new Line({ x: 0, y: 0 }, { x: 0, y: 0 }, 0);
        armWith("distance", { distance, scale: STORED });
        const instruction = screen.getByText(/^Click where the line ends/);
        wraps(instruction);
        expect(instruction).toHaveClass(
            "bg-notification-background-info",
            "border-l-support-info",
        );
        cleanup();

        armWith("cursor", {});
        wraps(screen.getByText(/^Drag to pan/));
    });

    it("names the armed tool for assistive technology apart from its visible name", () => {
        armWith("zoom", {});
        expect(screen.getByText("Zoom")).toHaveAttribute("aria-hidden", "true");
        expect(screen.getByText("Armed tool: Zoom")).not.toHaveAttribute(
            "aria-hidden",
        );
    });
});

/** The bar with a form's question on OCT volumes armed, over a viewport with two of its points. */
function renderFormPoints(
    is3D: boolean,
    { armBrush = false, canEdit = true } = {},
) {
    const ws = workspaceWith(1);
    storeFormOf("img01");
    const tool = new PointTool({ coordinateSpace: "volume" });
    tool.points = [
        { x: 1, y: 2, index: 4 },
        { x: 5, y: 6, index: 7 },
    ];
    ws.attachViewport(0, {
        zoomPercent: 100,
        zoomBy: vi.fn(),
        reset: vi.fn(),
        layers: {
            selection: new LayerSelection(),
            distance: new DistanceLines(),
            mainViewerContext: NO_BOX,
            gridDraft: { step: 1 },
            viewerContext: {
                image: {
                    image_id: "img01",
                    is3D,
                    width: 100,
                    history: new ImageHistory(),
                },
                viewerSize: { width: 100 },
                setIndex: vi.fn(),
                focusPoint: vi.fn(),
                keyboardCursor: { on: false },
                returnFocus: vi.fn(),
            },
            formPointTool: tool,
            drawTarget: EDITABLE,
        } as never,
    });
    if (armBrush) ws.arm("segment");
    pointArming.session = {
        key: "form:9101:lesions",
        formId: 9101,
        label: "Lesion points",
        form: "AMD lesion points #9101",
        analysis: { coordinateSpace: "volume" },
        canEdit,
    } as never;
    return render(ToolOptionsBar, { context: workspaceContext(ws) });
}

function endFormPoints() {
    pointArming.session = null;
    formAnnotations.clear();
    formSchemas.clear();
    instances.clear();
}

describe("ToolOptionsBar when short", () => {
    afterEach(() => {
        vi.restoreAllMocks();
        endFormPoints();
    });

    /** The options in the bar's row, not those in More. */
    function rowOptions(bar: Element) {
        return [...bar.querySelectorAll("[data-option]")].filter(
            (el) => !el.closest("[role=dialog]"),
        );
    }

    // jsdom has no layout: the bar is `px` wide, each option in its row takes 100 px, and the target and Class `target` px each or, once cut, their least width. A wrapped row fits.
    function barWidth(px: number, target = 0) {
        const isBar = (el: Element) => el.matches("[data-slot=tool-options]");
        vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(
            function (this: Element) {
                return isBar(this) ? px : 0;
            },
        );
        vi.spyOn(Element.prototype, "scrollWidth", "get").mockImplementation(
            function (this: Element) {
                if (!isBar(this)) return 0;
                const row = this.querySelector<HTMLElement>("[role=toolbar]");
                if (row?.style.flexWrap === "wrap") return px;
                const wide = (el: HTMLElement | null) =>
                    parseInt(el?.style.minWidth || String(target));
                return rowOptions(this).reduce(
                    (sum, el) =>
                        sum +
                        (el === classIn(this) ? wide(classIn(this)) : 100),
                    wide(targetIn(this)),
                );
            },
        );
        vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
            () => ({ ...new DOMRect(), width: target }) as DOMRect,
        );
    }

    const targetIn = (container: Element) =>
        container.querySelector<HTMLElement>("[data-slot=target]");

    const classIn = (container: Element) =>
        container.querySelector<HTMLElement>("[data-option=class]");

    function inRow(container: Element) {
        const bar = container.querySelector("[data-slot=tool-options]")!;
        return rowOptions(bar).map((el) => el.getAttribute("data-option"));
    }

    function renderBrush(px: number, target: DrawTarget = EDITABLE) {
        barWidth(px);
        const ws = workspaceWith(1);
        drawViewport(ws, target);
        ws.arm("segment");
        return {
            ws,
            ...render(ToolOptionsBar, { context: workspaceContext(ws) }),
        };
    }

    /** The circle's bar so short that only Scale stays in the row. */
    function renderShortCircle(px = 150) {
        barWidth(px);
        const ws = workspaceWith(1);
        ws.attachViewport(0, {
            zoomPercent: 100,
            zoomBy: vi.fn(),
            reset: vi.fn(),
            layers: CIRCLE_LAYERS as never,
        });
        ws.arm("circle");
        return {
            ws,
            ...render(ToolOptionsBar, { context: workspaceContext(ws) }),
        };
    }

    async function openMore() {
        const more = await screen.findByRole("button", { name: "More" });
        more.focus();
        await fireEvent.click(more);
        return {
            more,
            popover: await screen.findByRole("dialog", { name: "More" }),
        };
    }

    /** Lets a test fire the bar's resize observer. */
    function mockResize() {
        const callbacks = new Set<(entries: never[]) => void>();
        vi.stubGlobal(
            "ResizeObserver",
            class {
                constructor(private callback: (entries: never[]) => void) {}
                observe() {
                    callbacks.add(this.callback);
                }
                unobserve() {}
                disconnect() {
                    callbacks.delete(this.callback);
                }
            },
        );
        return async (px: number) => {
            barWidth(px);
            for (const callback of [...callbacks]) callback([]);
            // Each fold takes a tick.
            for (let i = 0; i < 12; i++) await tick();
        };
    }
    afterEach(() => vi.unstubAllGlobals());

    const PROBABILITY: DrawTarget = {
        ...EDITABLE,
        representation: "Probability",
    };

    /** Segment's bar with a 300 px target, until the row holds exactly `ids`. */
    async function expectSegmentRow(
        method: SegmentMethod,
        px: number,
        ids: string[],
    ) {
        barWidth(px, 300);
        const ws = workspaceWith(1);
        drawViewport(ws, PROBABILITY);
        ws.arm("segment", method);
        const { container } = render(ToolOptionsBar, {
            context: workspaceContext(ws),
        });
        await vi.waitFor(() =>
            expect(targetIn(container)).toHaveStyle({ minWidth: "120px" }),
        );
        await vi.waitFor(() => expect(inRow(container)).toEqual(ids));
        expect(targetIn(container)).not.toHaveClass("shrink-0");
        const more = screen.queryByRole("button", { name: "More" });
        cleanup();
        return more;
    }

    it("with Segment the target cuts to 120 px before anything folds", async () => {
        const more = await expectSegmentRow("brush", 620, [
            "method",
            "paintErase",
            "questionable",
            "size",
            "dilateErode",
        ]);
        expect(more).toBeNull();
    });

    it("then Brush folds Dilate / Erode, then Size, and nothing else", async () => {
        const kept = ["method", "paintErase", "questionable"];
        await expectSegmentRow("brush", 520, [...kept, "size"]);
        await expectSegmentRow("brush", 420, kept);
        await expectSegmentRow("brush", 50, kept);
    });

    it("then Polygon folds Dilate / Erode, and nothing else", async () => {
        await expectSegmentRow("polygon", 50, [
            "method",
            "paintErase",
            "questionable",
        ]);
    });

    it("then Enhance folds Pressure, Hardness, then Size, and nothing else", async () => {
        const kept = ["method", "increaseDecrease"];
        await expectSegmentRow("enhance", 520, [...kept, "size", "hardness"]);
        await expectSegmentRow("enhance", 420, [...kept, "size"]);
        await expectSegmentRow("enhance", 320, kept);
        await expectSegmentRow("enhance", 50, kept);
    });

    it("Class cuts to 96 px once the target has cut to 120 px, before anything folds, and never folds", async () => {
        const all = ["class", "method", "paintErase", "questionable"];
        const least = (container: Element) => [
            targetIn(container)!.style.minWidth,
            classIn(container)!.style.minWidth,
        ];
        for (const [px, widths, ids] of [
            [1100, ["", ""], [...all, "size", "dilateErode"]],
            [950, ["120px", ""], [...all, "size", "dilateErode"]],
            [750, ["120px", "96px"], [...all, "size", "dilateErode"]],
            [620, ["120px", "96px"], [...all, "size"]],
            [50, ["120px", "96px"], all],
        ] as const) {
            barWidth(px, 300);
            const { container } = segmentOnClasses("MultiClass");
            await vi.waitFor(() => {
                expect(least(container)).toEqual(widths);
                expect(inRow(container)).toEqual(ids);
            });
            cleanup();
        }
    });

    it("fits again when the ticked labels change", async () => {
        barWidth(1100, 300);
        const { container, segmentationContext } =
            segmentOnClasses("MultiLabel");
        // Past the first fit.
        await new Promise((done) => setTimeout(done, 50));
        expect(classIn(container)!.style.minWidth).toBe("");
        // The names are longer now, so the same bar is too short.
        barWidth(750, 300);
        segmentationContext.activeIndices = [1, 2, 3];
        await vi.waitFor(() =>
            expect(classIn(container)!.style.minWidth).toBe("96px"),
        );
    });

    it("the scale and G's steps never fold: G folds Radius fraction; the circle folds its sizes", async () => {
        const renderTool = (px: number, tool: ToolId, layers: object) => {
            barWidth(px);
            const ws = workspaceWith(1);
            ws.attachViewport(0, {
                zoomPercent: 100,
                zoomBy: vi.fn(),
                reset: vi.fn(),
                layers: {
                    selection: new LayerSelection(),
                    distance: new DistanceLines(),
                    mainViewerContext: NO_BOX,
                    gridDraft: { step: 1 },
                    viewerContext: {
                        image: { history: new ImageHistory() },
                        keyboardCursor: { on: false },
                    },
                    ...layers,
                } as never,
            });
            ws.arm(tool);
            return render(ToolOptionsBar, { context: workspaceContext(ws) });
        };
        const narrow = renderTool(50, "etdrs", { gridDraft: { step: 1 } });
        await vi.waitFor(() => expect(inRow(narrow.container)).toEqual([]));
        expect(
            within(screen.getByRole("toolbar")).getByRole("list", {
                name: "Steps",
            }),
        ).toBeInTheDocument();
        cleanup();
        const circle = renderTool(150, "circle", { scale: STORED });
        await vi.waitFor(() =>
            expect(inRow(circle.container)).toEqual(["scale"]),
        );
    });

    it("with the Cursor the selection's name cuts to 120 px, whole in its tooltip, before its actions fold", async () => {
        const all = ["hide", "delete", "options"];
        for (const [px, width, ids] of [
            [650, "", all],
            [500, "120px", all],
            [350, "120px", ["hide", "delete"]],
            [50, "120px", []],
        ] as const) {
            // The name takes 300 px whole.
            barWidth(px, 300);
            const distance = new DistanceLines();
            const line = new Line({ x: 0, y: 0 }, { x: 3, y: 4 }, 0);
            distance.add(line);
            const selection = new LayerSelection();
            selection.select({ kind: "line", line, lines: distance });
            const { container } = armWith("cursor", {
                distance,
                selection,
                mainViewerContext: { ...NO_BOX, hidden: new Set() },
            });
            await vi.waitFor(() => {
                expect(targetIn(container)!.style.minWidth).toBe(width);
                expect(inRow(container)).toEqual(ids);
            });
            expect(targetIn(container)).toHaveAttribute("title", "Line 1");
            cleanup();
        }
    });

    it("placing a form's points, the question and form cut to 120 px, with the whole text in the tooltip, and the stepper and Delete never fold", async () => {
        barWidth(320, 300);
        const { container } = renderFormPoints(true);
        await vi.waitFor(() =>
            expect(targetIn(container)).toHaveStyle({ minWidth: "120px" }),
        );
        expect(targetIn(container)).toHaveAttribute(
            "title",
            "Lesion points · AMD lesion points #9101",
        );
        expect(inRow(container)).toEqual(["pointStep", "delete"]);
        cleanup();
        // Too narrow even then: the row wraps.
        barWidth(100, 300);
        const { container: narrow } = renderFormPoints(true);
        await vi.waitFor(() =>
            expect(within(narrow).getByRole("toolbar")).toHaveStyle({
                flexWrap: "wrap",
            }),
        );
        expect(inRow(narrow)).toEqual(["pointStep", "delete"]);
    });

    it("More and Keys are icons with their names in tooltips, however wide the bar", async () => {
        const { container } = renderShortCircle();
        await expectIcon(
            await screen.findByRole("button", { name: "More" }),
            "More",
        );
        await expectIcon(screen.getByRole("button", { name: "Keys" }), "Keys");
        await expectNoAxeViolations(container);
    });

    it("wraps when it is too narrow with every setting in More, and is one line again once wide enough", async () => {
        const resize = mockResize();
        const { container } = renderShortCircle(50);
        const row = screen.getByRole("toolbar");
        await vi.waitFor(() => expect(row).toHaveStyle({ flexWrap: "wrap" }));
        expect(inRow(container)).toEqual(["scale"]);
        expect(screen.getByRole("button", { name: "More" })).toBeVisible();
        await resize(150);
        expect(row).not.toHaveStyle({ flexWrap: "wrap" });
        expect(inRow(container)).toEqual(["scale"]);
    });

    it("below 42rem it folds before it wraps too, without the tool's name, which a screen reader still gets", async () => {
        mockWidth({ md: false, xlg: false });
        const { container } = renderShortCircle();
        await openMore();
        const row = screen.getByRole("toolbar");
        expect(row).not.toHaveStyle({ flexWrap: "wrap" });
        expect(inRow(container)).toEqual(["scale"]);
        expect(screen.queryByText("ETDRS circle")).toBeNull();
        expect(
            within(row).getByText("Armed tool: ETDRS circle"),
        ).toBeInTheDocument();
    });

    it("an edited Radius fraction takes Esc, which puts the number back; a second Esc is free for the open panel", async () => {
        armWith("circle", CIRCLE_LAYERS);
        const field = screen.getByRole("spinbutton", {
            name: "Radius fraction",
        });
        const before = (field as HTMLInputElement).value;
        await fireEvent.input(field, { target: { value: "0.9" } });
        // False when the key was handled.
        expect(await fireEvent.keyDown(field, { key: "Escape" })).toBe(false);
        expect(field).toHaveValue(Number(before));
        expect(await fireEvent.keyDown(field, { key: "Escape" })).toBe(true);
    });

    it("doesn't fit again when only its height changes, as it does on wrapping", async () => {
        const resize = mockResize();
        const { container } = renderShortCircle(50);
        await resize(50);
        const changed = vi.fn();
        const observer = new MutationObserver(changed);
        observer.observe(container, {
            attributes: true,
            childList: true,
            subtree: true,
        });
        await resize(50);
        observer.disconnect();
        expect(changed).not.toHaveBeenCalled();
    });

    it("More is a button that opens a popover whose controls keep their own keys", async () => {
        const { ws, container } = renderBrush(300);
        const { more, popover } = await openMore();
        expect(more).toHaveFocus();
        expect(screen.queryByRole("menu")).toBeNull();
        await fireEvent.click(
            within(popover).getByRole("checkbox", { name: "Dilate / Erode" }),
        );
        expect(ws.dilateErode).toBe(true);
        const slider = within(popover).getByRole("slider", { name: "Size" });
        const before = Number(slider.getAttribute("aria-valuenow"));
        await fireEvent.keyDown(slider, { key: "ArrowRight" });
        expect(Number(slider.getAttribute("aria-valuenow"))).toBeGreaterThan(
            before,
        );
        await expectNoAxeViolations(container);
        await fireEvent.keyDown(slider, { key: "Escape" });
        await vi.waitFor(() =>
            expect(screen.queryByRole("dialog", { name: "More" })).toBeNull(),
        );
        expect(more).toHaveFocus();
    });

    it("the circle's size can be picked inside More by mouse, and by keyboard, where Esc closes the list before More", async () => {
        const { ws } = renderShortCircle();
        const { more, popover } = await openMore();
        const list = within(popover).getByRole("button", { name: /^Size/ });
        await fireEvent.pointerDown(list, { button: 0 });
        // A browser moves focus to the list on the press.
        (await screen.findByRole("listbox")).focus();
        await fireEvent.pointerUp(screen.getByRole("option", { name: "C2" }));
        expect(ws.circleSize).toBe("C2");
        await vi.waitFor(() => expect(list).toHaveFocus());
        expect(popover).toBeInTheDocument();

        await fireEvent.keyDown(list, { key: "Enter" });
        await screen.findByRole("listbox");
        await fireEvent.keyDown(list, { key: "ArrowDown" });
        await fireEvent.keyDown(list, { key: "Enter" });
        expect(ws.circleSize).toBe("I1");

        await fireEvent.keyDown(list, { key: "Enter" });
        await screen.findByRole("listbox");
        await fireEvent.keyDown(list, { key: "Escape" });
        await vi.waitFor(() =>
            expect(screen.queryByRole("listbox")).toBeNull(),
        );
        expect(popover).toBeInTheDocument();
        await fireEvent.keyDown(list, { key: "Escape" });
        await vi.waitFor(() => expect(popover).not.toBeInTheDocument());
        expect(more).toHaveFocus();
    });

    it("in More, Esc puts Radius fraction's number back and closes More", async () => {
        renderShortCircle();
        const { more, popover } = await openMore();
        const field = within(popover).getByLabelText("Radius fraction");
        field.focus();
        await fireEvent.input(field, { target: { value: "0.7" } });
        await fireEvent.keyDown(field, { key: "Escape" });
        expect(field).toHaveValue(0.85);
        await vi.waitFor(() => expect(popover).not.toBeInTheDocument());
        expect(more).toHaveFocus();
    });

    it("a resize while More is open leaves it open with the same control focused, and it folds again once closed", async () => {
        const resize = mockResize();
        const { container } = renderBrush(150);
        const { popover } = await openMore();
        const slider = within(popover).getByRole("slider", { name: "Size" });
        slider.focus();
        await resize(1000);
        expect(slider).toHaveFocus();
        await fireEvent.keyDown(slider, { key: "Escape" });
        await vi.waitFor(() =>
            expect(inRow(container)).toEqual([
                "method",
                "paintErase",
                "questionable",
                "size",
                "dilateErode",
            ]),
        );
        expect(screen.queryByRole("button", { name: "More" })).toBeNull();
        // More has gone, so focus is on a control that is still in the row.
        expect(tabStops()).toEqual([document.activeElement]);
    });

    it("a control that folds away hands its focus and the Tab stop to More", async () => {
        const resize = mockResize();
        renderBrush(1000);
        const dilate = screen.getByRole("checkbox", { name: "Dilate / Erode" });
        dilate.focus();
        await tick();
        expect(tabStops()).toEqual([dilate]);
        await resize(150);
        const more = screen.getByRole("button", { name: "More" });
        expect(more).toHaveFocus();
        expect(tabStops()).toEqual([more]);
    });
});

/** Row 1's controls that Tab reaches, popovers left out. */
function tabStops() {
    const row = within(screen.getByRole("toolbar"));
    return ["button", "radio", "checkbox", "slider", "spinbutton"]
        .flatMap((role) => row.queryAllByRole(role))
        .filter((el) => el.tabIndex === 0 && !el.closest("[role=dialog]"));
}

describe("ToolOptionsBar's toolbar", () => {
    const press = (key: string) =>
        fireEvent.keyDown(document.activeElement!, { key });

    it("is one Tab stop: ←/→ move through every control, segments too, without choosing, and Home and End go to the ends", async () => {
        const ws = workspaceWith(1);
        drawViewport(ws, EDITABLE);
        ws.arm("segment");
        const { container } = render(ToolOptionsBar, {
            context: workspaceContext(ws),
        });
        await tick();
        const field = screen.getByRole("button", {
            name: "Paint into AMD grading",
        });
        const paint = screen.getByRole("radio", { name: "Paint" });
        const erase = screen.getByRole("radio", { name: "Erase" });
        const questionable = screen.getByRole("checkbox", {
            name: "Questionable",
        });
        const slider = screen.getByRole("slider", { name: "Size" });
        const dilate = screen.getByRole("checkbox", { name: "Dilate / Erode" });
        const keys = screen.getByRole("button", { name: "Keys" });
        expect(tabStops()).toEqual([field]);

        paint.focus();
        await press("ArrowRight");
        expect(erase).toHaveFocus();
        expect(tabStops()).toEqual([erase]);
        expect(ws.remove).toBe(false);
        await press("Enter");
        expect(ws.remove).toBe(true);

        await press("ArrowRight");
        expect(questionable).toHaveFocus();
        await press("ArrowRight");
        expect(slider).toHaveFocus();
        const size = Number(slider.getAttribute("aria-valuenow"));
        await press("ArrowUp");
        expect(Number(slider.getAttribute("aria-valuenow"))).toBeGreaterThan(
            size,
        );
        await press("ArrowDown");
        await press("ArrowRight");
        expect(dilate).toHaveFocus();
        expect(Number(slider.getAttribute("aria-valuenow"))).toBe(size);

        await press("End");
        expect(keys).toHaveFocus();
        await press("ArrowRight");
        expect(keys).toHaveFocus();
        await press("Home");
        expect(field).toHaveFocus();
        expect(tabStops()).toEqual([field]);
        await expectNoAxeViolations(container);
    });

    it("←/→ leave a number field, and leave an open Keys list, which closes", async () => {
        armWith("etdrs", { gridDraft: { step: 1 } });
        const field = screen.getByLabelText("Radius fraction");
        const undo = screen.getByRole("button", { name: /^Undo/ });
        const redo = screen.getByRole("button", { name: /^Redo/ });
        const keys = screen.getByRole("button", { name: "Keys" });
        field.focus();
        await press("ArrowRight");
        expect(undo).toHaveFocus();
        expect(field).toHaveValue(0.85);

        await press("End");
        await fireEvent.click(keys);
        await screen.findByRole("dialog", { name: "Keys" });
        expect(keys).toHaveFocus();
        await press("ArrowLeft");
        expect(redo).toHaveFocus();
        await vi.waitFor(() =>
            expect(screen.queryByRole("dialog", { name: "Keys" })).toBeNull(),
        );
        expect(redo).toHaveFocus();
    });

    it("an open size list keeps its own keys", async () => {
        armWith("circle", CIRCLE_LAYERS);
        const list = screen.getByRole("button", { name: /^Size/ });
        list.focus();
        await press("Enter");
        await screen.findByRole("listbox");
        await press("End");
        expect(list).toHaveFocus();
        await press("Enter");
        expect(list).toHaveTextContent("O2");
    });

    it("after a tool change the Tab stop and the focus are on a control of the new tool", async () => {
        const ws = workspaceWith(1);
        ws.attachViewport(0, {
            zoomPercent: 100,
            zoomBy: vi.fn(),
            reset: vi.fn(),
            layers: {
                selection: new LayerSelection(),
                ...CIRCLE_LAYERS,
                gridDraft: { step: 1 },
            } as never,
        });
        ws.arm("etdrs");
        render(ToolOptionsBar, { context: workspaceContext(ws) });
        screen.getByLabelText("Radius fraction").focus();
        ws.arm("zoom");
        const zoomOut = await screen.findByRole("button", { name: "Zoom out" });
        await vi.waitFor(() => expect(zoomOut).toHaveFocus());
        expect(tabStops()).toEqual([zoomOut]);
    });

    it("Scale stays open when the image gets a scale, which brings the circle's Size back beside it", async () => {
        const image = new SvelteMap<"scale", Scale>();
        armWith("circle", {
            ...CIRCLE_LAYERS,
            get scale() {
                return image.get("scale") ?? null;
            },
        });
        expect(screen.queryByLabelText("Size")).toBeNull();
        await fireEvent.click(screen.getByRole("button", { name: /No scale/ }));
        const dialog = await screen.findByRole("dialog", {
            name: "Scale for this image",
        });
        image.set("scale", STORED);
        expect(await screen.findByLabelText("Size")).toBeInTheDocument();
        expect(dialog).toBeInTheDocument();
    });

    it("Scale is a non-modal dialog: focus moves in, Esc returns it to the trigger, and moving on closes it", async () => {
        armWith("circle", CIRCLE_LAYERS);
        const trigger = screen.getByRole("button", { name: /^Scale: 11\.20/ });
        trigger.focus();
        await fireEvent.click(trigger);
        const dialog = await screen.findByRole("dialog", {
            name: "Scale for this image",
        });
        expect(dialog).not.toHaveAttribute("aria-modal", "true");
        // jsdom has no layout, so bits-ui finds no control and focuses the dialog itself.
        await vi.waitFor(() =>
            expect(dialog.contains(document.activeElement)).toBe(true),
        );
        // Inside, the arrows belong to the radio buttons.
        const stored = within(dialog).getByRole("radio", { name: /^Stored/ });
        stored.focus();
        await press("ArrowRight");
        expect(stored).toHaveFocus();
        await press("Escape");
        await vi.waitFor(() => expect(dialog).not.toBeInTheDocument());
        expect(trigger).toHaveFocus();

        await fireEvent.click(trigger);
        const again = await screen.findByRole("dialog", {
            name: "Scale for this image",
        });
        await vi.waitFor(() =>
            expect(again.contains(document.activeElement)).toBe(true),
        );
        const outside = document.body.appendChild(
            document.createElement("button"),
        );
        outside.focus();
        await vi.waitFor(() => expect(again).not.toBeInTheDocument());
        expect(outside).toHaveFocus();
        outside.remove();
    });
});

describe("ToolOptionsBar with a form's point field armed", () => {
    afterEach(endFormPoints);

    it("on the wrong kind of image names the field and says why; the stepper stays, with Delete only on a form the grader may edit", () => {
        const { unmount } = renderFormPoints(false);
        expect(screen.getByText("Form points")).toBeInTheDocument();
        expect(
            screen.getByText("Lesion points · AMD lesion points #9101"),
        ).toBeInTheDocument();
        expect(screen.getByRole("status")).toHaveTextContent(
            "These points go on an OCT volume. Select one.",
        );
        expect(
            screen.getByRole("group", { name: "Points" }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole("button", { name: "Delete" }),
        ).toBeInTheDocument();
        unmount();
        renderFormPoints(false, { canEdit: false });
        expect(
            screen.getByRole("group", { name: "Points" }),
        ).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
    });

    it("lists today's form point keys under Form points, and Del and [ / ] once under With any tool", async () => {
        renderFormPoints(true);
        await fireEvent.click(screen.getByRole("button", { name: "Keys" }));
        const dialog = await screen.findByRole("dialog", { name: "Keys" });
        expect(
            within(dialog)
                .getAllByRole("heading")
                .map((h) => h.textContent?.trim()),
        ).toEqual(["Form points", "With any tool"]);
        const keysIn = (name: string) =>
            within(within(dialog).getByRole("table", { name }))
                .getAllByRole("row")
                .slice(1)
                .map((r) => within(r).getAllByRole("cell")[0].textContent);
        expect(keysIn("Form points")).toEqual([
            "Click",
            "Drag a point",
            "Click a point",
            "⌘ / Ctrl-click",
        ]);
        expect(keysIn("With any tool")).toEqual(
            expect.arrayContaining(["Del", "[ / ]"]),
        );
    });

    it("on the right image names the field and its form, and its stepper reads Point 2 of 2", async () => {
        renderFormPoints(true);
        expect(
            screen.getByText("Lesion points · AMD lesion points #9101"),
        ).toBeInTheDocument();
        const stepper = screen.getByRole("group", { name: "Points" });
        for (let i = 0; i < 2; i++)
            await fireEvent.click(
                within(stepper).getByRole("button", { name: "Next point" }),
            );
        expect(stepper).toHaveTextContent("Point 2 of 2");
    });

    it("Delete says why it can't be used while no point is selected", async () => {
        renderFormPoints(true);
        const button = screen.getByRole("button", { name: "Delete" });
        expect(button).toHaveAttribute("aria-disabled", "true");
        expect(button).toHaveAccessibleDescription("No point is selected");
        await fireEvent.click(
            screen.getByRole("button", { name: "Next point" }),
        );
        expect(button).not.toHaveAttribute("aria-disabled");
        expect(button).not.toHaveAccessibleDescription("No point is selected");
    });

    it("with Segment armed too, shows the form's target alone, not the segmentation's", () => {
        renderFormPoints(true, { armBrush: true });
        const target = screen.getByText(
            "Lesion points · AMD lesion points #9101",
        );
        expect(target).toHaveAttribute(
            "title",
            "Lesion points · AMD lesion points #9101",
        );
        expect(screen.queryByText("Drusen")).not.toBeInTheDocument();
    });
});

describe("the Cursor's bar with an object selected", () => {
    const KEYPOINTS = { fovea_xy: [10, 11], disc_edge_xy: [20, 21] };
    let scene: ReturnType<typeof cursorOn>;

    /** One viewport with a mask of mine and the model's, three grids, two registrations and a line. */
    function cursorOn(onoptions = vi.fn()) {
        formSchemasByName.set(GRID_SCHEMA, {
            id: 3,
            name: GRID_SCHEMA,
        } as never);
        const grid = (id: number, creatorId: number, imageId = "inst-1") =>
            reg(id, creatorId, {}, { form_schema_id: 3, image_id: imageId });
        grid(11, ME);
        grid(12, 9);
        grid(13, ME, "inst-2");
        reg(21, ME, {});
        reg(22, 9, {});
        const mine = graderSegmentation(1, ME, "Drusen");
        const model = modelSegmentation(2, "Vessels");
        segmentations.set(1, mine);
        modelSegmentations.set(2, model);
        const layers = layersContexts("inst-1", {
            cfKeypoints: KEYPOINTS,
            linked: ["inst-2"],
        });
        Object.assign(layers.viewerContext, {
            keyboardCursor: { on: false },
            returnFocus: vi.fn(),
            focus: vi.fn(),
        });
        const line = new Line({ x: 0, y: 0 }, { x: 30, y: 40 }, 0);
        layers.distance.add(new Line({ x: 0, y: 0 }, { x: 5, y: 5 }, 0));
        layers.distance.add(line);
        const ws = workspaceWith(1);
        ws.attachViewport(0, {
            zoomPercent: 100,
            zoomBy: vi.fn(),
            reset: vi.fn(),
            layers: layers as never,
        });
        const context = workspaceContext(ws);
        context.set("globalContext", layers.globalContext);
        const view = render(ToolOptionsBar, { props: { onoptions }, context });
        const { segmentationContext, distance } = layers;
        const select = async (selected: Selected) => {
            layers.selection.select(selected);
            await tick();
        };
        const mask = (s: typeof mine | typeof model): Selected => ({
            kind: "segmentation",
            item: segmentationContext.getSegmentationItem(s),
        });
        return {
            ...layers,
            ...view,
            onoptions,
            line,
            select,
            objects: {
                mine: mask(mine),
                model: mask(model),
                line: { kind: "line", line, lines: distance },
                grid: { kind: "grid", id: 11 },
                colleague: { kind: "grid", id: 12 },
                linked: { kind: "grid", id: 13 },
                ai: { kind: "aiGrid" },
                registration: { kind: "pointset", id: 21 },
                theirs: { kind: "pointset", id: 22 },
            } satisfies Record<string, Selected> as Record<string, Selected>,
        };
    }
    const button = (name: string) => screen.queryByRole("button", { name });
    const actions = () =>
        ["Hide", "Show", "Delete", "Options"].filter((name) => button(name));

    beforeEach(() => {
        scene = cursorOn();
    });
    afterEach(() => {
        formAnnotations.clear();
        formSchemasByName.delete(GRID_SCHEMA);
        segmentations.clear();
        modelSegmentations.clear();
    });

    it.each([
        ["mine", "Drusen", true],
        ["model", "Vessels", false],
        ["line", "Line 2", true],
        ["grid", "ETDRS grid · Yours · grid 11", true],
        ["colleague", "ETDRS grid · Grader 9", false],
        ["linked", "ETDRS grid · Yours · grid 13", false],
        ["ai", "AI grid", false],
        ["registration", "Registration · Yours · 21 · OD", true],
        ["theirs", "Registration · Grader 9 · 22 · OD", false],
    ])(
        "names the viewport and the %s, %s, with Hide, Delete if it can be changed, and Options",
        async (key, name, editable) => {
            const { select, objects } = scene;
            await select(objects[key]);
            expect(screen.getByText("Viewport 1")).toBeInTheDocument();
            expect(screen.getByText(name)).toBeInTheDocument();
            expect(
                actions().filter((a) => a !== "Hide" && a !== "Show"),
            ).toEqual(editable ? ["Delete", "Options"] : ["Options"]);
        },
    );

    it.each([
        [
            "grid",
            /^Drag the grid to move it, or its fovea or disc edge to reshape it · drag beside it to pan$/,
        ],
        ["colleague", /^Drag to pan · /],
        ["linked", /^Drag to pan · /],
        ["ai", /^Drag to pan · /],
        ["line", /^Drag to pan · /],
    ])("with %s selected, row 2 says what a drag does", async (key, tip) => {
        await scene.select(scene.objects[key]);
        expect(screen.getByText(tip)).toBeInTheDocument();
    });

    it.each(["mine", "model", "line", "grid", "ai", "registration"])(
        "Hide closes the %s's eye, then shows it again; the selection stays",
        async (key) => {
            const { select, objects, selection } = scene;
            const { hidden, segmentationContext } = scene.mainViewerContext;
            const eyeOpen = () =>
                ({
                    mine: segmentationContext.visibleGraderSegmentations.length,
                    model: segmentationContext.visibleModelSegmentations.length,
                    line: !hidden.has(scene.line),
                    grid: scene.grids.isShown(11),
                    ai: scene.grids.isShown("ai"),
                    registration:
                        scene.mainViewerContext.shownPointsets.has(21),
                })[key];
            for (const s of segmentations.values())
                segmentationContext.toggleShowSegmentation(s);
            for (const s of modelSegmentations.values())
                segmentationContext.toggleShowSegmentation(s);
            scene.grids.setShown(11, true);
            scene.grids.setShown("ai", true);
            scene.mainViewerContext.shownPointsets.add(21);
            await select(objects[key]);
            expect(eyeOpen()).toBeTruthy();
            await fireEvent.click(button("Hide")!);
            expect(eyeOpen()).toBeFalsy();
            expect(selection.value).toEqual(objects[key]);
            await fireEvent.click(button("Show")!);
            expect(eyeOpen()).toBeTruthy();
        },
    );

    it.each([
        ["Hide", "Hide"],
        ["Delete", "DeleteDel"],
        ["Options", "Options"],
    ])("%s is an icon whose tooltip reads %s", async (name, tip) => {
        await scene.select(scene.objects.line);
        await expectIcon(button(name)!, tip);
    });

    it("Delete removes a line at once and asks first for a grid; focus goes to the image", async () => {
        const { select, objects, distance, line, viewerContext } = scene;
        const { focus } = viewerContext as unknown as {
            focus: ReturnType<typeof vi.fn>;
        };
        await select(objects.line);
        await fireEvent.click(button("Delete")!);
        expect(distance.lines).not.toContain(line);
        expect(focus).toHaveBeenCalledOnce();
        expect(button("Delete")).toBeNull();

        await select(objects.grid);
        await fireEvent.click(button("Delete")!);
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByText("Delete grid")).toBeInTheDocument();
        expect(
            within(dialog).getByText("ETDRS grid · Yours · grid 11"),
        ).toBeInTheDocument();
        expect(formAnnotations.has(11)).toBe(true);
    });

    it("a selected line isn't on the bar on another B-scan", async () => {
        const { select, objects, viewerContext } = scene;
        viewerContext.index = 1;
        await select(objects.line);
        expect(screen.queryByText("Line 2")).toBeNull();
        expect(button("Delete")).toBeNull();
    });

    it("Undo and Redo step through the image's changes and say their keys; after the mouse the keys go back to the image", async () => {
        const { select, objects, distance, line, viewerContext } = scene;
        const undo = button("Undo in viewport 1")!;
        const redo = button("Redo in viewport 1")!;
        expect(undo).toHaveAttribute("aria-keyshortcuts", "Control+Z Meta+Z");
        expect(redo).toHaveAttribute(
            "aria-keyshortcuts",
            "Control+Y Control+Shift+Z Meta+Shift+Z",
        );
        await select(objects.line);
        await fireEvent.click(button("Delete")!);
        await select(objects.grid);
        expect(undo).toHaveAttribute("aria-disabled", "false");
        await fireEvent.click(undo);
        expect(distance.lines[1]).toBe(line);
        expect(viewerContext.returnFocus).toHaveBeenCalledOnce();
        expect(undo).toHaveAttribute("aria-disabled", "true");
        await fireEvent.click(redo);
        expect(distance.lines).not.toContain(line);
        expect(redo).toHaveAttribute("aria-disabled", "true");
    });

    it("Options asks for the object's pane", async () => {
        const { select, objects, onoptions } = scene;
        await select(objects.grid);
        await fireEvent.click(button("Options")!);
        expect(onoptions).toHaveBeenCalledWith(objects.grid);
    });

    it("has no axe violations", async () => {
        const { select, objects, container } = scene;
        await select(objects.grid);
        await expectNoAxeViolations(container);
    });

    it("names what an OCT draws too; Hide closes its eye, and there is no Delete", async () => {
        const oct = layersContexts("inst-1");
        const viewer = viewerOf("grey");
        viewer.setProjection("oct-1", { shown: true });
        viewer.setProjection("oct-2", { shown: true });
        viewer.angioShown = true;
        Object.assign(viewer.viewerWindowContext, { twins: new Map() });
        const localizer = new LocalizerLines(() => [{}] as never);
        if (!localizer.shown) localizer.toggle();
        const ws = workspaceWith(1);
        ws.attachViewport(0, {
            zoomPercent: 100,
            zoomBy: vi.fn(),
            reset: vi.fn(),
            layers: {
                ...oct,
                viewerContext: viewer,
                localizer,
                projectionSources: ["oct-1", "oct-2"].map((octPublicId) => ({
                    octPublicId,
                    manager: { octImage: { depth: 49 } },
                })),
            } as never,
        });
        cleanup();
        const context = workspaceContext(ws);
        context.set("globalContext", oct.globalContext);
        render(ToolOptionsBar, { context });
        const eyes = () => ({
            localizer: localizer.shown,
            "oct-1": viewer.projectionOf("oct-1").shown,
            "oct-2": viewer.projectionOf("oct-2").shown,
            angio: viewer.angioShown,
        });
        const open = {
            localizer: true,
            "oct-1": true,
            "oct-2": true,
            angio: true,
        };
        for (const [selected, name, eye] of [
            [{ kind: "localizer" }, "Localizer lines", "localizer"],
            [
                { kind: "projection", octId: "oct-2" },
                "En-face projection · OCT oct-2 · 49 B-scans",
                "oct-2",
            ],
            [{ kind: "angio" }, "Angio flow", "angio"],
        ] as const) {
            oct.selection.select(selected);
            await tick();
            expect(screen.getByText(name)).toBeInTheDocument();
            expect(actions()).toEqual(["Hide", "Options"]);
            await fireEvent.click(button("Hide")!);
            expect(eyes()).toEqual({ ...open, [eye]: false });
            await fireEvent.click(button("Show")!);
            expect(eyes()).toEqual(open);
        }
    });
});
