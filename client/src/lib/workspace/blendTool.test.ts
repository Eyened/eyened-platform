import {
    cleanup,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from "@testing-library/svelte";
import { createRawSnippet, tick } from "svelte";
import {
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";
import { BUILTIN_VIEWER_FORM_SCHEMA_NAMES } from "$lib/config/builtinFormSchemas";
import { formAnnotations, formSchemasByName } from "$lib/data/stores.svelte";
import { LocalizerLines } from "$lib/layers/localizerLines.svelte";
import { fakeImage, layersContexts, ME, reg } from "$lib/layers/testContexts";
import {
    expectNoAxeViolations,
    instance,
    mockInert,
    mockWidth,
    workspaceContext,
    workspaceWith,
} from "./testUtils";

// The Magnifier's viewer reaches cornerstone's WADO loader, which throws on import under jsdom.
vi.mock("cornerstone-wado-image-loader", () => ({
    external: {},
    configure: vi.fn(),
}));
vi.mock("cornerstone-core", () => ({}));
vi.mock("dicom-parser", () => ({}));
/** Every image of the eye is registered to every other, as the scanner's own links do; off, a series has only its own image. */
const scanner = vi.hoisted(() => ({ links: true }));
vi.mock("$lib/registration/glslPathBetween", () => ({
    glslPathBetween: (_r: unknown, from: string, to: string) =>
        scanner.links || from === to ? `map-${to}` : null,
}));

const { default: WorkspaceFrame } = await import("./WorkspaceFrame.svelte");
const { ViewportBlend } = await import("$lib/layers/viewportBlend.svelte");

const SCHEMA = BUILTIN_VIEWER_FORM_SCHEMA_NAMES.POINTSET_REGISTRATION;
const tri = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 0, y: 10 },
];
/** A registration's points: this many on each image. */
const points = (images: Record<string, number>) =>
    Object.fromEntries(
        Object.entries(images).map(([id, n]) => [id, tri.slice(0, n)]),
    );
const snippet = createRawSnippet((id: () => string) => ({
    render: () => `<div data-testid="${id()}"></div>`,
}));

beforeAll(mockInert);
beforeEach(() => {
    localStorage.clear();
    formSchemasByName.set(SCHEMA, { id: 4, name: SCHEMA } as never);
});
afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    formAnnotations.clear();
    formSchemasByName.clear();
    scanner.links = true;
});

/** Viewports 1 and 2 show img01, a CF, and img02, an IR of the same eye; img03, a FAF, and img04, a CF of 2020, are in the strip too. `three` makes viewport 1's image an OCT volume. */
function stage({ three = false, md = true } = {}) {
    mockWidth({ md, xlg: true });
    const ws = workspaceWith(4, { layout: "2x1" });
    const images = [
        fakeImage("img02", { modality: "InfraredReflectance" }),
        fakeImage("img03"),
        fakeImage("img04", { modality: "ColorFundus", date: "2020-06-03" }),
    ];
    const first = layersContexts("img01", { images, is3D: three });
    const second = layersContexts("img02", { win: first.win });
    Object.assign(second.viewerContext.image, images[0]);
    const [one, two] = [first, second].map((ctx, position) => {
        Object.assign(ctx.viewerContext, { keyboardCursor: { on: false } });
        Object.assign(ctx.viewerContext, { cancel: () => false });
        const blend = new ViewportBlend(
            ctx.viewerContext.image as never,
            ctx.win as never,
            () => ws.catalogue,
            16,
            (mode) => (ws.blendMode = mode),
        );
        ws.attachViewport(position, {
            zoomPercent: 100,
            zoomBy: vi.fn(),
            reset: vi.fn(),
            layers: {
                ...ctx,
                blend,
                localizer: new LocalizerLines(() => []),
                projectionSources: [],
                scale: null,
                pointTarget: { id: null, canEdit: false, reason: null },
                drawTarget: { name: null, representation: null, reason: null },
            } as never,
        });
        return { ...ctx, blend };
    });
    const context = workspaceContext(ws);
    context.set("globalContext", first.globalContext);
    render(WorkspaceFrame, {
        props: {
            viewer: snippet,
            tile: snippet,
            titleFor: () => null,
            instanceFor: (id: string) => instance(id),
            onaddimages: vi.fn(),
            onremoveimage: vi.fn(),
            unlinksFrom: () => null,
            emptyMessage: null,
            task: null,
        },
        context,
    });
    return { ws, one: one!, two: two! };
}

const tool = () => screen.getByRole("button", { name: "Blend" });

describe("Blend on the rail", () => {
    it("is off, with the reason, on an OCT volume, in an empty viewport, before the image is there and in the registration view", async () => {
        const { ws } = stage({ three: true });
        const off = async (reason: string) => {
            await tick();
            expect(tool()).toHaveAttribute("aria-disabled", "true");
            expect(tool()).toHaveAccessibleDescription(reason);
            await fireEvent.click(tool());
            expect(ws.armedTool).toBe("cursor");
        };
        await off("Blend works on a fundus or en-face image. Select one.");
        ws.select(1);
        await tick();
        expect(tool()).not.toHaveAttribute("aria-disabled");
        expect(tool()).toHaveAccessibleDescription(
            "Draws another image of this eye into the viewport",
        );
        ws.openRegistrationView(12, "img01", "img02");
        await off("Not available in the registration view");
        ws.closeRegistrationView();
        ws.select(1);
        ws.attachViewport(1, {} as never)();
        await off("Viewport 2's image isn't loaded.");
        ws.close(1);
        await off("Viewport 2 is empty. Choose an image.");
        // Until the strip's images are in, an empty viewport says Loading….
        ws.loaded = false;
        await off("Viewport 2's image isn't loaded.");
    });
});

const bar = () =>
    document.querySelector<HTMLElement>("[data-slot=tool-options]")!;
const row2 = () => within(bar()).getByRole("status");
const field = () => within(bar()).getByRole("combobox", { name: /^With/ });
const list = () => screen.queryByRole("listbox");
const options = () => within(list()!).getAllByRole("option");
const highlighted = () =>
    document.getElementById(field().getAttribute("aria-activedescendant")!);

async function armBlend() {
    await fireEvent.click(tool());
    await tick();
    await waitFor(() => expect(highlighted()).not.toBeNull());
}
async function pick(name: string) {
    await fireEvent.pointerUp(screen.getByRole("option", { name }));
    await tick();
}

describe("Blend's list", () => {
    it("opens at once after the viewport's number, with focus in it; row 2 says what a pick does and describes the field; passes axe", async () => {
        reg(12, ME, points({ img01: 3, img02: 3 }));
        reg(13, 7, points({ img01: 2, img04: 2 }));
        stage();
        await armBlend();
        expect(field()).toHaveFocus();
        expect(field()).toHaveAttribute("aria-expanded", "true");
        expect(bar()).toHaveTextContent(/Viewport 1\s*With\s*Choose an image/);
        expect(within(list()!).getByText("This eye · OD")).toBeVisible();
        expect(options()).toHaveLength(3);
        expect(options()[0]).toHaveAccessibleName("IR · 2024-03-12");
        expect(options()[0]).toHaveAccessibleDescription(
            "Registration [12] · Yours · 3 pairs",
        );
        expect(options()[1]).toHaveAttribute("aria-disabled", "true");
        expect(options()[1]).toHaveAccessibleDescription(
            "2 pairs: it needs 3 · Registration [13] · Grader 7",
        );
        // Apart from the eye's images, and with no number.
        expect(options()[2]).toHaveAccessibleName("Series");
        expect(options()[2]).not.toHaveAttribute("aria-disabled");
        expect(options()[2]!.closest("[role=group]")).toBeNull();
        const advice =
            "Pick the image of OD to draw into viewport 1 · 1 other image isn't registered with this one";
        expect(row2()).toHaveTextContent(advice);
        expect(field()).toHaveAccessibleDescription(advice);
        await expectNoAxeViolations(document.body);
    });

    it("row 2 counts the images that aren't registered, and leaves the count out when all are", async () => {
        reg(12, ME, points({ img01: 3, img02: 3 }));
        stage();
        await armBlend();
        expect(row2()).toHaveTextContent(
            "Pick the image of OD to draw into viewport 1 · 2 other images aren't registered with this one",
        );
        reg(12, ME, points({ img01: 3, img02: 3, img03: 3, img04: 3 }));
        await tick();
        expect(row2().textContent?.trim()).toBe(
            "Pick the image of OD to draw into viewport 1",
        );
    });

    it("with nothing to pick row 2 warns and names R, and the list says why, also for Series", async () => {
        scanner.links = false;
        const { ws, one } = stage();
        const warns = () =>
            expect(field()).toHaveAccessibleDescription(
                "No image of OD in the strip is lined up with this one. Registration (R) makes one",
            );
        await fireEvent.click(tool());
        await tick();
        warns();
        expect(list()).toHaveTextContent(
            "No image of this eye is lined up with this one",
        );
        reg(12, ME, points({ img01: 2, img02: 2 }));
        await tick();
        warns();
        expect(options()[0]).toHaveAccessibleDescription(
            "2 pairs: it needs 3 · Registration [12] · Yours",
        );
        await pick("IR · 2024-03-12");
        expect(ws.armedTool).toBe("blend");
        expect(list()).not.toBeNull();
        expect(options()[1]).toHaveAccessibleName("Series");
        expect(options()[1]).toHaveAttribute("aria-disabled", "true");
        expect(options()[1]).toHaveAccessibleDescription(
            "It needs another image lined up with this one",
        );
        await pick("Series");
        expect(ws.armedTool).toBe("blend");
        expect(one.blend.mode).toBe("off");
    });

    it("with only Series to pick, row 2 says it can start", async () => {
        stage();
        await armBlend();
        expect(field()).toHaveAccessibleDescription(
            "No image of OD in the strip is lined up with this one. Registration (R) makes one. Series can still start",
        );
        expect(highlighted()).toHaveAccessibleName("Series");
    });

    it("after Back to grid the image just registered comes first, lined up by that registration", async () => {
        reg(11, ME, points({ img01: 3, img03: 3 }));
        reg(12, ME, points({ img01: 3, img02: 3 }));
        reg(13, ME, points({ img01: 3, img03: 3 }));
        const { ws } = stage();
        ws.openRegistrationView(11, "img01", "img03");
        await tick();
        ws.closeRegistrationView();
        await tick();
        await armBlend();
        expect(options().map((o) => o.getAttribute("aria-label"))).toEqual([
            "FAF · 2024-03-12",
            "IR · 2024-03-12",
            "Series",
        ]);
        expect(options()[0]).toHaveAccessibleDescription(
            "Registration [11] · Yours · 3 pairs",
        );
    });

    it("below 42rem Blend closes an open panel, with focus in its list", async () => {
        reg(12, ME, points({ img01: 3, img02: 3 }));
        stage({ md: false });
        await fireEvent.click(screen.getByRole("button", { name: "Info" }));
        await screen.findByRole("region", { name: "Info" });
        await armBlend();
        expect(screen.queryByRole("region", { name: "Info" })).toBeNull();
        expect(field()).toHaveFocus();
    });

    it.each([
        ["a pick", () => pick("IR · 2024-03-12")],
        ["Esc", () => fireEvent.keyDown(field(), { key: "Escape" })],
    ])(
        "below 42rem %s closes a panel opened over the list, before the keys go to the image",
        async (_, end) => {
            reg(12, ME, points({ img01: 3, img02: 3 }));
            const { ws, one } = stage({ md: false });
            await armBlend();
            await fireEvent.keyDown(field(), { key: "F1" });
            await screen.findByRole("region", { name: "Help" });
            field().focus();
            const { focus } = one.viewerContext;
            focus.mockReset();
            // Whether the images were still off when they got the keys.
            focus.mockImplementation(() => screen.getByRole("main").inert);
            await end();
            await waitFor(() =>
                expect(focus.mock.results.at(-1)?.value).toBe(false),
            );
            expect(screen.queryByRole("region", { name: "Help" })).toBeNull();
            expect(ws.armedTool).toBe("cursor");
        },
    );
});

describe("closing Blend's list without a pick", () => {
    const later = (ms: number) => new Promise((r) => setTimeout(r, ms));
    /** Viewport 1 blends the IR in Checker and is selected; the list is open. */
    async function open() {
        reg(12, ME, points({ img01: 3, img02: 3 }));
        const view = stage();
        view.one.blend.setMode("checker");
        view.one.selection.select({ kind: "blend", blend: view.one.blend });
        await tick();
        await armBlend();
        view.one.viewerContext.focus.mockClear();
        // Outside presses count from the next task on.
        await later(5);
        return view;
    }

    it.each([
        ["Esc", () => fireEvent.keyDown(field(), { key: "Escape" })],
        ["Tab", () => fireEvent.keyDown(field(), { key: "Tab" })],
        ["a press on the field", () => fireEvent.pointerDown(field())],
        [
            "a press elsewhere",
            async () => {
                await fireEvent.pointerDown(screen.getByRole("banner"), {
                    clientX: 9,
                    clientY: 9,
                });
                field().blur();
            },
        ],
        [
            "Blend on the rail again",
            async () => {
                await fireEvent.pointerDown(tool(), { clientX: 9, clientY: 9 });
                tool().focus();
                await later(30);
                await fireEvent.click(tool());
            },
        ],
    ])(
        "%s arms the Cursor, gives the keys to the viewport and leaves the blend as it was",
        async (_, close) => {
            const { ws, one } = await open();
            await close();
            await waitFor(() => expect(list()).toBeNull());
            expect(ws.armedTool).toBe("cursor");
            expect(one.blend.mode).toBe("checker");
            expect(one.blend.other?.image_id).toBe("img02");
            expect(one.selection.value?.kind).toBe("blend");
            await waitFor(() =>
                expect(one.viewerContext.focus).toHaveBeenCalled(),
            );
        },
    );

    it("Shift+Tab stays in the viewport, where Tab goes on to its view bar", async () => {
        await open();
        // fireEvent gives false when the browser's own move is prevented.
        expect(
            await fireEvent.keyDown(field(), { key: "Tab", shiftKey: true }),
        ).toBe(false);
        await waitFor(() => expect(list()).toBeNull());
        await armBlend();
        expect(await fireEvent.keyDown(field(), { key: "Tab" })).toBe(true);
    });

    it("a press on another viewport selects it, arms the Cursor and makes no blend there", async () => {
        const { ws, one, two } = await open();
        await fireEvent.pointerDown(
            within(
                screen.getByRole("group", { name: /^Viewport 2/ }),
            ).getByTestId("img02"),
        );
        expect(list()).toBeNull();
        expect(ws.selected).toBe(1);
        expect(ws.armedTool).toBe("cursor");
        expect(two.blend.mode).toBe("off");
        expect(one.blend.mode).toBe("checker");
    });
});

describe("a pick in Blend's list", () => {
    it("draws the image in Overlay, arms the Cursor, selects the blend, focuses the viewport and says so", async () => {
        reg(12, ME, points({ img01: 3, img02: 3 }));
        const { ws, one, two } = stage();
        await armBlend();
        await pick("IR · 2024-03-12");
        expect(list()).toBeNull();
        expect(one.blend.mode).toBe("overlay");
        expect(one.blend.registration?.id).toBe(12);
        expect(two.blend.mode).toBe("off");
        expect(ws.armedTool).toBe("cursor");
        expect(bar().querySelector("[data-slot=target]")).toHaveTextContent(
            "Blend · With IR · 2024-03-12",
        );
        expect(one.viewerContext.focus).toHaveBeenCalled();
        expect(
            await screen.findByText("Blended with IR and selected"),
        ).toHaveAttribute("aria-live", "polite");
    });

    it("by Enter does the same; an Enter still held from the rail picks nothing", async () => {
        reg(12, ME, points({ img01: 3, img02: 3 }));
        const { ws, one } = stage();
        await armBlend();
        await fireEvent.keyDown(field(), { key: "Enter", repeat: true });
        expect(one.blend.mode).toBe("off");
        expect(list()).not.toBeNull();
        await fireEvent.keyDown(field(), { key: "Enter" });
        await tick();
        expect(one.blend.mode).toBe("overlay");
        expect(one.selection.value?.kind).toBe("blend");
        expect(ws.armedTool).toBe("cursor");
    });

    it("starts in the two-image mode used last in any viewport; Series doesn't count", async () => {
        reg(12, ME, points({ img01: 3, img02: 3 }));
        const { one, two } = stage();
        two.blend.setMode("checker");
        two.blend.setMode("series");
        await armBlend();
        await pick("IR · 2024-03-12");
        expect(one.blend.mode).toBe("checker");
    });

    it("on a blend opens on its image and changes only the image", async () => {
        reg(12, ME, points({ img01: 3, img02: 3, img03: 3 }));
        const { ws, one } = stage();
        one.blend.setMode("checker");
        one.blend.tile = 128;
        ws.blendMode = "flicker";
        await armBlend();
        expect(field()).toHaveTextContent("IR · 2024-03-12");
        expect(options()[0]).toHaveAttribute("aria-selected", "true");
        await pick("FAF · 2024-03-12");
        expect(one.blend.other?.image_id).toBe("img03");
        expect(one.blend.mode).toBe("checker");
        expect(one.blend.tile).toBe(128);
        expect(one.selection.value?.kind).toBe("blend");
    });

    it("on the image already blended takes the registration its line names", async () => {
        reg(12, ME, points({ img01: 3, img02: 3 }));
        const { ws, one } = stage();
        one.blend.setMode("overlay");
        reg(15, ME, points({ img01: 3, img02: 3 }));
        await armBlend();
        await pick("IR · 2024-03-12");
        expect(one.blend.registration?.id).toBe(15);
        expect(ws.armedTool).toBe("cursor");
    });

    it("of Series starts one that draws, arms the Cursor, selects it, focuses the viewport and says so", async () => {
        const { ws, one, two } = stage();
        ws.select(1);
        // The IR is the only one of its kind, so every other image is ticked.
        await armBlend();
        await pick("Series");
        expect(list()).toBeNull();
        expect(two.blend.mode).toBe("series");
        expect(two.blend.cause).toBeNull();
        expect(one.blend.mode).toBe("off");
        expect(ws.blendMode).toBe("overlay");
        expect(ws.armedTool).toBe("cursor");
        expect(bar().querySelector("[data-slot=target]")).toHaveTextContent(
            "Blend · Series · 4 images",
        );
        expect(two.viewerContext.focus).toHaveBeenCalled();
        expect(
            await screen.findByText("Blended as a series and selected"),
        ).toHaveAttribute("aria-live", "polite");
    });

    it("of Series on a hidden blend switches it to Series and shows it", async () => {
        reg(12, ME, points({ img01: 3, img02: 3 }));
        const { one } = stage();
        one.blend.setMode("checker");
        one.blend.hidden = true;
        await armBlend();
        await pick("Series");
        expect(one.blend.mode).toBe("series");
        expect(one.blend.hidden).toBe(false);
    });

    it("on a series, marked in the list, starts the two-image mode used last", async () => {
        reg(12, ME, points({ img01: 3, img02: 3 }));
        const { one } = stage();
        one.blend.setMode("checker");
        one.blend.setMode("series");
        await armBlend();
        expect(field()).toHaveTextContent("Series");
        expect(options()[1]).toHaveAttribute("aria-selected", "true");
        await pick("IR · 2024-03-12");
        expect(one.blend.mode).toBe("checker");
    });
});
