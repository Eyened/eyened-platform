import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from "@testing-library/svelte";
import { flushSync, tick, type Snippet } from "svelte";
import { SvelteMap } from "svelte/reactivity";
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
import { ApiError } from "$lib/api/client";
import { createFormAnnotation } from "$lib/data/api";
import { putFormAnnotationValue } from "$lib/data/helpers";
import {
    formAnnotations,
    formSchemas,
    formSchemasByName,
    instances,
} from "$lib/data/stores.svelte";
import { FormPointSession, pointArming } from "$lib/forms/pointArming.svelte";
import { storeFormOf } from "$lib/forms/testForms";
import { analyzePointSchema } from "$lib/forms/pointSchema";
import type { JSONSchema } from "$lib/forms/schemaType";
import { BlendStyles } from "$lib/layers/blendStyles";
import { Line } from "$lib/layers/distanceLines.svelte";
import { ME } from "$lib/layers/testContexts";
import { Matrix } from "$lib/matrix";
import {
    formAnnotationSaver,
    formAnnotationSavers,
} from "$lib/saving/formAnnotationSavers";
import { saveTracker } from "$lib/saving/saveTracker.svelte";
import { flushWithin } from "$lib/tasks/setNavigation.svelte";
import { viewerOf } from "$lib/viewer/testViewer";
import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
import type { AbstractImage } from "$lib/webgl/abstractImage";
import {
    entry,
    expectNoAxeViolations,
    instance,
    mockInert,
    mockWidth,
    NO_URL,
} from "$lib/workspace/testUtils";
import WorkspaceFrame from "$lib/workspace/WorkspaceFrame.svelte";
import ToolOptionsBar from "$lib/workspace/tools/ToolOptionsBar.svelte";
import ViewportGrid from "$lib/workspace/ViewportGrid.svelte";
import {
    VIEW_POSITIONS,
    Workspace,
    type ViewRole,
} from "$lib/workspace/workspace.svelte";
import MainViewer from "./MainViewer.svelte";

vi.mock("$lib/webgl/imageRenderer", () => ({
    BaseImageRenderer: class {
        renderImage() {}
    },
    getBaseUniforms: () => ({}),
}));
const blendShader = vi.hoisted(() => ({ fails: false, tries: 0 }));
vi.mock("$lib/webgl/blendRenderer", () => ({
    BlendRenderer: class {
        setLayers() {
            blendShader.tries++;
            if (blendShader.fails) throw new Error("compile failed");
        }
        setComposite() {}
        renderImage() {}
        dispose() {}
    },
}));
vi.mock("$lib/data/helpers", async (original) => ({
    ...(await original<typeof import("$lib/data/helpers")>()),
    putFormAnnotationValue: vi.fn(async () => {}),
}));
vi.mock("$lib/data/api", async (original) => ({
    ...(await original<typeof import("$lib/data/api")>()),
    createFormAnnotation: vi.fn(),
}));
vi.mock("cornerstone-wado-image-loader", () => ({
    external: {},
    configure: vi.fn(),
}));
vi.mock("cornerstone-core", () => ({}));
vi.mock("dicom-parser", () => ({}));

const SCHEMA = BUILTIN_VIEWER_FORM_SCHEMA_NAMES.POINTSET_REGISTRATION;
const REGISTRATION_SCHEMA = {
    type: "object",
    additionalProperties: {
        type: "array",
        items: {
            oneOf: [
                {
                    type: "object",
                    properties: {
                        x: { type: "number" },
                        y: { type: "number" },
                    },
                    required: ["x", "y"],
                },
                { type: "null" },
            ],
        },
    },
};

/** A form question that takes a list of points. */
const LESIONS: JSONSchema = {
    "x-eyened-widget": "keypoint",
    type: "array",
    items: {
        type: "object",
        properties: { x: { type: "number" }, y: { type: "number" } },
        required: ["x", "y"],
    },
};

/** A point at (n, n). */
const at = (n: number) => ({ x: n, y: n });

/** A 2D context whose every method does nothing. */
const fake2d = new Proxy(
    {},
    { get: () => () => ({ a: 1, width: 0 }), set: () => true },
);

/** This eye's CF (Fixed), IR (Moving) and FAF, with registration 20 of mine (or `owner`'s) holding `formData`, open in the view with R armed; with null, a New registration is open instead. Image and viewer pixels are the same in both cells. */
async function inView(
    formData: Record<string, unknown> | null,
    { frame = false, md = true, owner = { id: ME, name: "Me" } } = {},
) {
    formSchemasByName.set(SCHEMA, {
        id: 4,
        name: SCHEMA,
        schema: REGISTRATION_SCHEMA,
    } as never);
    if (formData)
        formAnnotations.set(20, {
            id: 20,
            form_schema_id: 4,
            creator: owner,
            form_data: formData,
        } as never);
    const workspace = new Workspace();
    const modalities = {
        cf: "ColorFundus",
        ir: "InfraredReflectance",
        faf: "Autofluorescence",
    };
    const loaded = new SvelteMap<string, AbstractImage>();
    for (const [id, modality] of Object.entries(modalities)) {
        const { image } = viewerOf("colour", { workspace, imageId: id });
        Object.assign(image, {
            webgl: {
                shaders: {},
                gl: { getParameter: () => 16 },
                clear: () => {},
            },
            getRenderBounds: () => ({}),
            segmentationItems: new SvelteMap(),
        });
        Object.assign(image.instance, {
            id: id.toUpperCase(),
            patient: { id: 1 },
            study: { id: 2, date: "2024-03-12" },
            laterality: "R",
            modality,
        });
        loaded.set(id, image);
    }
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(
        fake2d as never,
    );
    workspace.hydrate(
        Object.keys(modalities).map((id) => entry(id)),
        { ...NO_URL, layout: "1x1", v: [{ id: "cf" }] },
    );
    const context = new Map<string, unknown>([
        [
            "viewerWindowContext",
            {
                viewState: workspace,
                topViewers: new Map(),
                images: loaded,
                instanceIds: ["CF", "IR", "FAF"],
                photoLocators: new Map(),
                photoLocatorSets: [],
                enfaceProjectionManagers: new Map(),
                octaFlowReady: new Map(),
                twins: new Map(),
                registration: {
                    revision: 0,
                    getPosition: vi.fn(),
                    setPosition: vi.fn(),
                    getLinkedImgIds: () => new Set(),
                    getRegistrationItem: () => undefined,
                },
                addViewer: () => () => {},
                blendStyles: new BlendStyles(),
            },
        ],
        ["workspace", workspace],
        [
            "globalContext",
            {
                user: { id: ME },
                canEdit: (a: { creator: { id: number } }) =>
                    a.creator.id === ME,
            },
        ],
    ]);
    const viewer = ((anchor: never, id: () => string) =>
        MainViewer(anchor, {
            image: loaded.get(id())!,
        })) as unknown as Snippet<[string]>;
    if (frame) {
        mockWidth({ md, xlg: md });
        render(WorkspaceFrame, {
            props: {
                viewer,
                tile: viewer,
                titleFor: () => null,
                instanceFor: (id: string) => instance(id),
                onaddimages: () => {},
                onremoveimage: async () => {},
                unlinksFrom: () => null,
            },
            context,
        });
    } else {
        render(ToolOptionsBar, { context });
        render(ViewportGrid, {
            props: { viewer, titleFor: () => null, onchooseimage: () => {} },
            context,
        });
    }
    workspace.openRegistrationView(formData ? 20 : null, "cf", "ir");
    workspace.arm("registration");
    await tick();
    for (const role of ["fixed", "moving"] as const)
        viewerIn(workspace, role).transform = Matrix.identity;
    return { workspace };
}

const viewerIn = (workspace: Workspace, role: ViewRole): ViewerContext =>
    workspace.handleAt(VIEW_POSITIONS[role])!.layers!.viewerContext;
const imageIn = (role: "Fixed" | "Moving") =>
    screen
        .getByRole("group", { name: new RegExp(`^${role}`) })
        .querySelector<HTMLElement>(".viewer")!;
/** The stepper's text. */
const stepper = () =>
    screen
        .getByRole("group", { name: "Pairs" })
        .querySelector("[data-slot=pair-text]")!;
const row2 = () =>
    document.querySelector<HTMLElement>(
        "[data-slot=tool-options] [role=status]",
    )!;

async function click(el: HTMLElement, x: number, y: number, init = {}) {
    const p = { pointerId: 1, button: 0, clientX: x, clientY: y, ...init };
    await fireEvent.pointerMove(el, p);
    await fireEvent.pointerDown(el, p);
    await fireEvent.pointerUp(el, p);
    flushSync();
}

/** A key pressed where focus is, and let go. */
async function press(key: string, init: KeyboardEventInit = {}) {
    const code = key === " " ? "Space" : key;
    const target = document.activeElement as HTMLElement;
    await fireEvent.keyDown(target, { key, code, ...init });
    await fireEvent.keyUp(target, { key, code, ...init });
    flushSync();
}

/** Repaints a cell; returns the circles drawn around a point, each with its radius and whether it is dashed, smallest first. */
function ringsAt(workspace: Workspace, role: ViewRole, n: number) {
    const viewer = viewerIn(workspace, role);
    const circles: { r: number; dashed: boolean }[] = [];
    let dash: number[] = [];
    const record: Record<string, unknown> = {
        setLineDash: (d: number[]) => (dash = d),
        getLineDash: () => dash,
        arc: (x: number, y: number, r: number) => {
            if (Math.round(x) === n && Math.round(y) === n)
                circles.push({ r, dashed: dash.length > 0 });
        },
    };
    viewer.context2D = new Proxy(
        {},
        {
            get: (_, name) =>
                record[name as string] ?? (() => ({ a: 1, width: 0 })),
            set: () => true,
        },
    ) as never;
    viewer.measure = null;
    viewer.repaint();
    return circles.sort((a, b) => a.r - b.r);
}

/** What has been sent to the server, by registration. */
const sent = () => vi.mocked(putFormAnnotationValue).mock.calls;
/** The registrations created, by their form data. */
const created = () =>
    vi.mocked(createFormAnnotation).mock.calls.map(([body]) => body.form_data);
/** The server's answer to a create: registration 30, stored as the client stores it. */
function answer(body: object) {
    const registration = { ...body, id: 30, creator: { id: ME, name: "Me" } };
    formAnnotations.set(30, registration as never);
    return registration;
}
const field = () => screen.getByRole("combobox", { name: /^Registration/ });
/** The Info panel; below md it covers the images. */
const info = () => screen.queryByRole("region", { name: "Info" });
async function openInfo() {
    await fireEvent.click(screen.getByRole("button", { name: "Info" }));
    expect(info()).toBeInTheDocument();
}
/** The grid's viewport 1, under the view. */
const gridLayers = (workspace: Workspace) => workspace.handleAt(0)!.layers!;
const gridViewer = () =>
    screen
        .getByRole("group", { name: /^Viewport 1/ })
        .querySelector<HTMLElement>(".viewer")!;

beforeAll(() => {
    mockInert();
    // jsdom has no pointer capture.
    Element.prototype.setPointerCapture ??= () => {};
    Element.prototype.releasePointerCapture ??= () => {};
});
beforeEach(() => {
    vi.mocked(putFormAnnotationValue).mockClear();
    vi.mocked(createFormAnnotation).mockReset();
    vi.mocked(createFormAnnotation).mockImplementation(async (body) =>
        answer(body),
    );
});
afterEach(() => {
    formAnnotations.clear();
    formAnnotationSavers.clear();
    formSchemasByName.clear();
    Object.assign(blendShader, { fails: false, tries: 0 });
});

describe("pairs in the registration view", () => {
    it("start a new Moving at the first pair missing its Moving point; a click in Moving fills it and saves the whole registration once", async () => {
        const fixed = [at(100), at(200), at(300)];
        await inView({ CF: fixed });
        expect(stepper()).toHaveTextContent(/^Pair 1 of 3 · Moving missing$/);
        await click(imageIn("Moving"), 150, 150);
        await waitFor(() =>
            expect(sent()).toEqual([[20, { CF: fixed, IR: [at(150)] }]]),
        );
        // The finished pair moves the stepper on to the next pair missing its Moving point, named on row 2.
        expect(stepper()).toHaveTextContent(/^Pair 2 of 3 · Moving missing$/);
        expect(row2()).toHaveTextContent(/^Pair 2 of 3 · Moving missing$/);
        // On pair 3, Moving's click fills pair 3, not the first empty number; the stepper goes back to pair 2.
        await fireEvent.click(
            screen.getByRole("button", { name: "Next pair" }),
        );
        await click(imageIn("Moving"), 350, 350);
        await waitFor(() =>
            expect(sent().at(-1)).toEqual([
                20,
                { CF: fixed, IR: [at(150), null, at(350)] },
            ]),
        );
        expect(stepper()).toHaveTextContent(/^Pair 2 of 3 · Moving missing$/);
        // With no pair missing Moving, the stepper stays on the pair just finished.
        await click(imageIn("Moving"), 250, 250);
        await waitFor(() =>
            expect(sent().at(-1)).toEqual([
                20,
                { CF: fixed, IR: [at(150), at(250), at(350)] },
            ]),
        );
        expect(stepper()).toHaveTextContent(/^Pair 2 of 3$/);
    });

    it("with the pair full, a click in Fixed starts a new pair one past every image's numbers; its half waits, unsent, while Moving is selected, and Moving's click saves the pair once", async () => {
        const faf = [null, null, at(50)];
        const { workspace } = await inView({
            CF: [at(100)],
            IR: [at(110)],
            FAF: faf,
        });
        expect(stepper()).toHaveTextContent(/^Pair 1 of 1$/);
        expect(row2()).toHaveTextContent(
            "1 of 3 pairs · click a spot in Fixed, then the same spot in Moving",
        );
        await click(imageIn("Fixed"), 200, 200);
        expect(stepper()).toHaveTextContent(/^Pair 2 of 2$/);
        expect(row2()).toHaveTextContent(
            "Click the same spot in Moving to finish pair 2 · Esc takes the point back",
        );
        workspace.setViewTarget("moving");
        await tick();
        expect(stepper()).toHaveTextContent(/^Pair 2 of 2$/);
        expect(sent()).toEqual([]);
        await click(imageIn("Moving"), 210, 210);
        // FAF's point 3 isn't joined: the pair is point 4 on both.
        await waitFor(() =>
            expect(sent()).toEqual([
                [
                    20,
                    {
                        CF: [at(100), null, null, at(200)],
                        IR: [at(110), null, null, at(210)],
                        FAF: faf,
                    },
                ],
            ]),
        );
        expect(row2()).toHaveTextContent(
            "2 of 3 pairs · click a spot in Fixed, then the same spot in Moving",
        );
    });

    it("drop the half point, unsent, on Esc and on a new image in Moving", async () => {
        const { workspace } = await inView({ CF: [at(100)], IR: [at(110)] });
        await click(imageIn("Fixed"), 200, 200);
        await fireEvent.keyDown(imageIn("Fixed"), { key: "Escape" });
        expect(stepper()).toHaveTextContent(/^Pair 1 of 1$/);
        expect(row2()).toHaveTextContent("1 of 3 pairs");
        expect(workspace.armedTool).toBe("registration");

        await click(imageIn("Fixed"), 200, 200);
        workspace.setViewTarget("moving");
        workspace.loadSelected("faf");
        await tick();
        // CF's point 1 is IR's too.
        expect(stepper()).toHaveTextContent(
            /^Pair 1 of 1 · Moving missing · also IR$/,
        );
        expect(sent()).toEqual([]);
    });

    it("‹ › and [ ] step through the pairs, centring both cells on the pair, and stop at the ends with a reason", async () => {
        const { workspace } = await inView({
            CF: [at(100), at(200), at(300)],
            IR: [at(110), at(210), at(310)],
        });
        const previous = screen.getByRole("button", { name: "Previous pair" });
        const next = screen.getByRole("button", { name: "Next pair" });
        expect(stepper()).toHaveTextContent(/^Pair 1 of 3$/);
        expect(previous).toHaveAttribute("aria-disabled", "true");
        expect(previous).toHaveAccessibleDescription("This is the first pair");

        await fireEvent.click(next);
        expect(stepper()).toHaveTextContent(/^Pair 2 of 3$/);
        const centre = { x: 50, y: 50 };
        const shown = (role: ViewRole, n: number) => {
            const p = viewerIn(workspace, role).imageToViewerCoordinates(at(n));
            return { x: Math.round(p.x), y: Math.round(p.y) };
        };
        expect(shown("fixed", 200)).toEqual(centre);
        expect(shown("moving", 210)).toEqual(centre);

        await fireEvent.keyDown(imageIn("Fixed"), {
            key: "]",
            code: "BracketRight",
        });
        await fireEvent.keyDown(imageIn("Fixed"), {
            key: "]",
            code: "BracketRight",
        });
        expect(stepper()).toHaveTextContent(/^Pair 3 of 3$/);
        expect(next).toHaveAttribute("aria-disabled", "true");
        expect(next).toHaveAccessibleDescription("This is the last pair");
        await fireEvent.keyDown(imageIn("Fixed"), {
            key: "[",
            code: "BracketLeft",
        });
        expect(stepper()).toHaveTextContent(/^Pair 2 of 3$/);
        await expectNoAxeViolations(
            document.querySelector<HTMLElement>("[data-slot=tool-options]")!,
        );
    });

    it("a click on a point, with R or the Cursor, goes to its pair; the Cursor doesn't select the registration", async () => {
        const { workspace } = await inView({
            CF: [at(100), at(200), at(300)],
            IR: [at(110), at(210), at(310)],
        });
        await click(imageIn("Moving"), 310, 310);
        expect(stepper()).toHaveTextContent(/^Pair 3 of 3$/);
        expect(formAnnotations.get(20)!.form_data).toEqual({
            CF: [at(100), at(200), at(300)],
            IR: [at(110), at(210), at(310)],
        });

        workspace.arm("cursor");
        await tick();
        await click(imageIn("Fixed"), 200, 200);
        const { selection } = workspace.handleAt(VIEW_POSITIONS.fixed)!.layers!;
        expect(selection.value).toBeNull();
        workspace.arm("registration");
        await tick();
        expect(stepper()).toHaveTextContent(/^Pair 2 of 3$/);
    });

    it("the Cursor in a cell reaches only the view's registration: a line drawn on Fixed can't be picked or dragged there", async () => {
        const { workspace } = await inView({ CF: [at(100)], IR: [at(110)] });
        const lines = workspace.distanceLinesFor("cf");
        lines.add(new Line(at(300), at(400), 0));
        workspace.arm("cursor");
        await tick();
        const fixed = imageIn("Fixed");
        const p = (n: number) => ({
            pointerId: 1,
            button: 0,
            clientX: n,
            clientY: n,
        });
        await fireEvent.pointerMove(fixed, p(300));
        await fireEvent.pointerDown(fixed, p(300));
        await fireEvent.pointerMove(fixed, p(350));
        await fireEvent.pointerUp(fixed, p(350));
        flushSync();
        expect(lines.lines[0].start).toEqual(at(300));
        const { selection } = workspace.handleAt(VIEW_POSITIONS.fixed)!.layers!;
        expect(selection.value).toBeNull();
    });

    it("the Blend cell follows the view: its registration however few pairs it has, a New one from its first save, its Moving, and none while Moving is empty", async () => {
        const three = [at(100), at(200), at(300)];
        const { workspace } = await inView({ CF: [at(100)], IR: [at(110)] });
        const blend = () =>
            workspace.handleAt(VIEW_POSITIONS.blend)!.layers!.blend;
        formAnnotations.set(40, {
            id: 40,
            form_schema_id: 4,
            creator: { id: ME, name: "Me" },
            form_data: { CF: three, IR: three },
        } as never);
        expect(blend().registration?.id).toBe(20);
        expect(blend().other?.image_id).toBe("ir");
        workspace.openRegistrationView(40, "cf", "faf");
        await tick();
        expect(blend().registration?.id).toBe(40);
        expect(blend().other?.image_id).toBe("faf");
        workspace.openRegistrationView(null, "cf", "ir");
        await tick();
        expect(blend().registration).toBeNull();
        for (const role of ["fixed", "moving"] as const)
            viewerIn(workspace, role).transform = Matrix.identity;
        await click(imageIn("Fixed"), 100, 100);
        await click(imageIn("Moving"), 110, 110);
        await waitFor(() =>
            expect(workspace.registrationView!.id).not.toBeNull(),
        );
        await tick();
        expect(blend().registration?.id).toBe(workspace.registrationView!.id);
        workspace.closeRegistrationView();
        await tick();
        workspace.openRegistrationView(40, "cf", null);
        await tick();
        expect(blend().mode).toBe("overlay");
        expect(blend().other).toBeNull();
    });

    it("the view's mode isn't the one a new blend in the grid starts in; a grid blend's is", async () => {
        const three = [at(100), { x: 200, y: 100 }, at(300)];
        const { workspace } = await inView({ CF: three, IR: three });
        workspace.setViewMode("flicker");
        await tick();
        expect(
            workspace.handleAt(VIEW_POSITIONS.blend)!.layers!.blend.mode,
        ).toBe("flicker");
        expect(workspace.blendMode).toBe("overlay");
        workspace.closeRegistrationView();
        await tick();
        workspace.handleAt(0)!.layers!.blend.setMode("checker");
        expect(workspace.blendMode).toBe("checker");
    });

    it("the Blend cell keeps its own words when it can't draw: the pairs to place, over Fixed untinted, and a failed blend's note, whose Close doesn't try again", async () => {
        const points = [at(100), { x: 200, y: 100 }, at(300)];
        // Stored under the viewers' own IDs too, which the alignment reads.
        const data = (n: number) => {
            const list = points.slice(0, n);
            return { CF: list, IR: list, cf: list, ir: list };
        };
        const { workspace } = await inView(data(2));
        const { blend, viewerContext } = workspace.handleAt(
            VIEW_POSITIONS.blend,
        )!.layers!;
        const cell = screen.getByRole("group", { name: /^Blend · / });
        const note = () =>
            cell.querySelector<HTMLElement>("[data-slot=failure-note]");
        expect(cell).toHaveTextContent(
            "Place 1 more pair to line up the images",
        );
        expect(cell).not.toHaveTextContent("Blend off");
        expect(blend.layers(viewerContext)).toBeNull();

        blendShader.fails = true;
        formAnnotations.set(20, {
            ...formAnnotations.get(20)!,
            form_data: data(3),
        } as never);
        await tick();
        expect(note()).toHaveTextContent(/^Couldn't blend these images$/);
        await expectNoAxeViolations(note()!);
        await fireEvent.click(
            within(note()!).getByRole("button", { name: "Close" }),
        );
        expect(note()).toBeNull();
        expect(blendShader.tries).toBe(1);
        workspace.setViewMode("checker");
        await tick();
        expect(blendShader.tries).toBe(2);
        expect(note()).toHaveTextContent("Couldn't blend these images");
    });

    it("ring the stepper's pair on both images, and the half point with a dashed ring until its partner lands", async () => {
        const { workspace } = await inView({
            CF: [at(100), at(200)],
            IR: [at(110), at(210)],
        });
        const ringed = (role: ViewRole, n: number) => {
            const circles = ringsAt(workspace, role, n);
            const ring = circles.at(-1);
            return ring && ring.r > circles[0].r
                ? { dashed: ring.dashed }
                : null;
        };
        expect(ringed("fixed", 100)).toEqual({ dashed: false });
        expect(ringed("moving", 110)).toEqual({ dashed: false });
        expect(ringed("fixed", 200)).toBeNull();

        await click(imageIn("Fixed"), 300, 300);
        expect(ringed("fixed", 300)).toEqual({ dashed: true });
        expect(ringed("fixed", 100)).toBeNull();
        await click(imageIn("Moving"), 310, 310);
        expect(ringed("fixed", 300)).toEqual({ dashed: false });
        expect(ringed("moving", 310)).toEqual({ dashed: false });
    });

    it("⌘/Ctrl-click on a marker places a point there, starting the next pair", async () => {
        await inView({ CF: [at(100)], IR: [at(110)] });
        await click(imageIn("Fixed"), 100, 100, { ctrlKey: true });
        expect(stepper()).toHaveTextContent(/^Pair 2 of 2$/);
        await click(imageIn("Moving"), 110, 110, { metaKey: true });
        await waitFor(() =>
            expect(sent()).toEqual([
                [20, { CF: [at(100), at(100)], IR: [at(110), at(110)] }],
            ]),
        );
    });
    it("place a whole pair by keyboard: Space in Fixed, Tab to Moving with the cursor on at the same spot, Space there; row 2 says how", async () => {
        await inView({ CF: [at(10)], IR: [at(12)] });
        imageIn("Fixed").focus();
        await press("Enter");
        expect(row2()).toHaveTextContent(
            "1 of 3 pairs · Arrows move, Space places the point in Fixed",
        );
        // The cursor starts in the middle, (50, 50).
        await press("ArrowRight");
        await press(" ");
        expect(stepper()).toHaveTextContent(/^Pair 2 of 2$/);
        expect(row2()).toHaveTextContent(
            "1 of 3 pairs · Tab to Moving, then Space places the same spot",
        );
        await press("Tab");
        expect(document.activeElement).toBe(imageIn("Moving"));
        await press("ArrowDown");
        await press(" ");
        await waitFor(() =>
            expect(sent()).toEqual([
                [
                    20,
                    {
                        CF: [at(10), { x: 51, y: 50 }],
                        IR: [at(12), { x: 51, y: 51 }],
                    },
                ],
            ]),
        );
        expect(row2()).toHaveTextContent(
            "2 of 3 pairs · Arrows move, Space places the point in Moving",
        );
    });

    it("⌘/Ctrl+Space places on top of a marker, starting the next pair", async () => {
        await inView({ CF: [at(50)], IR: [at(50)] });
        imageIn("Fixed").focus();
        await press("Enter");
        await press(" ", { ctrlKey: true });
        expect(stepper()).toHaveTextContent(/^Pair 2 of 2$/);
        await press("Tab");
        await press(" ", { metaKey: true });
        await waitFor(() =>
            expect(sent()).toEqual([
                [20, { CF: [at(50), at(50)], IR: [at(50), at(50)] }],
            ]),
        );
    });
});

describe("a New registration in the view", () => {
    it("is created by its first complete pair, in one request with both points; then later pairs save it as any registration", async () => {
        const { workspace } = await inView(null);
        expect(field()).toHaveTextContent("New registration");
        await click(imageIn("Fixed"), 100, 100);
        expect(created()).toEqual([]);
        await click(imageIn("Moving"), 110, 110);
        await waitFor(() =>
            expect(createFormAnnotation).toHaveBeenCalledWith({
                form_schema_id: 4,
                patient_id: 1,
                study_id: 2,
                image_id: "CF",
                laterality: "R",
                sub_task_id: undefined,
                form_data: { CF: [at(100)], IR: [at(110)] },
            }),
        );
        await waitFor(() => expect(workspace.registrationView?.id).toBe(30));
        expect(field()).toHaveTextContent("Registration 30 · OD");
        expect(sent()).toEqual([]);

        await click(imageIn("Fixed"), 200, 200);
        await click(imageIn("Moving"), 210, 210);
        await waitFor(() =>
            expect(sent()).toEqual([
                [30, { CF: [at(100), at(200)], IR: [at(110), at(210)] }],
            ]),
        );
        expect(createFormAnnotation).toHaveBeenCalledTimes(1);
    });

    it("stores nothing when left with a half pair, and leaves as any registration with nothing to select; Esc drops the half point, and the first complete pair is created without it", async () => {
        const { workspace } = await inView(null);
        await click(imageIn("Fixed"), 100, 100);
        await fireEvent.click(
            screen.getByRole("button", { name: "Back to grid" }),
        );
        await tick();
        expect(created()).toEqual([]);
        expect(formAnnotations.size).toBe(0);
        expect(workspace.armedTool).toBe("cursor");
        expect(gridLayers(workspace).selection.value).toBeNull();
        await waitFor(() => expect(gridViewer()).toHaveFocus());

        workspace.openRegistrationView(null, "cf", "ir");
        workspace.arm("registration");
        await tick();
        for (const role of ["fixed", "moving"] as const)
            viewerIn(workspace, role).transform = Matrix.identity;
        await click(imageIn("Fixed"), 100, 100);
        await fireEvent.keyDown(imageIn("Fixed"), { key: "Escape" });
        await click(imageIn("Fixed"), 200, 200);
        await click(imageIn("Moving"), 210, 210);
        await waitFor(() =>
            expect(created()).toEqual([{ CF: [at(200)], IR: [at(210)] }]),
        );
    });

    it("a pair finished while the create is on its way is saved after it, not created again", async () => {
        let resolve = (_: unknown) => {};
        vi.mocked(createFormAnnotation).mockImplementationOnce(
            (body) =>
                new Promise((done) => (resolve = () => done(answer(body)))),
        );
        await inView(null);
        await click(imageIn("Fixed"), 100, 100);
        await click(imageIn("Moving"), 110, 110);
        await click(imageIn("Fixed"), 200, 200);
        await click(imageIn("Moving"), 210, 210);
        expect(created()).toEqual([{ CF: [at(100)], IR: [at(110)] }]);
        expect(stepper()).toHaveTextContent(/^Pair 2 of 2$/);
        resolve(null);
        await waitFor(() =>
            expect(sent()).toEqual([
                [30, { CF: [at(100), at(200)], IR: [at(110), at(210)] }],
            ]),
        );
        expect(createFormAnnotation).toHaveBeenCalledTimes(1);
    });
});

describe("Delete pair", () => {
    const deletePair = () =>
        screen.getByRole("button", { name: "Delete pair" });
    const noteInFixed = () =>
        screen
            .getByRole("group", { name: /^Fixed/ })
            .querySelector("[data-slot=refusal-note]");
    const del = () => fireEvent.keyDown(imageIn("Fixed"), { key: "Delete" });

    it("removes the stepper's pair at once as one save, and the next pair takes its place; placing it again with clicks works", async () => {
        const { workspace } = await inView({
            CF: [at(100), at(200), at(300)],
            IR: [at(110), at(210), at(310)],
        });
        await fireEvent.click(
            screen.getByRole("button", { name: "Next pair" }),
        );
        await fireEvent.click(deletePair());
        await waitFor(() =>
            expect(sent()).toEqual([
                [
                    20,
                    {
                        CF: [at(100), null, at(300)],
                        IR: [at(110), null, at(310)],
                    },
                ],
            ]),
        );
        expect(stepper()).toHaveTextContent(/^Pair 2 of 2$/);
        expect(row2()).toHaveTextContent(
            "Pair deleted · Ctrl+Z brings it back",
        );

        // Without dragging: the pair goes and is placed again with two clicks.
        // ‹ › centred the cells; image and viewer pixels are the same again.
        for (const role of ["fixed", "moving"] as const)
            viewerIn(workspace, role).transform = Matrix.identity;
        await click(imageIn("Fixed"), 205, 205);
        await click(imageIn("Moving"), 215, 215);
        await waitFor(() =>
            expect(sent().at(-1)).toEqual([
                20,
                {
                    CF: [at(100), null, at(300), at(205)],
                    IR: [at(110), null, at(310), at(215)],
                },
            ]),
        );
    });

    it("with Del, keeps a Fixed point another image has, says so on row 2, then has nothing to remove and refuses in the same words", async () => {
        const faf = [null, at(50)];
        await inView({
            CF: [at(100), at(200), at(300)],
            IR: [at(110), at(210), at(310)],
            FAF: faf,
        });
        await fireEvent.click(
            screen.getByRole("button", { name: "Next pair" }),
        );
        await del();
        await waitFor(() =>
            expect(sent()).toEqual([
                [
                    20,
                    {
                        CF: [at(100), at(200), at(300)],
                        IR: [at(110), null, at(310)],
                        FAF: faf,
                    },
                ],
            ]),
        );
        expect(stepper()).toHaveTextContent(
            /^Pair 2 of 3 · Moving missing · also FAF$/,
        );
        expect(row2()).toHaveTextContent(
            "Pair deleted · its Fixed point stays, as FAF has it too · Ctrl+Z brings the pair back",
        );

        const NOTHING =
            "Nothing to delete: this pair has no Moving point, and FAF has its Fixed point too";
        expect(deletePair()).toHaveAttribute("aria-disabled", "true");
        expect(deletePair()).toHaveAccessibleDescription(NOTHING);
        await del();
        expect(row2()).toHaveTextContent(NOTHING);
        expect(noteInFixed()).toHaveTextContent(NOTHING);
        expect(sent()).toHaveLength(1);
    });

    it("leaves a half point to Esc: with nothing saved in its pair, Del refuses and the point stays", async () => {
        await inView({ CF: [at(100)], IR: [at(110)] });
        await click(imageIn("Fixed"), 200, 200);
        const WAITING =
            "Nothing to delete: this pair isn't saved yet · Esc takes the point back";
        expect(deletePair()).toHaveAccessibleDescription(WAITING);
        await del();
        expect(row2()).toHaveTextContent(WAITING);
        expect(stepper()).toHaveTextContent(/^Pair 2 of 2$/);
        expect(sent()).toEqual([]);
    });
});

describe("the registration view's undo", () => {
    const key = (role: "Fixed" | "Moving", key: "z" | "y") =>
        fireEvent.keyDown(imageIn(role), { key, ctrlKey: true });
    const stored = () => formAnnotations.get(20)!.form_data;

    it("takes back Delete pair and a placed pair from either cell, and Redo does them again, each saving the whole registration", async () => {
        const start = { CF: [at(100), at(200)], IR: [at(110), at(210)] };
        const { workspace } = await inView(start);
        await fireEvent.click(
            screen.getByRole("button", { name: "Delete pair" }),
        );
        const deleted = { CF: [null, at(200)], IR: [null, at(210)] };
        await waitFor(() => expect(sent()).toEqual([[20, deleted]]));

        workspace.setViewTarget("moving");
        await tick();
        await key("Moving", "z");
        expect(stored()).toEqual(start);
        await waitFor(() => expect(sent().at(-1)).toEqual([20, start]));
        await key("Fixed", "y");
        expect(stored()).toEqual(deleted);
        await waitFor(() => expect(sent().at(-1)).toEqual([20, deleted]));
        await key("Fixed", "z");
        expect(stored()).toEqual(start);

        // A new pair, then undone from Moving.
        for (const role of ["fixed", "moving"] as const)
            viewerIn(workspace, role).transform = Matrix.identity;
        await click(imageIn("Fixed"), 300, 300);
        await click(imageIn("Moving"), 310, 310);
        await waitFor(() =>
            expect(stored()).toEqual({
                CF: [at(100), at(200), at(300)],
                IR: [at(110), at(210), at(310)],
            }),
        );
        await key("Moving", "z");
        expect(stored()).toEqual(start);
        await waitFor(() => expect(sent().at(-1)).toEqual([20, start]));
    });

    it("Undo and Redo of Delete pair put the stepper on the pair they changed", async () => {
        const five = (n: number) =>
            [100, 200, 300, 400, 500].map((p) => at(p + n));
        await inView({ CF: five(0), IR: five(10) });
        const next = () =>
            fireEvent.click(screen.getByRole("button", { name: "Next pair" }));
        await next();
        await fireEvent.click(
            screen.getByRole("button", { name: "Delete pair" }),
        );
        await next();
        expect(stepper()).toHaveTextContent(/^Pair 3 of 4$/);
        await key("Fixed", "z");
        expect(stepper()).toHaveTextContent(/^Pair 2 of 5$/);
        await key("Fixed", "y");
        expect(stepper()).toHaveTextContent(/^Pair 2 of 4$/);
    });

    it("Undo of Delete pair on the last pair puts the stepper back on it, and Redo goes back to the pair before", async () => {
        await inView({
            CF: [at(100), at(200), at(300)],
            IR: [at(110), at(210), at(310)],
        });
        const next = () =>
            fireEvent.click(screen.getByRole("button", { name: "Next pair" }));
        await next();
        await next();
        await fireEvent.click(
            screen.getByRole("button", { name: "Delete pair" }),
        );
        expect(stepper()).toHaveTextContent(/^Pair 2 of 2$/);
        await key("Moving", "z");
        expect(stepper()).toHaveTextContent(/^Pair 3 of 3$/);
        await key("Moving", "y");
        expect(stepper()).toHaveTextContent(/^Pair 2 of 2$/);
    });

    it("Undo and Redo of a moved point put the stepper on its pair", async () => {
        await inView({
            CF: [at(100), at(200), at(300)],
            IR: [at(110), at(210), at(310)],
        });
        const moving = imageIn("Moving");
        const p = (n: number) => ({
            pointerId: 1,
            button: 0,
            clientX: n,
            clientY: n,
        });
        await fireEvent.pointerMove(moving, p(310));
        await fireEvent.pointerDown(moving, p(310));
        await fireEvent.pointerMove(moving, p(330));
        await fireEvent.pointerUp(moving, p(330));
        await waitFor(() => expect(sent()).toHaveLength(1));
        expect(stepper()).toHaveTextContent(/^Pair 3 of 3$/);
        const previous = () =>
            fireEvent.click(
                screen.getByRole("button", { name: "Previous pair" }),
            );
        await previous();
        await previous();
        await key("Moving", "z");
        expect(stepper()).toHaveTextContent(/^Pair 3 of 3$/);
        await previous();
        await key("Moving", "y");
        expect(stepper()).toHaveTextContent(/^Pair 3 of 3$/);
    });

    it("takes back a point dragged with R; its Undo is named for the view and off while a half pair waits; the history is the view's and ends with it", async () => {
        const start = { CF: [at(100)], IR: [at(110)] };
        const moved = { CF: [at(100)], IR: [at(130)] };
        const { workspace } = await inView(start);
        const moving = imageIn("Moving");
        const p = (n: number) => ({
            pointerId: 1,
            button: 0,
            clientX: n,
            clientY: n,
        });
        await fireEvent.pointerMove(moving, p(110));
        await fireEvent.pointerDown(moving, p(110));
        await fireEvent.pointerMove(moving, p(130));
        await fireEvent.pointerUp(moving, p(130));
        await waitFor(() => expect(sent().at(-1)).toEqual([20, moved]));

        const undo = () =>
            screen.getByRole("button", {
                name: "Undo in the registration view",
            });
        await click(imageIn("Fixed"), 200, 200);
        expect(undo()).toHaveAttribute("aria-disabled", "true");
        await key("Fixed", "z");
        expect(stored()).toEqual(moved);
        await fireEvent.keyDown(imageIn("Fixed"), { key: "Escape" });
        expect(undo()).toHaveAttribute("aria-disabled", "false");
        await fireEvent.click(undo());
        expect(stored()).toEqual(start);
        await waitFor(() => expect(sent().at(-1)).toEqual([20, start]));

        // Not on the images' own histories; reopening starts empty.
        for (const role of ["fixed", "moving"] as const)
            expect(viewerIn(workspace, role).image.history.can("undo")).toBe(
                false,
            );
        const redo = () =>
            screen.getByRole("button", {
                name: "Redo in the registration view",
            });
        expect(redo()).toHaveAttribute("aria-disabled", "false");
        workspace.closeRegistrationView();
        workspace.openRegistrationView(20, "cf", "ir");
        await tick();
        expect(redo()).toHaveAttribute("aria-disabled", "true");
    });
});

describe("leaving the registration view", () => {
    const back = () =>
        fireEvent.click(screen.getByRole("button", { name: "Back to grid" }));

    it("Back to grid drops the half pair unsent, arms the Cursor and selects the registration on Fixed's viewport with its eye open there and focus on it; the bar names it type first", async () => {
        const { workspace } = await inView({ CF: [at(50)], IR: [at(50)] });
        await click(imageIn("Fixed"), 100, 100);
        await back();
        await tick();
        expect(workspace.registrationView).toBeNull();
        expect(workspace.armedTool).toBe("cursor");
        const layers = gridLayers(workspace);
        expect(layers.selection.value).toEqual({ kind: "pointset", id: 20 });
        expect(layers.mainViewerContext.shownPointsets.has(20)).toBe(true);
        await waitFor(() => expect(gridViewer()).toHaveFocus());
        expect(
            screen.getByText("Registration · Yours · 20 · OD"),
        ).toBeInTheDocument();
        for (const name of ["Hide", "Delete", "Options"])
            expect(screen.getByRole("button", { name })).toBeInTheDocument();
        expect(sent()).toEqual([]);
    });

    it("each Esc takes back one thing: the half point, the keyboard cursor, R, then the view, with no deselect step", async () => {
        const { workspace } = await inView({ CF: [at(50)], IR: [at(50)] });
        await click(imageIn("Fixed"), 100, 100);
        imageIn("Fixed").focus();
        await press("Enter");
        const fixed = viewerIn(workspace, "fixed");
        expect(fixed.keyboardCursor.on).toBe(true);

        await press("Escape");
        expect(workspace.registrationView?.half).toBeNull();
        expect(fixed.keyboardCursor.on).toBe(true);
        await press("Escape");
        expect(fixed.keyboardCursor.on).toBe(false);
        expect(workspace.armedTool).toBe("registration");
        await press("Escape");
        expect(workspace.armedTool).toBe("cursor");
        expect(workspace.registrationView).not.toBeNull();
        // Something selected in Fixed doesn't hold the view.
        workspace
            .handleAt(VIEW_POSITIONS.fixed)!
            .layers!.selection.select({ kind: "pointset", id: 20 });
        await press("Escape");
        expect(workspace.registrationView).toBeNull();
        expect(gridLayers(workspace).selection.value).toEqual({
            kind: "pointset",
            id: 20,
        });
        await waitFor(() => expect(gridViewer()).toHaveFocus());
        expect(sent()).toEqual([]);
    });

    it("Esc while a form question places ends placing and leaves the half point, which the next Esc drops", async () => {
        const { workspace } = await inView({ CF: [at(50)], IR: [at(50)] });
        await click(imageIn("Fixed"), 100, 100);
        const half = workspace.registrationView!.half;
        expect(half).not.toBeNull();
        workspace.place(
            new FormPointSession({
                key: "form:9:lesions",
                formId: 9,
                canEdit: true,
                pointStyle: "cross",
                radius: 12,
                color: "red",
                form: "Lesions #9",
                analysis: analyzePointSchema(LESIONS)!,
                initialValue: [],
                setFieldValue: () => {},
            }),
        );
        await tick();
        imageIn("Fixed").focus();

        await press("Escape");
        expect(pointArming.session).toBeNull();
        expect(workspace.armedTool).toBe("cursor");
        expect(workspace.registrationView!.half).toEqual(half);

        await press("Escape");
        expect(workspace.registrationView!.half).toBeNull();
        expect(sent()).toEqual([]);
    });

    it("with no grid viewport showing Fixed, Fixed loads into the selected viewport, which gets the registration and focus", async () => {
        const { workspace } = await inView({ CF: [at(50)], IR: [at(50)] });
        workspace.load(0, "faf");
        await tick();
        await back();
        expect(workspace.slots.map((slot) => slot.imageId)).toEqual(["cf"]);
        await waitFor(() =>
            expect(gridLayers(workspace).viewerContext.image.image_id).toBe(
                "cf",
            ),
        );
        expect(gridLayers(workspace).selection.value).toEqual({
            kind: "pointset",
            id: 20,
        });
        await waitFor(() => expect(gridViewer()).toHaveFocus());
    });

    it("a removed Moving image leaves the view by the same rule", async () => {
        const { workspace } = await inView({ CF: [at(50)], IR: [at(50)] });
        workspace.removeImage("ir");
        await tick();
        expect(workspace.registrationView).toBeNull();
        expect(workspace.armedTool).toBe("cursor");
        expect(gridLayers(workspace).selection.value).toEqual({
            kind: "pointset",
            id: 20,
        });
    });

    it("the open registration deleted elsewhere leaves the view with nothing selected, and row 2 says it was deleted", async () => {
        const { workspace } = await inView({ CF: [at(50)], IR: [at(50)] });
        formAnnotations.delete(20);
        await tick();
        expect(workspace.registrationView).toBeNull();
        expect(workspace.armedTool).toBe("cursor");
        const layers = gridLayers(workspace);
        expect(layers.selection.value).toBeNull();
        expect(layers.mainViewerContext.shownPointsets.has(20)).toBe(false);
        expect(row2()).toHaveTextContent(
            "Registration [20] was deleted, so the registration view closed",
        );
        await waitFor(() => expect(gridViewer()).toHaveFocus());
    });
});

describe("a pair that doesn't save", () => {
    const noteIn = (role: "Fixed" | "Moving") =>
        screen
            .getByRole("group", { name: new RegExp(`^${role}`) })
            .querySelector<HTMLElement>("[data-slot=failure-note]");
    const PAIR_2 =
        "Couldn't save pair 2 · it saves with the next pair, or Retry";
    const offline = () =>
        vi
            .mocked(putFormAnnotationValue)
            .mockRejectedValueOnce(new Error("offline"));

    afterEach(() => {
        // The tracker is page-wide; this file's savers leave it with each test.
        saveTracker.savers = [];
        vi.mocked(putFormAnnotationValue)
            .mockReset()
            .mockImplementation(async () => {});
    });

    it("leaves a note with Retry and Close on the cell where the pair was finished and warns on row 2; placing goes on, and the next pair's save sends the whole registration and ends both", async () => {
        await inView({ CF: [at(100)], IR: [at(110)] });
        offline();
        await click(imageIn("Fixed"), 200, 200);
        await click(imageIn("Moving"), 210, 210);
        await waitFor(() => expect(noteIn("Moving")).toHaveTextContent(PAIR_2));
        const note = noteIn("Moving")!;
        for (const name of ["Retry", "Close"])
            expect(
                within(note).getByRole("button", { name }),
            ).toBeInTheDocument();
        expect(noteIn("Fixed")).toBeNull();
        expect(row2()).toHaveTextContent(PAIR_2);
        await expectNoAxeViolations(note);

        await click(imageIn("Fixed"), 300, 300);
        await click(imageIn("Moving"), 310, 310);
        await waitFor(() =>
            expect(sent().at(-1)).toEqual([
                20,
                {
                    CF: [at(100), at(200), at(300)],
                    IR: [at(110), at(210), at(310)],
                },
            ]),
        );
        await waitFor(() => expect(noteIn("Moving")).toBeNull());
        expect(row2()).not.toHaveTextContent("Couldn't save");
    });

    it("a registration deleted in another window, which the save finds out, closes the view with nothing selected and row 2 says why; nothing says Saved or offers Retry", async () => {
        const { workspace } = await inView(
            { CF: [at(100)], IR: [at(110)] },
            { frame: true },
        );
        const saveState = document.querySelector<HTMLElement>(
            "[data-header-slot=save-state]",
        )!;
        vi.mocked(putFormAnnotationValue).mockRejectedValueOnce(
            new ApiError(404, "FormAnnotation not found"),
        );
        await click(imageIn("Fixed"), 200, 200);
        await click(imageIn("Moving"), 210, 210);
        await waitFor(() => expect(workspace.registrationView).toBeNull());
        expect(row2()).toHaveTextContent(
            "Registration [20] was deleted, so the registration view closed",
        );
        expect(workspace.armedTool).toBe("cursor");
        expect(gridLayers(workspace).selection.value).toBeNull();
        expect(formAnnotations.has(20)).toBe(false);
        expect(saveState).not.toHaveTextContent(/\w/);
        for (const name of ["Show", "Retry"])
            expect(screen.queryByRole("button", { name })).toBeNull();
        expect(saveTracker.firstUnsaved()).toBeUndefined();
    });

    it("a Delete pair, Undo or Redo that doesn't save warns on row 2 in its own words, with no note on a cell, and the toast names the cell; the next save that works ends it", async () => {
        await inView(
            { CF: [at(100), at(200)], IR: [at(110), at(210)] },
            { frame: true },
        );
        const undoKey = (key: "z" | "y") =>
            fireEvent.keyDown(imageIn("Fixed"), { key, ctrlKey: true });
        // To the end, as the toast has no Retry to point to.
        const warning = (change: string) =>
            new RegExp(
                `Couldn't save ${change} · it saves with the next change$`,
            );
        offline();
        await fireEvent.click(
            screen.getByRole("button", { name: "Delete pair" }),
        );
        await waitFor(() =>
            expect(row2()).toHaveTextContent(warning("the deleted pair")),
        );
        expect(noteIn("Fixed")).toBeNull();
        expect(noteIn("Moving")).toBeNull();
        const toast = screen
            .getByRole("button", { name: "Show" })
            .closest<HTMLElement>("[role=status]")!;
        expect(toast).toHaveTextContent(
            "Couldn't save Registration [20], Fixed",
        );

        offline();
        await undoKey("z");
        await waitFor(() =>
            expect(row2()).toHaveTextContent(warning("the undo")),
        );
        offline();
        await undoKey("y");
        await waitFor(() =>
            expect(row2()).toHaveTextContent(warning("the redo")),
        );
        await undoKey("z");
        await waitFor(() =>
            expect(row2()).not.toHaveTextContent("Couldn't save"),
        );
        expect(noteIn("Fixed")).toBeNull();
    });

    it("a mouse click on a button gives the keys back to the selected cell's image, so Ctrl+Z works; a key press keeps focus on it", async () => {
        const { workspace } = await inView(
            { CF: [at(100), at(200)], IR: [at(110), at(210)] },
            { frame: true },
        );
        workspace.setViewTarget("moving");
        await fireEvent.click(
            screen.getByRole("button", { name: "Delete pair" }),
        );
        for (const button of [
            screen.getByRole("button", { name: "Reset view" }),
            screen.getByRole("radio", { name: "Checker" }),
        ]) {
            button.focus();
            await fireEvent.click(button, { detail: 0 });
            await new Promise((r) => requestAnimationFrame(r));
            expect(button).toHaveFocus();
            await fireEvent.click(button, { detail: 1 });
            await waitFor(() => expect(imageIn("Moving")).toHaveFocus());
        }
        await fireEvent.keyDown(document.activeElement!, {
            key: "z",
            ctrlKey: true,
        });
        await waitFor(() =>
            expect(stepper()).toHaveTextContent(/^Pair 1 of 2$/),
        );
    });

    it("Retry sends the whole registration again and ends the note; Close ends the note and row 2's warning while the save still hasn't worked", async () => {
        await inView({ CF: [at(100)], IR: [at(110)] });
        offline();
        await click(imageIn("Fixed"), 200, 200);
        await click(imageIn("Moving"), 210, 210);
        await waitFor(() => expect(noteIn("Moving")).toHaveTextContent(PAIR_2));
        await fireEvent.click(
            within(noteIn("Moving")!).getByRole("button", { name: "Retry" }),
        );
        const whole = {
            CF: [at(100), at(200)],
            IR: [at(110), at(210)],
        };
        await waitFor(() =>
            expect(sent()).toEqual([
                [20, whole],
                [20, whole],
            ]),
        );
        await waitFor(() => expect(noteIn("Moving")).toBeNull());

        offline();
        await click(imageIn("Moving"), 310, 310);
        await click(imageIn("Fixed"), 300, 300);
        const PAIR_3 =
            "Couldn't save pair 3 · it saves with the next pair, or Retry";
        await waitFor(() => expect(noteIn("Fixed")).toHaveTextContent(PAIR_3));
        expect(noteIn("Moving")).toBeNull();
        await fireEvent.click(
            within(noteIn("Fixed")!).getByRole("button", { name: "Close" }),
        );
        expect(noteIn("Fixed")).toBeNull();
        expect(row2()).not.toHaveTextContent("Couldn't save");
        expect(formAnnotationSavers.get(20)?.failed).toBe(true);
    });

    it("Show, or the header's Couldn't save, for the registration open in the view stays there: the stepper goes to the pair that didn't save, its note shows again and its Retry has focus", async () => {
        const { workspace } = await inView(
            { CF: [at(100)], IR: [at(110)] },
            { frame: true },
        );
        offline();
        await click(imageIn("Fixed"), 200, 200);
        await click(imageIn("Moving"), 210, 210);
        await waitFor(() => expect(noteIn("Moving")).toHaveTextContent(PAIR_2));
        const away = async () => {
            await fireEvent.click(
                screen.getByRole("button", { name: "Previous pair" }),
            );
            await fireEvent.click(
                within(noteIn("Moving")!).getByRole("button", {
                    name: "Close",
                }),
            );
            workspace.setViewTarget("fixed");
            await tick();
            expect(stepper()).toHaveTextContent(/^Pair 1 of 2$/);
        };
        const back = async () => {
            expect(workspace.registrationView).not.toBeNull();
            expect(workspace.armedTool).toBe("registration");
            expect(workspace.registrationView?.target).toBe("moving");
            expect(stepper()).toHaveTextContent(/^Pair 2 of 2$/);
            const retry = within(noteIn("Moving")!).getByRole("button", {
                name: "Retry",
            });
            await waitFor(() => expect(retry).toHaveFocus());
        };

        await away();
        const toast = await screen.findByRole("status", {
            name: (_, el) => el.textContent?.includes("Couldn't save") ?? false,
        });
        await fireEvent.click(
            within(toast).getByRole("button", { name: "Show" }),
        );
        await back();

        await away();
        await fireEvent.click(
            screen.getByRole("button", {
                name: "1 registration couldn't save",
            }),
        );
        await back();
    });

    it("below md the header's Couldn't save closes an open panel, so the note's Retry can take focus", async () => {
        await inView(
            { CF: [at(100)], IR: [at(110)] },
            { frame: true, md: false },
        );
        offline();
        await click(imageIn("Fixed"), 200, 200);
        await click(imageIn("Moving"), 210, 210);
        await waitFor(() => expect(noteIn("Moving")).toHaveTextContent(PAIR_2));
        await openInfo();
        await fireEvent.click(
            screen.getByRole("button", {
                name: "1 registration couldn't save",
            }),
        );
        await waitFor(() =>
            expect(
                within(noteIn("Moving")!).getByRole("button", {
                    name: "Retry",
                }),
            ).toHaveFocus(),
        );
        expect(info()).toBeNull();
    });

    it("Show for the open registration whose failed save has no pair to go to leaves the view by the rule, to the pane's Retry", async () => {
        const { workspace } = await inView(
            { CF: [at(100)], IR: [at(110)] },
            { frame: true },
        );
        // Failed before the view opened, so no pair in it is noted.
        offline();
        const saver = formAnnotationSaver(20, "registration", {
            to: "layers",
            section: "registration",
            imageId: "cf",
            item: { kind: "pointset", id: 20 },
        });
        saver.edit({ CF: [at(100)], IR: [at(110)] });
        await saver.flush();
        workspace.openRegistrationView(20, "cf", "ir");
        await tick();
        const toast = await screen.findByRole("status", {
            name: (_, el) => el.textContent?.includes("Couldn't save") ?? false,
        });
        await fireEvent.click(
            within(toast).getByRole("button", { name: "Show" }),
        );
        expect(workspace.registrationView).toBeNull();
        await waitFor(() =>
            expect(screen.getByRole("button", { name: "Retry" })).toHaveFocus(),
        );
    });
});

describe("a New registration's create that doesn't save", () => {
    const noteIn = (role: "Fixed" | "Moving") =>
        screen
            .getByRole("group", { name: new RegExp(`^${role}`) })
            .querySelector<HTMLElement>("[data-slot=failure-note]");
    const PAIR_1 =
        "Couldn't save pair 1 · it saves with the next pair, or Retry";
    const refuse = () =>
        vi
            .mocked(createFormAnnotation)
            .mockRejectedValueOnce(new Error("offline"));
    /** A create held until `resolve` answers it as registration `id`. */
    function hold(id = 30) {
        let resolve = () => {};
        vi.mocked(createFormAnnotation).mockImplementationOnce(
            (body) =>
                new Promise((done) => {
                    resolve = () => {
                        const stored = {
                            ...body,
                            id,
                            creator: { id: ME, name: "Me" },
                        };
                        formAnnotations.set(id, stored as never);
                        done(stored);
                    };
                }),
        );
        return () => resolve();
    }

    afterEach(() => {
        saveTracker.savers = [];
    });

    it("is a failed save: the note and row 2, the pair still drawn, the header's count; the next pair creates it once with both pairs", async () => {
        const { workspace } = await inView(null);
        refuse();
        await click(imageIn("Fixed"), 100, 100);
        await click(imageIn("Moving"), 110, 110);
        await waitFor(() => expect(noteIn("Moving")).toHaveTextContent(PAIR_1));
        expect(row2()).toHaveTextContent(PAIR_1);
        expect(stepper()).toHaveTextContent(/^Pair 1 of 1$/);
        expect(saveTracker.text).toBe("1 registration couldn't save");

        await click(imageIn("Fixed"), 200, 200);
        await click(imageIn("Moving"), 210, 210);
        await waitFor(() => expect(workspace.registrationView?.id).toBe(30));
        expect(created()).toEqual([
            { CF: [at(100)], IR: [at(110)] },
            { CF: [at(100), at(200)], IR: [at(110), at(210)] },
        ]);
        expect(sent()).toEqual([]);
        await waitFor(() => expect(noteIn("Moving")).toBeNull());
        expect(saveTracker.text).not.toContain("couldn't save");
    });

    it("its pair stays drawn whichever tool is armed, while it is created and after the create failed", async () => {
        const marker = (role: ViewRole, n: number) =>
            ringsAt(workspace, role, n).filter((c) => !c.dashed);
        const resolve = hold();
        const { workspace } = await inView(null);
        await click(imageIn("Fixed"), 100, 100);
        await click(imageIn("Moving"), 110, 110);
        const drawn = marker("fixed", 100);
        // The marker and the stepper's ring.
        expect(drawn).toHaveLength(2);
        workspace.arm("cursor");
        await tick();
        expect(marker("fixed", 100)).toEqual(drawn);
        expect(marker("moving", 110)).toHaveLength(2);
        resolve();
        await waitFor(() => expect(workspace.registrationView?.id).toBe(30));

        saveTracker.savers = [];
        formAnnotations.clear();
        formAnnotationSavers.clear();
        refuse();
        workspace.openRegistrationView(null, "cf", "ir");
        workspace.arm("registration");
        await tick();
        for (const role of ["fixed", "moving"] as const)
            viewerIn(workspace, role).transform = Matrix.identity;
        await click(imageIn("Fixed"), 200, 200);
        await click(imageIn("Moving"), 210, 210);
        await waitFor(() => expect(noteIn("Moving")).not.toBeNull());
        workspace.arm("cursor");
        await tick();
        expect(marker("fixed", 200)).toHaveLength(2);
        expect(marker("moving", 210)).toHaveLength(2);
    });

    it("Retry creates it once", async () => {
        const { workspace } = await inView(null);
        refuse();
        await click(imageIn("Fixed"), 100, 100);
        await click(imageIn("Moving"), 110, 110);
        await waitFor(() => expect(noteIn("Moving")).toHaveTextContent(PAIR_1));
        await fireEvent.click(
            within(noteIn("Moving")!).getByRole("button", { name: "Retry" }),
        );
        await waitFor(() => expect(workspace.registrationView?.id).toBe(30));
        expect(created()).toEqual([
            { CF: [at(100)], IR: [at(110)] },
            { CF: [at(100)], IR: [at(110)] },
        ]);
        await waitFor(() => expect(noteIn("Moving")).toBeNull());
    });

    it("closing the view while it is created still saves the pairs finished after the first", async () => {
        const resolve = hold();
        await inView(null);
        await click(imageIn("Fixed"), 100, 100);
        await click(imageIn("Moving"), 110, 110);
        await click(imageIn("Fixed"), 200, 200);
        await click(imageIn("Moving"), 210, 210);
        await fireEvent.click(
            screen.getByRole("button", { name: "Back to grid" }),
        );
        resolve();
        const both = { CF: [at(100), at(200)], IR: [at(110), at(210)] };
        await waitFor(() => expect(sent()).toEqual([[30, both]]));
        expect(formAnnotations.get(30)?.form_data).toEqual(both);
        expect(created()).toHaveLength(1);
    });

    it("keeps a point dragged while it is created, and one dragged after the create failed", async () => {
        const drag = async (from: number, to: number) => {
            const moving = imageIn("Moving");
            const p = (n: number) => ({
                pointerId: 1,
                button: 0,
                clientX: n,
                clientY: n,
            });
            await fireEvent.pointerMove(moving, p(from));
            await fireEvent.pointerDown(moving, p(from));
            await fireEvent.pointerMove(moving, p(to));
            await fireEvent.pointerUp(moving, p(to));
            flushSync();
        };
        refuse();
        const { workspace } = await inView(null);
        await click(imageIn("Fixed"), 100, 100);
        await click(imageIn("Moving"), 110, 110);
        await waitFor(() => expect(noteIn("Moving")).not.toBeNull());
        await drag(110, 130);
        await waitFor(() => expect(workspace.registrationView?.id).toBe(30));
        expect(created().at(-1)).toEqual({ CF: [at(100)], IR: [at(130)] });

        saveTracker.savers = [];
        formAnnotations.clear();
        formAnnotationSavers.clear();
        const resolve = hold();
        workspace.openRegistrationView(null, "cf", "ir");
        await tick();
        for (const role of ["fixed", "moving"] as const)
            viewerIn(workspace, role).transform = Matrix.identity;
        await click(imageIn("Fixed"), 100, 100);
        await click(imageIn("Moving"), 110, 110);
        await drag(110, 140);
        resolve();
        await waitFor(() =>
            expect(sent()).toEqual([[30, { CF: [at(100)], IR: [at(140)] }]]),
        );
    });

    it("a point held while the create is answered: the view keeps the stored registration, and the next pair is added to it", async () => {
        const resolve = hold();
        const { workspace } = await inView(null);
        await click(imageIn("Fixed"), 100, 100);
        await click(imageIn("Moving"), 110, 110);
        const p = { pointerId: 1, button: 0, clientX: 110, clientY: 110 };
        await fireEvent.pointerDown(imageIn("Moving"), p);
        resolve();
        await waitFor(() => expect(formAnnotations.has(30)).toBe(true));
        await tick();
        await fireEvent.pointerUp(imageIn("Moving"), p);
        flushSync();
        expect(workspace.registrationView?.id).toBe(30);
        await click(imageIn("Fixed"), 200, 200);
        await click(imageIn("Moving"), 210, 210);
        const both = { CF: [at(100), at(200)], IR: [at(110), at(210)] };
        await waitFor(() => expect(sent().at(-1)).toEqual([30, both]));
        expect(formAnnotations.get(30)?.form_data).toEqual(both);
        expect(created()).toHaveLength(1);
    });

    it("a second New registration while the first is being created: each is created once with its own pairs, and the first's id stays with the first", async () => {
        const resolve = hold(31);
        const { workspace } = await inView(null);
        await click(imageIn("Fixed"), 100, 100);
        await click(imageIn("Moving"), 110, 110);
        await fireEvent.click(
            screen.getByRole("button", { name: "Back to grid" }),
        );
        workspace.openRegistrationView(null, "cf", "faf");
        workspace.arm("registration");
        await tick();
        for (const role of ["fixed", "moving"] as const)
            viewerIn(workspace, role).transform = Matrix.identity;
        const second = hold(30);
        await click(imageIn("Fixed"), 200, 200);
        await click(imageIn("Moving"), 220, 220);
        await waitFor(() => expect(created()).toHaveLength(2));
        resolve();
        await waitFor(() => expect(formAnnotations.has(31)).toBe(true));
        await tick();
        expect(workspace.registrationView?.id).toBeNull();
        second();
        await waitFor(() => expect(workspace.registrationView?.id).toBe(30));
        expect(created()).toEqual([
            { CF: [at(100)], IR: [at(110)] },
            { CF: [at(200)], FAF: [at(220)] },
        ]);
        expect(sent()).toEqual([]);
    });

    const question = () =>
        screen.queryByRole("dialog", {
            name: "Leave the registration view without saving",
        });
    const answer = (name: string) =>
        fireEvent.click(within(question()!).getByRole("button", { name }));

    it("left by Back to grid or the Esc ladder while it failed, it asks first: Stay keeps the view, Discard leaves and stores nothing", async () => {
        refuse();
        const { workspace } = await inView(null, { frame: true });
        await click(imageIn("Fixed"), 100, 100);
        await click(imageIn("Moving"), 110, 110);
        await waitFor(() => expect(noteIn("Moving")).not.toBeNull());
        await fireEvent.click(
            screen.getByRole("button", { name: "Back to grid" }),
        );
        await waitFor(() => expect(question()).not.toBeNull());
        expect(question()).toHaveTextContent(
            "The new registration couldn't be saved. Retry saves it and leaves; Discard leaves without it, and its pairs are lost.",
        );
        expect(workspace.registrationView).not.toBeNull();
        expect(
            within(question()!).getByRole("button", { name: "Stay" }),
        ).toHaveFocus();
        await expectNoAxeViolations(question()!);
        await answer("Stay");
        await waitFor(() => expect(question()).toBeNull());
        expect(workspace.registrationView?.id).toBeNull();

        workspace.arm("cursor");
        workspace.escape();
        await waitFor(() => expect(question()).not.toBeNull());
        await answer("Discard");
        await waitFor(() => expect(question()).toBeNull());
        expect(workspace.registrationView).toBeNull();
        expect(saveTracker.text).not.toContain("couldn't save");
        expect(await flushWithin(saveTracker, 1000)).toBe(true);
        expect(created()).toEqual([{ CF: [at(100)], IR: [at(110)] }]);
    });

    it("left by Show for another item while it failed, it asks first; Retry creates it, then leaves", async () => {
        vi.mocked(putFormAnnotationValue).mockRejectedValueOnce(
            new Error("offline"),
        );
        const other = formAnnotationSaver(20, "registration", {
            to: "layers",
            section: "registration",
            imageId: "faf",
            item: { kind: "pointset", id: 20 },
        });
        other.edit({ FAF: [at(1)] });
        await other.flush();
        refuse();
        const { workspace } = await inView(null, { frame: true });
        await click(imageIn("Fixed"), 100, 100);
        await click(imageIn("Moving"), 110, 110);
        await waitFor(() => expect(noteIn("Moving")).not.toBeNull());
        await fireEvent.click(
            await screen.findByRole("button", { name: "Show" }),
        );
        await waitFor(() => expect(question()).not.toBeNull());
        expect(workspace.registrationView).not.toBeNull();
        await answer("Retry");
        await waitFor(() => expect(workspace.registrationView).toBeNull());
        expect(question()).toBeNull();
        expect(created()).toEqual([
            { CF: [at(100)], IR: [at(110)] },
            { CF: [at(100)], IR: [at(110)] },
        ]);
    });

    it("forced out by a removed Moving while it failed, it leaves, and still asks before the set is left", async () => {
        refuse();
        const { workspace } = await inView(null);
        await click(imageIn("Fixed"), 100, 100);
        await click(imageIn("Moving"), 110, 110);
        await waitFor(() => expect(noteIn("Moving")).not.toBeNull());
        workspace.removeImage("ir");
        await tick();
        expect(workspace.registrationView).toBeNull();
        refuse();
        expect(await flushWithin(saveTracker, 1000)).toBe(false);
        // The same check sends it again; once that works, the set can be left.
        expect(await flushWithin(saveTracker, 1000)).toBe(true);
        expect(created()).toEqual([
            { CF: [at(100)], IR: [at(110)] },
            { CF: [at(100)], IR: [at(110)] },
            { CF: [at(100)], IR: [at(110)] },
        ]);
    });
});

describe("row 2 in the registration view", () => {
    const cellOf = (role: "Fixed" | "Moving") =>
        screen.getByRole("group", { name: new RegExp(`^${role}`) });
    /** Every text the page's live regions get from now on, and whether row 2 got it. */
    function liveTexts() {
        const regions = () => [
            ...document.querySelectorAll<HTMLElement>(
                "[role=status]:not([aria-live=off]), [aria-live]:not([aria-live=off])",
            ),
        ];
        const last = new Map(regions().map((r) => [r, r.textContent!.trim()]));
        const texts: { row2: boolean; text: string }[] = [];
        new MutationObserver(() => {
            for (const region of regions()) {
                const text = region.textContent!.trim();
                if (text && text !== last.get(region))
                    texts.push({ row2: region === row2(), text });
                last.set(region, text);
            }
        }).observe(document.body, {
            childList: true,
            subtree: true,
            characterData: true,
        });
        return texts;
    }

    it.each([
        {
            misses: "Moving",
            data: { CF: [at(100), at(200), at(300)] },
            text: "0 of 3 pairs · click the same spot in Moving to finish pair 1",
        },
        {
            misses: "Fixed",
            data: { CF: [null, at(200)], IR: [at(110), at(210)] },
            text: "1 of 3 pairs · click the same spot in Fixed to finish pair 1",
        },
        {
            misses: "Moving, with 3 complete pairs",
            data: {
                CF: [at(100), at(200), at(300), at(400)],
                IR: [at(110), at(210), at(310)],
            },
            text: "3 pairs · click the same spot in Moving to finish pair 4",
        },
    ])(
        "on a pair that misses its point in $misses, asks for that point only",
        async ({ data, text }) => {
            await inView(data);
            expect(row2().textContent?.trim()).toBe(text);
        },
    );

    it("with the keyboard cursor on, names the cell that misses the point, not the one it is in", async () => {
        await inView({ CF: [at(100)] });
        imageIn("Fixed").focus();
        await press("Enter");
        expect(row2()).toHaveTextContent(
            /^0 of 3 pairs · Arrows move, Space in Moving finishes pair 1$/,
        );
    });

    it("a colleague's registration is read only: row 2 warns, the stepper walks its pairs and each step is announced once by row 2, and a click is refused", async () => {
        await inView(
            { CF: [at(100), at(200)], IR: [at(110), null] },
            { frame: true, owner: { id: 2, name: "A. Jansen" } },
        );
        const READ_ONLY =
            "Read only: A. Jansen's registration. Step through its pairs; placing is off";
        expect(row2()).toHaveTextContent(READ_ONLY);
        const live = liveTexts();
        await fireEvent.click(
            screen.getByRole("button", { name: "Previous pair" }),
        );
        expect(stepper()).toHaveTextContent(/^Pair 1 of 2$/);
        expect(row2()).toHaveTextContent(/^Pair 1 of 2$/);
        await fireEvent.keyDown(imageIn("Fixed"), {
            key: "]",
            code: "BracketRight",
        });
        expect(row2()).toHaveTextContent(/^Pair 2 of 2 · Moving missing$/);
        await tick();
        expect(live).toEqual([
            { row2: true, text: "Pair 1 of 2" },
            { row2: true, text: "Pair 2 of 2 · Moving missing" },
        ]);

        await click(imageIn("Fixed"), 300, 300);
        expect(row2()).toHaveTextContent(READ_ONLY);
        expect(
            cellOf("Fixed").querySelector("[data-slot=refusal-note]"),
        ).toHaveTextContent(READ_ONLY);
        expect(sent()).toEqual([]);
    });

    it("a mouse press or Space on ‹ › or Delete pair is announced once, without the old text first", async () => {
        await inView(
            { CF: [at(100), at(200)], IR: [at(110), at(210)] },
            { frame: true },
        );
        const button = (name: string) => screen.getByRole("button", { name });
        // As a browser sends them: the press, then the click.
        const mouse = async (el: HTMLElement) => {
            await fireEvent.pointerDown(el, { pointerId: 1, button: 0 });
            await fireEvent.pointerUp(el, { pointerId: 1, button: 0 });
            await fireEvent.click(el);
        };
        const space = async (el: HTMLElement) => {
            el.focus();
            await fireEvent.keyDown(el, { key: " ", code: "Space" });
            await fireEvent.keyUp(el, { key: " ", code: "Space" });
            await fireEvent.click(el);
        };
        const live = liveTexts();
        await mouse(button("Next pair"));
        await space(button("Previous pair"));
        await mouse(button("Delete pair"));
        await tick();
        // The header's save state speaks too, for Delete pair's save.
        expect(live.filter((t) => t.row2)).toEqual([
            { row2: true, text: "Pair 2 of 2" },
            { row2: true, text: "Pair 1 of 2" },
            { row2: true, text: "Pair deleted · Ctrl+Z brings it back" },
        ]);
    });

    it("a pair that doesn't save is announced by row 2 alone; the toast still shows it, and is live again once the view is left", async () => {
        await inView({ CF: [at(100)], IR: [at(110)] }, { frame: true });
        const live = liveTexts();
        vi.mocked(putFormAnnotationValue).mockRejectedValueOnce(
            new Error("offline"),
        );
        await click(imageIn("Fixed"), 200, 200);
        await click(imageIn("Moving"), 210, 210);
        const PAIR_2 =
            "Couldn't save pair 2 · it saves with the next pair, or Retry";
        await waitFor(() => expect(row2()).toHaveTextContent(PAIR_2));
        const toast = screen
            .getByRole("button", { name: "Show" })
            .closest<HTMLElement>("[role=status]")!;
        expect(toast).toHaveTextContent("Couldn't save Registration [20]");
        expect(live.filter((t) => t.text.includes("Couldn't save"))).toEqual([
            { row2: true, text: PAIR_2 },
        ]);
        await fireEvent.click(
            screen.getByRole("button", { name: "Back to grid" }),
        );
        expect(toast).not.toHaveAttribute("aria-live", "off");
        saveTracker.savers = [];
    });

    it("puts a refused click first, then what the view waits for (the open list before the pairs' count), then why not under the pointer; from 3 pairs a tip, which isn't announced", async () => {
        await inView(
            { CF: [at(100), at(200)], IR: [at(110), at(210)] },
            { frame: true },
        );
        const COUNT =
            "2 of 3 pairs · click a spot in Fixed, then the same spot in Moving";
        const blend = screen
            .getByRole("group", { name: /^Blend · / })
            .querySelector<HTMLElement>(".viewer")!;
        await fireEvent.pointerEnter(blend, { pointerId: 1 });
        await fireEvent.pointerMove(blend, {
            pointerId: 1,
            clientX: 20,
            clientY: 20,
        });
        expect(row2()).toHaveTextContent(COUNT);
        await click(blend, 20, 20);
        expect(row2()).toHaveTextContent(
            "Registration places points in Fixed and Moving, not in Blend",
        );
        await fireEvent.pointerLeave(blend, { pointerId: 1 });

        field().focus();
        await fireEvent.keyDown(field(), { key: "ArrowDown" });
        expect(field()).toHaveAttribute("aria-expanded", "true");
        expect(row2()).toHaveTextContent(
            "Pick a registration to show it here with the same Fixed, or start a new one from this Fixed",
        );
        await press("Escape");
        expect(row2()).toHaveTextContent(COUNT);

        await click(imageIn("Fixed"), 300, 300);
        await click(imageIn("Moving"), 310, 310);
        await waitFor(() => expect(sent()).toHaveLength(1));
        expect(row2()).toBeEmptyDOMElement();
        expect(row2().parentElement).toHaveTextContent(
            "3 pairs · click Fixed, then the same spot in Moving, to add a pair · drag a point to move it",
        );
    });
});

describe("below md, with a panel open", () => {
    it("Stay for a new ETDRS grid that couldn't save closes the panel and gives the keys to its viewport; the grid failing by itself doesn't", async () => {
        const { workspace } = await inView(null, { frame: true, md: false });
        workspace.closeRegistrationView();
        const grid = BUILTIN_VIEWER_FORM_SCHEMA_NAMES.ETDRS_GRID;
        formSchemasByName.set(grid, { id: 3, name: grid } as never);
        let fail!: (e: Error) => void;
        vi.mocked(createFormAnnotation).mockReturnValue(
            new Promise((_, reject) => (fail = reject)),
        );
        await tick();
        gridLayers(workspace).viewerContext.transform = Matrix.identity;
        workspace.arm("etdrs");
        await tick();
        await click(gridViewer(), 300, 300);
        await click(gridViewer(), 400, 300);
        await openInfo();
        fail(new ApiError(503, "offline"));
        await waitFor(() =>
            expect(gridLayers(workspace).gridDraft.failed).not.toBeNull(),
        );
        expect(info()).toBeInTheDocument();

        // What Stay does.
        saveTracker.reveal(saveTracker.firstUnsaved()!);
        await waitFor(() => expect(gridViewer()).toHaveFocus());
        expect(info()).toBeNull();
    });

    it("Place in the form window closes the panel, so the first press on the image places the point", async () => {
        const { workspace } = await inView(null, { frame: true, md: false });
        const saved = vi.fn();
        storeFormOf("cf");
        await openInfo();
        workspace.place(
            new FormPointSession({
                key: "form:9101:lesions",
                formId: 9101,
                canEdit: true,
                pointStyle: "cross",
                radius: 12,
                color: "red",
                form: "Lesions #9101",
                analysis: analyzePointSchema(LESIONS)!,
                initialValue: [],
                setFieldValue: saved,
            }),
        );
        await waitFor(() => expect(info()).toBeNull());
        expect(screen.getByRole("main")).not.toHaveAttribute("inert");
        await click(imageIn("Fixed"), 100, 100);
        expect(saved).toHaveBeenCalledWith([at(100)]);
        pointArming.disarm();
        formSchemas.clear();
        instances.clear();
    });
});
