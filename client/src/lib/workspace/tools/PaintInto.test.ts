import { fireEvent, render, screen, within } from "@testing-library/svelte";
import { tick } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
    features,
    modelSegmentations,
    segmentations,
} from "$lib/data/stores.svelte";
import { createSegmentationFrom } from "$lib/data/api";
import { DistanceLines } from "$lib/layers/distanceLines.svelte";
import { drawBinding } from "$lib/layers/drawBinding";
import {
    graderSegmentation,
    layersContexts,
    ME,
    modelSegmentation,
} from "$lib/layers/testContexts";
import type { Segmentation } from "$lib/viewer-window/panelSegmentation/segmentationContext.svelte";
import {
    expectNoAxeViolations,
    mockWidth,
    workspaceContext,
    workspaceWith,
} from "../testUtils";
import ToolOptionsBar from "./ToolOptionsBar.svelte";

vi.mock("$lib/webgl/imageRenderer", () => ({ BaseImageRenderer: class {} }));
vi.mock("$lib/data/api", async (original) => ({
    ...(await original<typeof import("$lib/data/api")>()),
    createSegmentationFrom: vi.fn(),
}));

const NO_TARGET =
    "Viewport 1 has nothing to paint into. Choose one in the list, or press I over a mask";

/** The options bar with `n` viewports, each with its own image's segmentations: inst-1, inst-2, … */
function stage({
    n = 1,
    over = {},
    subTask,
}: {
    n?: number;
    over?: Parameters<typeof layersContexts>[1];
    subTask?: { id: number };
} = {}) {
    const ws = workspaceWith(n, { layout: `1x${n}` });
    const viewports = Array.from({ length: n }, (_, i) => {
        const layers = layersContexts(`inst-${i + 1}`, over);
        const { segmentationContext, mainViewerContext, viewerContext } =
            layers;
        Object.assign(segmentationContext.viewerWindowContext, {
            viewState: ws,
        });
        const colors = new SvelteMap<Segmentation, number[]>();
        Object.assign(mainViewerContext, {
            getFeatureColor: (s: Segmentation) => {
                if (!colors.has(s)) colors.set(s, [229, 192, 123]);
                return colors.get(s);
            },
            assignedFeatureColor: (s: Segmentation) => colors.get(s),
        });
        // Focus lands on this stand-in for the image.
        const image = document.body.appendChild(document.createElement("div"));
        image.tabIndex = 0;
        Object.assign(viewerContext, {
            keyboardCursor: { on: false },
            focus: () => image.focus(),
            returnFocus: () => image.focus(),
        });
        ws.attachViewport(i, {
            zoomPercent: 100,
            zoomBy: vi.fn(),
            reset: vi.fn(),
            layers: {
                viewerContext,
                mainViewerContext,
                gridDraft: { step: 1 },
                selection: layers.selection,
                distance: new DistanceLines(),
                get drawTarget() {
                    return drawBinding({
                        viewport: i + 1,
                        segmentation:
                            segmentationContext.segmentationItem
                                ?.segmentation ?? null,
                        color: "#e5c07b",
                        activeIndices: segmentationContext.activeIndices,
                        method: ws.method,
                        canEdit: layers.globalContext.canEdit,
                        creating: segmentationContext.creating,
                    });
                },
            } as never,
        });
        return { ...layers, image };
    });
    const context = workspaceContext(ws);
    context.set("globalContext", viewports[0].globalContext);
    if (subTask) context.set("taskContext", { subTask });
    const { container } = render(ToolOptionsBar, { context });
    return { ws, container, viewports, ...viewports[0] };
}

/** Puts a segmentation in the store and returns it. */
function add(...args: Parameters<typeof graderSegmentation>) {
    const s = graderSegmentation(...args);
    segmentations.set(s.id, s);
    return s;
}
/** Makes it the viewport's target. */
function target(
    { segmentationContext }: ReturnType<typeof stage>["viewports"][0],
    s: Segmentation,
) {
    segmentationContext.activateSegmentationItem(
        segmentationContext.getSegmentationItem(s),
    );
}

const field = () => screen.getByRole("button", { name: /^Paint into/ });
const list = () => screen.queryByRole("listbox", { name: "Paint into" });
const box = () => screen.getByRole("combobox", { name: "Feature" });
const group = (name: string) => within(list()!).getByRole("group", { name });
const options = (name: string) =>
    within(group(name))
        .queryAllByRole("option")
        .map((o) => o.getAttribute("aria-label") ?? o.textContent?.trim());
/** Away from jsdom's boxes, which all sit at 0, 0. */
const AT = { clientX: 500, clientY: 500 };
const row2 = () => screen.getByRole("status");
const type = (value: string) => fireEvent.input(box(), { target: { value } });
const key = (name: string) => fireEvent.keyDown(box(), { key: name });
const click = (option: HTMLElement) => fireEvent.pointerUp(option);

beforeEach(() => {
    mockWidth({ md: true, xlg: true });
    for (const [id, name] of [
        [31, "Drusen"],
        [32, "Geographic atrophy"],
        [33, "Geographic atrophy, foveal involvement"],
    ] as const)
        features.set(id, { id, name } as never);
});
afterEach(() => {
    features.clear();
    segmentations.clear();
    modelSegmentations.clear();
    vi.mocked(createSegmentationFrom).mockReset();
    vi.restoreAllMocks();
    for (const el of document.body.querySelectorAll(":scope > [tabindex]"))
        el.remove();
});

describe("the Paint into list", () => {
    it("opens when Segment is armed in a viewport with no target, with focus in its empty Feature box", async () => {
        const { ws } = stage();
        expect(list()).toBeNull();
        ws.arm("segment");
        await tick();
        expect(list()).toBeInTheDocument();
        expect(box()).toHaveFocus();
        expect(box()).toHaveValue("");
        expect(field()).toHaveTextContent("Choose a segmentation");
    });

    it("takes no letters from the key that opened it while that key is held", async () => {
        const { ws } = stage();
        ws.arm("segment");
        await tick();
        // fireEvent gives false when the key's own action is prevented.
        const down = (name: string, repeat: boolean) =>
            fireEvent.keyDown(box(), { key: name, repeat });
        expect(await down("s", true)).toBe(false);
        expect(await down("s", false)).toBe(true);
        expect(await down("s", true)).toBe(true);
    });

    it("keeps focus in the Feature box on a press beside its entries", async () => {
        const { ws } = stage();
        ws.arm("segment");
        await tick();
        const heading = within(group("New")).getByText("New");
        expect(await fireEvent.mouseDown(heading)).toBe(false);
        // The box itself keeps its own press, which sets the caret.
        expect(await fireEvent.mouseDown(box())).toBe(true);
    });

    it("stays closed over a target, on a switch of method and on a click into another viewport", async () => {
        const { ws, viewports } = stage({ n: 2 });
        target(viewports[0], add(1, ME, "Drusen"));
        ws.arm("segment");
        await tick();
        expect(list()).toBeNull();
        ws.select(1);
        await tick();
        expect(field()).toHaveTextContent("Choose a segmentation");
        ws.arm("segment", "polygon");
        await tick();
        expect(list()).toBeNull();
        // Arming it here does open it, and the viewport that had a target closes it.
        ws.arm("cursor");
        ws.arm("segment");
        await tick();
        expect(list()).toBeInTheDocument();
        ws.select(0);
        await tick();
        expect(list()).toBeNull();
    });

    it("opens and closes by its field; closing gives the keys back to the image", async () => {
        const { ws, viewports, image } = stage();
        target(viewports[0], add(1, ME, "Drusen"));
        ws.arm("segment");
        await tick();
        await fireEvent.click(field());
        expect(list()).toBeInTheDocument();
        expect(box()).toHaveFocus();
        // A press on the field is no press outside the list, which would close it before the click.
        await new Promise((done) => setTimeout(done, 5));
        await fireEvent.pointerDown(field(), AT);
        await new Promise((done) => setTimeout(done, 20));
        expect(list()).toBeInTheDocument();
        await fireEvent.click(field());
        expect(list()).toBeNull();
        expect(image).toHaveFocus();
        field().focus();
        await fireEvent.keyDown(field(), { key: "ArrowDown" });
        expect(box()).toHaveFocus();
    });

    it("Esc closes it, leaves Segment armed and gives the keys back to the image", async () => {
        const { ws, image } = stage();
        ws.arm("segment");
        await tick();
        await type("geo");
        await key("Escape");
        expect(list()).toBeNull();
        expect(ws.armedTool).toBe("segment");
        expect(image).toHaveFocus();
    });

    it("a press elsewhere closes it", async () => {
        const { ws } = stage();
        ws.arm("segment");
        await tick();
        // bits-ui starts listening a moment after the list opens.
        await new Promise((done) => setTimeout(done, 5));
        await fireEvent.pointerDown(document.body, AT);
        await vi.waitFor(() => expect(list()).toBeNull());
    });

    it("with an empty Feature box shows New, then Yours, and no features; New stays above 20 of them", async () => {
        const { ws, container } = stage();
        for (let id = 1; id <= 20; id++) add(id, ME, `Lesion ${id}`);
        ws.arm("segment");
        await tick();
        expect(
            within(list()!)
                .getAllByRole("group")
                .map((g) =>
                    options(
                        g.textContent!.match(
                            /^\s*(New|Yours on this image)/,
                        )![1],
                    ),
                ),
        ).toEqual([
            ["In a region box…", "With options…"],
            Array.from({ length: 20 }, (_, i) => `Lesion ${i + 1}`),
        ]);
        await expectNoAxeViolations(container);
    });

    it("Yours holds only the grader's own on this image, each with its colour and, as its description, its kind", async () => {
        const { ws, segmentationContext } = stage();
        add(1, ME, "Drusen");
        add(2, ME, "Drusen", { data_representation: "Probability" });
        add(3, ME, "Vessels", { data_representation: "MultiClass" });
        add(4, ME + 1, "Someone else's");
        add(5, ME, "Elsewhere", { image_id: "inst-9" });
        const ai = modelSegmentation(6, "AI's");
        modelSegmentations.set(6, ai);
        ws.arm("segment");
        await tick();
        expect(segmentationContext.modelSegmentations).toHaveLength(1);
        expect(options("Yours on this image")).toEqual([
            "Drusen",
            "Drusen",
            "Vessels",
        ]);
        const yours = within(group("Yours on this image")).getAllByRole(
            "option",
        );
        expect(yours[0]).toHaveAccessibleDescription("Questionable");
        expect(yours[1]).toHaveAccessibleDescription("Probability");
        expect(yours[2]).toHaveAccessibleDescription("Multi-class");
        expect(yours[0]).toHaveTextContent("Questionable");
        expect(yours[0].querySelector("[style*=background-color]")).toHaveStyle(
            { backgroundColor: "#e5c07b" },
        );
    });

    it("on a B-scan viewport Yours leaves out what can't be drawn there", async () => {
        const { ws } = stage({ over: { is3D: true } });
        add(1, ME, "On B-scans", { sparse_axis: 0 });
        add(2, ME, "On the en face", { sparse_axis: 1 });
        ws.arm("segment");
        await tick();
        expect(options("Yours on this image")).toEqual(["On B-scans"]);
    });

    it("says None yet without any of the grader's own", async () => {
        const { ws, container } = stage();
        ws.arm("segment");
        await tick();
        expect(options("Yours on this image")).toEqual(["None yet"]);
        await expectNoAxeViolations(container);
    });

    it("typing puts the matching features in New's place, with Yours unfiltered below; no match can't be picked", async () => {
        const { ws, container } = stage();
        add(1, ME, "Vessels");
        ws.arm("segment");
        await tick();
        await type("GEO ");
        expect(options("New")).toEqual([
            "Geographic atrophy",
            "Geographic atrophy, foveal involvement",
        ]);
        expect(options("Yours on this image")).toEqual(["Vessels"]);
        await expectNoAxeViolations(container);

        await type("xyz");
        expect(options("New")).toEqual(["No matching features"]);
        expect(options("Yours on this image")).toEqual(["Vessels"]);
        const none = screen.getByRole("option", {
            name: "No matching features",
        });
        expect(none).toHaveAttribute("aria-disabled", "true");
        await click(none);
        expect(list()).toBeInTheDocument();
        await expectNoAxeViolations(container);

        await type("");
        expect(options("New")).toEqual(["In a region box…", "With options…"]);
    });

    /** The entry a screen reader is told is highlighted. */
    const highlighted = () => {
        const id = box().getAttribute("aria-activedescendant");
        return id && document.getElementById(id);
    };

    it("highlights nothing until a match is typed, so S then Enter picks nothing", async () => {
        const { ws, segmentationContext } = stage();
        add(1, ME, "Vessels");
        ws.arm("segment");
        await tick();
        expect(highlighted()).toBeNull();
        await key("Enter");
        expect(list()).toBeInTheDocument();
        await type("geo");
        expect(highlighted()).toHaveTextContent(/^Geographic atrophy$/);
        await type("xyz");
        expect(highlighted()).toBeNull();
        await key("Enter");
        await type("");
        expect(highlighted()).toBeNull();
        await key("Enter");
        expect(list()).toBeInTheDocument();
        expect(segmentationContext.regionToolActive).toBe(false);
        expect(segmentationContext.createDialog).toBeNull();
        expect(segmentationContext.segmentationItem).toBeUndefined();
        expect(createSegmentationFrom).not.toHaveBeenCalled();
    });

    it("↓ and ↑ highlight an entry; ←, →, Home and End stay in the box's text", async () => {
        const { ws } = stage();
        add(1, ME, "Vessels");
        ws.arm("segment");
        // Until the open list has settled.
        await new Promise((done) => setTimeout(done));
        await key("ArrowDown");
        expect(highlighted()).toHaveTextContent("In a region box…");
        await key("ArrowDown");
        await key("ArrowDown");
        expect(highlighted()).toHaveAccessibleName("Vessels");
        await key("ArrowUp");
        expect(highlighted()).toHaveTextContent("With options…");
        for (const name of ["ArrowLeft", "ArrowRight", "Home", "End"]) {
            // fireEvent is false when something took the key from the text.
            expect(await key(name)).toBe(true);
            expect(box()).toHaveFocus();
            expect(highlighted()).toHaveTextContent("With options…");
        }
    });

    it.each([
        [
            "a click",
            () => click(screen.getByRole("option", { name: "Vessels" })),
        ],
        [
            "Enter",
            async () => {
                // In a region box…, With options…, Drusen, then Vessels.
                for (let i = 0; i < 4; i++) await key("ArrowDown");
                await key("Enter");
            },
        ],
    ])(
        "%s on one of Yours makes it the target, opens its eye and gives the keys back to the image",
        async (_, pick) => {
            const { ws, segmentationContext, image } = stage();
            add(1, ME, "Drusen");
            const vessels = add(2, ME, "Vessels");
            ws.arm("segment");
            await tick();
            await pick();
            await tick();
            expect(list()).toBeNull();
            expect(segmentationContext.segmentationItem?.segmentation).toBe(
                vessels,
            );
            expect(segmentationContext.visibleGraderSegmentations).toEqual([
                vessels,
            ]);
            expect(field()).toHaveAccessibleName("Paint into Vessels");
            expect(image).toHaveFocus();
            expect(ws.armedTool).toBe("segment");
        },
    );

    it.each([
        ["a click", () => click(screen.getByRole("option", { name: "AMD" }))],
        [
            "Enter",
            async () => {
                // The first arrow shows the current target.
                await key("ArrowDown");
                await key("Enter");
            },
        ],
    ])(
        "%s on the current target resets nothing, but opens its eye",
        async (_, pick) => {
            const { ws, viewports, segmentationContext, image } = stage();
            const amd = add(1, ME, "AMD", {
                data_representation: "MultiClass",
            });
            target(viewports[0], amd);
            ws.arm("segment");
            ws.questionable = true;
            segmentationContext.activeIndices = 3;
            segmentationContext.hideAll();
            await tick();
            await fireEvent.click(field());
            await pick();
            await tick();
            expect(list()).toBeNull();
            expect(image).toHaveFocus();
            expect(segmentationContext.segmentationItem?.segmentation).toBe(
                amd,
            );
            expect(segmentationContext.visibleGraderSegmentations).toEqual([
                amd,
            ]);
            expect(ws.questionable).toBe(true);
            expect(segmentationContext.activeIndices).toBe(3);
        },
    );

    it("Enter on a feature creates a Questionable segmentation of it for this set, which becomes the target, shown alone", async () => {
        const { ws, viewports, segmentationContext, image, viewerContext } =
            stage({ subTask: { id: 12 } });
        target(viewports[0], add(1, ME, "Vessels"));
        vi.mocked(createSegmentationFrom).mockImplementation(async () =>
            add(2, ME, "Geographic atrophy"),
        );
        ws.arm("segment");
        await tick();
        await fireEvent.click(field());
        await type("geo");
        await key("Enter");
        expect(list()).toBeNull();
        expect(image).toHaveFocus();
        expect(createSegmentationFrom).toHaveBeenCalledExactlyOnceWith(
            viewerContext.image,
            32,
            "DualBitMask",
            "R8UI",
            0.5,
            0,
            12,
        );
        await vi.waitFor(() =>
            expect(field()).toHaveAccessibleName(
                "Paint into Geographic atrophy",
            ),
        );
        expect(
            segmentationContext.visibleGraderSegmentations.map((s) => s.id),
        ).toEqual([2]);
        expect(ws.armedTool).toBe("segment");
    });

    it("a click picks a feature, again after a create that failed", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        const { ws } = stage();
        vi.mocked(createSegmentationFrom).mockRejectedValue(new Error("500"));
        ws.arm("segment");
        await tick();
        for (const times of [1, 2]) {
            await type("foveal");
            await click(screen.getByRole("option", { name: /foveal/ }));
            expect(createSegmentationFrom).toHaveBeenCalledTimes(times);
            await fireEvent.click(field());
        }
        expect(field()).toHaveTextContent("Choose a segmentation");
    });

    it("With options… opens the dialog on the full image; In a region box… starts the box, where Esc reaches it", async () => {
        const { ws, segmentationContext, image } = stage();
        ws.arm("segment");
        await tick();
        await click(screen.getByRole("option", { name: "With options…" }));
        expect(list()).toBeNull();
        expect(segmentationContext.createDialog).toEqual({});
        expect(segmentationContext.regionToolActive).toBe(false);

        await fireEvent.click(field());
        await click(screen.getByRole("option", { name: "In a region box…" }));
        expect(list()).toBeNull();
        expect(segmentationContext.regionToolActive).toBe(true);
        expect(image).toHaveFocus();
        expect(ws.armedTool).toBe("segment");
    });

    it("row 2 says what to do while it is open, then what is missing", async () => {
        const { ws } = stage();
        add(1, ME, "Drusen");
        ws.arm("segment");
        await tick();
        expect(row2()).toHaveTextContent(
            /^Pick what to paint into, or type a feature to start one$/,
        );
        await type("geo");
        expect(row2()).toHaveTextContent(
            /^Enter or a click picks the highlighted entry$/,
        );
        // Enter does nothing without a match, until an arrow highlights an entry.
        await type("zzz");
        expect(row2()).toHaveTextContent(
            /^Pick what to paint into, or type a feature to start one$/,
        );
        await key("ArrowDown");
        expect(row2()).toHaveTextContent(
            /^Enter or a click picks the highlighted entry$/,
        );
        await key("Escape");
        expect(row2()).toHaveTextContent(NO_TARGET);
        expect(field()).toHaveTextContent("Choose a segmentation");
    });

    const tooltip = () =>
        document.querySelector(
            '[data-slot="tooltip-content"]:not([data-state="closed"])',
        );

    it("gives a cut name whole in a tooltip under the pointer and on the highlighted entry; Esc still closes the list", async () => {
        const { ws } = stage();
        const long = "Geographic atrophy, foveal involvement";
        add(1, ME, "Drusen");
        add(2, ME, long);
        // jsdom has no layout: only the long name is cut.
        vi.spyOn(Element.prototype, "scrollWidth", "get").mockImplementation(
            function (this: Element) {
                return this.textContent?.trim() === long ? 300 : 0;
            },
        );
        ws.arm("segment");
        await tick();
        const entry = screen.getByRole("option", { name: long });
        await fireEvent.pointerEnter(entry);
        await vi.waitFor(() => expect(tooltip()).toHaveTextContent(long));
        await fireEvent.pointerLeave(entry);
        await vi.waitFor(() => expect(tooltip()).toBeNull());
        await fireEvent.pointerEnter(
            screen.getByRole("option", { name: "Drusen" }),
        );
        await tick();
        expect(tooltip()).toBeNull();

        await type("foveal");
        await vi.waitFor(() => expect(tooltip()).toHaveTextContent(long));
        await type("");
        await vi.waitFor(() => expect(tooltip()).toBeNull());
        for (let i = 0; i < 4; i++) await key("ArrowDown");
        await vi.waitFor(() => expect(tooltip()).toHaveTextContent(long));
        await key("Escape");
        expect(list()).toBeNull();
    });
});

describe("the Paint into field", () => {
    const tooltip = () =>
        document.querySelector('[data-slot="tooltip-content"]');

    it("shows the target's colour and name", async () => {
        const { ws, viewports } = stage();
        target(viewports[0], add(1, ME, "Drusen"));
        ws.arm("segment");
        await tick();
        expect(field()).toHaveAccessibleName("Paint into Drusen");
        expect(field().querySelector("[style*=background-color]")).toHaveStyle({
            backgroundColor: "#e5c07b",
        });
        expect(field().querySelector("svg[data-slot=lock]")).toBeNull();
    });

    it.each([
        [
            "another grader's",
            () =>
                add(1, ME + 1, "Macula", {
                    creator: { id: ME + 1, name: "M. de Vries" } as never,
                    data_representation: "MultiClass",
                }),
            "M. de Vries · Macula",
            "M. de Vries's segmentation can't be edited. Duplicate it in the Selected pane to paint on a copy",
        ],
        [
            "a model's",
            () => {
                const s = modelSegmentation(1, "Macula");
                s.data_representation = "MultiClass";
                modelSegmentations.set(1, s);
                return s;
            },
            "AI · Macula",
            "This model segmentation can't be edited. Duplicate it in the Selected pane to paint on a copy",
        ],
    ])(
        "shows the owner of %s segmentation and a lock, and row 2 says where to copy it; only the choices stay",
        async (_, make, name, reason) => {
            const { ws, viewports, container } = stage();
            target(viewports[0], make());
            ws.arm("segment");
            await tick();
            expect(field()).toHaveAccessibleName(
                `Paint into ${name}, read only`,
            );
            expect(
                field().querySelector("svg[data-slot=lock]"),
            ).toBeInTheDocument();
            expect(row2().textContent?.trim()).toBe(reason);
            expect(list()).toBeNull();
            expect(
                [...container.querySelectorAll("[data-option]")].map((el) =>
                    el.getAttribute("data-option"),
                ),
            ).toEqual(["class", "method"]);
            field().focus();
            await vi.waitFor(() => expect(tooltip()).toHaveTextContent(name));
            await expectNoAxeViolations(container);
        },
    );

    it("gives the full name and the I key in its tooltip", async () => {
        const { ws, viewports, segmentationContext } = stage();
        ws.arm("segment");
        await tick();
        await key("Escape");
        field().focus();
        await vi.waitFor(() =>
            expect(tooltip()).toHaveTextContent(
                /^Paint into · I picks the segmentation under the pointer$/,
            ),
        );
        target(viewports[0], add(1, ME, "Geographic atrophy"));
        expect(segmentationContext.segmentationItem).toBeDefined();
        await vi.waitFor(() =>
            expect(tooltip()).toHaveTextContent(
                /^Geographic atrophy\s*Paint into · I picks the segmentation under the pointer$/,
            ),
        );
    });
});

describe("a create from the Paint into list", () => {
    /** Holds the next create until it is made to work or fail. */
    function holdCreate() {
        let resolve!: () => void;
        let reject!: (e: Error) => void;
        vi.mocked(createSegmentationFrom).mockReturnValueOnce(
            new Promise((done, fail) => {
                resolve = () => done(add(2, ME, "Geographic atrophy"));
                reject = fail;
            }),
        );
        return {
            works: async () => {
                resolve();
                await new Promise((done) => setTimeout(done));
            },
            fails: async () => {
                vi.spyOn(console, "error").mockImplementation(() => {});
                reject(new Error("500"));
                await new Promise((done) => setTimeout(done));
            },
        };
    }
    /** Picks Geographic atrophy in the selected viewport's list. */
    async function pickFeature() {
        if (!list()) await fireEvent.click(field());
        await type("geo");
        await key("Enter");
    }

    it("shows in the field, with a loading mark, and in row 2, which alone announces it", async () => {
        const { ws, container } = stage();
        ws.arm("segment");
        await tick();
        const create = holdCreate();
        await pickFeature();
        expect(field()).toHaveAccessibleName(
            "Paint into Creating Geographic atrophy…",
        );
        expect(
            field().querySelector("[data-slot=inline-loading]"),
        ).toBeInTheDocument();
        expect(row2()).toHaveTextContent(/^Creating Geographic atrophy…$/);
        expect(
            [...container.querySelectorAll("[role=status], [aria-live]")]
                .filter((el) => el.textContent?.includes("Creating"))
                .map((el) => el.getAttribute("role")),
        ).toEqual(["status"]);
        await expectNoAxeViolations(container);

        await create.works();
        expect(field()).toHaveAccessibleName("Paint into Geographic atrophy");
        expect(row2()).toBeEmptyDOMElement();
    });

    const FAILED = "Couldn't create Geographic atrophy. Pick it again to retry";

    it("that fails warns in row 2 and gives the field back what it showed; picking the feature again retries", async () => {
        const { ws, viewports, container } = stage();
        target(
            viewports[0],
            add(1, ME, "AMD", { data_representation: "MultiClass" }),
        );
        ws.arm("segment");
        await tick();
        const create = holdCreate();
        await pickFeature();
        // Class belongs to the old target.
        expect(screen.queryByRole("combobox", { name: "Class" })).toBeNull();
        await create.fails();
        expect(row2()).toHaveTextContent(FAILED);
        expect(field()).toHaveAccessibleName("Paint into AMD");
        expect(
            screen.getByRole("combobox", { name: "Class" }),
        ).toBeInTheDocument();
        await expectNoAxeViolations(container);

        const retry = holdCreate();
        await pickFeature();
        expect(row2()).toHaveTextContent(/^Creating Geographic atrophy…$/);
        await retry.works();
        expect(field()).toHaveAccessibleName("Paint into Geographic atrophy");
        expect(row2()).toBeEmptyDOMElement();
        expect(createSegmentationFrom).toHaveBeenCalledTimes(2);
    });

    it.each([
        ["one of Yours", "Vessels"],
        ["With options…", "With options…"],
        ["In a region box…", "In a region box…"],
    ])("that failed is over once %s is picked", async (_, name) => {
        const { ws } = stage();
        add(1, ME, "Vessels");
        ws.arm("segment");
        await tick();
        const create = holdCreate();
        await pickFeature();
        await create.fails();
        await fireEvent.click(field());
        expect(row2()).toHaveTextContent(FAILED);
        await click(screen.getByRole("option", { name }));
        expect(row2()).not.toHaveTextContent(FAILED);
    });

    it("that failed is over once another tool is armed, not on a switch of method", async () => {
        const { ws } = stage();
        ws.arm("segment");
        await tick();
        const create = holdCreate();
        await pickFeature();
        await create.fails();
        ws.arm("segment", "polygon");
        await tick();
        expect(row2()).toHaveTextContent(FAILED);
        ws.arm("cursor");
        await tick();
        expect(row2()).toBeEmptyDOMElement();
        ws.arm("segment");
        await tick();
        expect(row2()).not.toHaveTextContent(FAILED);
    });

    it("keeps the list of its viewport closed until it is done, so no second pick can start", async () => {
        const { ws } = stage();
        ws.arm("segment");
        await tick();
        const create = holdCreate();
        await pickFeature();
        expect(field()).toHaveAttribute("aria-disabled", "true");
        await fireEvent.click(field());
        expect(list()).toBeNull();
        await fireEvent.keyDown(field(), { key: "ArrowDown" });
        expect(list()).toBeNull();
        ws.arm("cursor");
        await tick();
        expect(row2()).toBeEmptyDOMElement();
        ws.arm("segment");
        await tick();
        expect(list()).toBeNull();
        expect(row2()).toHaveTextContent(/^Creating Geographic atrophy…$/);

        await create.works();
        expect(field()).not.toHaveAttribute("aria-disabled");
        await fireEvent.click(field());
        expect(list()).toBeInTheDocument();
    });

    it("belongs to the viewport it was picked in, also when it fails", async () => {
        const { ws, viewports } = stage({ n: 2 });
        target(viewports[1], add(1, ME, "Vessels", { image_id: "inst-2" }));
        ws.arm("segment");
        await tick();
        const create = holdCreate();
        await pickFeature();
        ws.select(1);
        await tick();
        expect(field()).toHaveAccessibleName("Paint into Vessels");
        expect(row2()).toBeEmptyDOMElement();
        await fireEvent.click(field());
        expect(list()).toBeInTheDocument();
        await key("Escape");
        ws.select(0);
        await tick();
        expect(field()).toHaveAccessibleName(
            "Paint into Creating Geographic atrophy…",
        );
        ws.select(1);
        await create.fails();
        expect(row2()).toBeEmptyDOMElement();
        ws.select(0);
        await tick();
        expect(row2()).toHaveTextContent(FAILED);
        expect(field()).toHaveTextContent("Choose a segmentation");
    });

    it("that ends while another viewport is painted in leaves the method and Questionable there", async () => {
        const { ws, viewports } = stage({ n: 2 });
        target(
            viewports[1],
            add(1, ME, "Vessels", {
                image_id: "inst-2",
                data_representation: "Probability",
            }),
        );
        ws.arm("segment");
        await tick();
        const create = holdCreate();
        await pickFeature();
        ws.select(1);
        ws.arm("segment", "enhance");
        ws.questionable = true;
        await create.works();
        expect(
            viewports[0].segmentationContext.segmentationItem?.segmentation.id,
        ).toBe(2);
        expect(ws.method).toBe("enhance");
        expect(ws.questionable).toBe(true);
    });

    it("takes the place of a waiting region box", async () => {
        const { ws, segmentationContext } = stage();
        ws.arm("segment");
        await tick();
        await click(screen.getByRole("option", { name: "In a region box…" }));
        await tick();
        holdCreate();
        await pickFeature();
        expect(segmentationContext.regionToolActive).toBe(false);
        expect(row2()).toHaveTextContent(/^Creating Geographic atrophy…$/);
    });
});
