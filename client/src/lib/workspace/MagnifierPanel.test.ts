import { fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BUILTIN_VIEWER_FORM_SCHEMA_NAMES } from "$lib/config/builtinFormSchemas";
import { formAnnotations, formSchemasByName } from "$lib/data/stores.svelte";
import { fakeImage, layersContexts } from "$lib/layers/testContexts";
import { ViewportBlend } from "$lib/layers/viewportBlend.svelte";
import type { MainViewerContext } from "$lib/viewer/overlays/MainViewerContext.svelte";
import { viewerOf } from "$lib/viewer/testViewer";
import type { ViewerContext } from "$lib/viewer/viewerContext.svelte";
import type { BlendLayer } from "$lib/webgl/blendRenderer";
import MagnifierPanel from "./MagnifierPanel.svelte";
import { expectNoAxeViolations, workspaceWith } from "./testUtils";
import type { ViewportTitle } from "./imageMeta";
import type { Workspace } from "./workspace.svelte";
import { readMagnifier } from "./workspacePrefs";

// Counts image renderers: each one compiles four shader programs. `drawn` is what the last one to draw put on screen.
const renderers = vi.hoisted(() => ({ built: 0, drawn: "" }));
vi.mock("$lib/webgl/imageRenderer", () => ({
    BaseImageRenderer: class {
        constructor() {
            renderers.built++;
        }
        renderImage(viewer: ViewerContext) {
            renderers.drawn = `${viewer.image.image_id} alone`;
        }
    },
}));
vi.mock("$lib/webgl/blendRenderer", () => ({
    BlendRenderer: class {
        layers: BlendLayer[] = [];
        composite = "";
        setLayers(layers: BlendLayer[]) {
            this.layers = layers;
        }
        setComposite(composite: string, tile: number) {
            this.composite = `${composite} ${tile}`;
        }
        renderImage() {
            const layers = this.layers.map(
                ({ image, weight }) => `${image.image_id} × ${weight}`,
            );
            renderers.drawn = `${this.composite}: ${layers.join(", ")}`;
        }
        dispose() {
            this.layers = [];
        }
    },
}));
// Every image of the eye is registered to every other.
vi.mock("$lib/registration/glslPathBetween", () => ({
    glslPathBetween: (_r: unknown, _from: string, to: string) => `map-${to}`,
}));
vi.mock("cornerstone-wado-image-loader", () => ({
    external: {},
    configure: vi.fn(),
}));
vi.mock("cornerstone-core", () => ({}));
vi.mock("dicom-parser", () => ({}));

afterEach(() => {
    localStorage.clear();
    formAnnotations.clear();
    formSchemasByName.clear();
});

/** The viewers the panel has mounted. */
const mounted = new Set<ViewerContext>();
function renderPanel(
    ws: Workspace,
    width = 1000,
    height = 700,
    titleFor: (imageId: string) => ViewportTitle | null = () => null,
) {
    const addViewer = (viewer: ViewerContext) => {
        mounted.add(viewer);
        return () => mounted.delete(viewer);
    };
    return render(MagnifierPanel, {
        props: { width, height, titleFor },
        context: new Map<string, unknown>([
            ["workspace", ws],
            ["viewerWindowContext", { addViewer }],
        ]),
    });
}

const region = () => screen.queryByRole("region", { name: "Magnifier" });

// jsdom lays out nothing, so the panel measures 0 × 0 and the corners sit on the insets.
// The strip is on: bottom-left is 16 px from the left, 40 px from the bottom; the top corners are 80 + 32 px from the top.
describe("MagnifierPanel", () => {
    it("shows only while on, with no view until the pointer has been over a viewport; ✕ turns it off", async () => {
        const ws = workspaceWith(1);
        const { container } = renderPanel(ws);
        expect(region()).toBeNull();
        ws.setMagnifier({ on: true });
        await tick();
        expect(region()).toBeInTheDocument();
        expect(container.querySelector(".viewer")).toBeNull();
        await expectNoAxeViolations(container);
        await fireEvent.click(
            screen.getByRole("button", { name: "Close magnifier" }),
        );
        expect(ws.magnifier.on).toBe(false);
        expect(readMagnifier().on).toBe(false);
        expect(region()).toBeNull();
    });

    it("starts bottom-left; a gripper click stores the next corner; after a drag a click goes back to the start", async () => {
        const ws = workspaceWith(1);
        ws.setMagnifier({ on: true });
        renderPanel(ws);
        expect(region()).toHaveStyle({ left: "16px", top: "660px" });
        const gripper = screen.getByRole("button", {
            name: "Move magnifier to next corner",
        });
        await fireEvent.click(gripper);
        expect(readMagnifier()).toMatchObject({ corner: 1, x: null, y: null });
        expect(region()).toHaveStyle({ left: "16px", top: "112px" });

        await fireEvent.pointerDown(gripper, {
            button: 0,
            clientX: 500,
            clientY: 500,
        });
        await fireEvent.pointerMove(gripper, { clientX: 560, clientY: 470 });
        await fireEvent.pointerUp(gripper);
        await fireEvent.click(gripper);
        expect(readMagnifier()).toMatchObject({ x: 76, y: 82 });

        await fireEvent.click(gripper);
        expect(readMagnifier()).toMatchObject({ corner: 0, x: null, y: null });
        expect(region()).toHaveStyle({ left: "16px", top: "660px" });
    });

    it("a corner stays a corner, with its inset, in a smaller workspace", async () => {
        const ws = workspaceWith(1);
        ws.setMagnifier({ on: true });
        const { rerender } = renderPanel(ws);
        const gripper = screen.getByRole("button", {
            name: "Move magnifier to next corner",
        });
        for (let i = 0; i < 3; i++) await fireEvent.click(gripper);
        expect(region()).toHaveStyle({ left: "984px", top: "660px" });
        await rerender({ width: 400, height: 300 });
        expect(region()).toHaveStyle({ left: "384px", top: "260px" });
    });

    it("a cancelled drag drops the move: the panel stays at its stored place", async () => {
        const ws = workspaceWith(1);
        ws.setMagnifier({ on: true, x: 924, y: 630 });
        renderPanel(ws);
        const gripper = screen.getByRole("button", {
            name: "Move magnifier to next corner",
        });
        await fireEvent.pointerDown(gripper, {
            button: 0,
            clientX: 500,
            clientY: 500,
        });
        await fireEvent.pointerMove(gripper, { clientX: 440, clientY: 470 });
        await fireEvent.pointerCancel(gripper);
        await fireEvent.pointerMove(gripper, { clientX: 300, clientY: 300 });
        expect(region()).toHaveStyle({ left: "924px", top: "630px" });
        expect(readMagnifier()).toMatchObject({ x: 924, y: 630 });
    });

    it("shows a stored place clamped inside a smaller workspace and keeps it stored", () => {
        const ws = workspaceWith(1);
        ws.setMagnifier({ on: true, x: 900, y: 600 });
        renderPanel(ws, 400, 300);
        expect(region()).toHaveStyle({ left: "400px", top: "300px" });
        expect(ws.magnifier).toMatchObject({ x: 900, y: 600 });
    });

    it("Zoom and Size write their setting; the view takes the size", async () => {
        const ws = workspaceWith(1);
        ws.setMagnifier({ on: true });
        const { container } = renderPanel(ws);
        await fireEvent.click(screen.getByRole("radio", { name: "6×" }));
        await fireEvent.click(screen.getByRole("radio", { name: "Large" }));
        expect(readMagnifier()).toMatchObject({ zoom: 6, size: "large" });
        expect(container.querySelector(".view")).toHaveStyle({
            width: "340px",
            height: "340px",
        });
    });

    it("shows the source viewport, dimmed once the pointer has left it", async () => {
        const ws = workspaceWith(1);
        ws.setMagnifier({ on: true });
        const { container } = renderPanel(ws);
        ws.magnifierSource = {
            viewerContext: viewerOf("colour", { workspace: ws }),
            mainViewerContext: { repaint() {} } as unknown as MainViewerContext,
            position: 0,
            x: 10,
            y: 10,
            inside: false,
        };
        await tick();
        expect(container.querySelector(".viewer")).not.toBeNull();
        expect(container.querySelector(".view")).toHaveClass("dimmed");
        expect(region()).toHaveTextContent("Viewport 1");
    });

    it("builds one view per source viewport: going back to a viewport builds no new renderer", async () => {
        const ws = workspaceWith(2);
        ws.setMagnifier({ on: true });
        renderPanel(ws);
        const a = viewerOf("colour", { workspace: ws, imageId: "a" });
        const b = viewerOf("grey", { workspace: ws, imageId: "b" });
        const over = (viewerContext: ViewerContext) => {
            ws.magnifierSource = {
                viewerContext,
                mainViewerContext: {
                    repaint() {},
                } as unknown as MainViewerContext,
                position: 0,
                x: 10,
                y: 10,
                inside: true,
            };
            return tick();
        };
        const before = renderers.built;
        await over(a);
        await over(b);
        await over(a);
        expect(renderers.built - before).toBe(2);
    });
});

describe("the Magnifier over a blend", () => {
    const tri = [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 0, y: 10 },
    ];
    const DATES: Record<string, string> = {
        img01: "2022-05-10",
        img02: "2024-03-12",
        img03: "2020-06-03",
    };

    /** The pointer is over viewport 1: a CF of 2022, with a FAF of 2024 and a CF of 2020 lined up with it. */
    async function over() {
        const schema = BUILTIN_VIEWER_FORM_SCHEMA_NAMES.POINTSET_REGISTRATION;
        formSchemasByName.set(schema, { id: 4, name: schema } as never);
        formAnnotations.set(12, {
            id: 12,
            form_schema_id: 4,
            form_data: { img01: tri, img02: tri },
        } as never);
        const ws = workspaceWith(3);
        const ctx = layersContexts("img01", {
            images: [
                fakeImage("img02"),
                fakeImage("img03", {
                    modality: "ColorFundus",
                    date: DATES.img03,
                }),
            ],
        });
        const from = viewerOf("colour", { workspace: ws, imageId: "img01" });
        Object.assign(from.image, {
            webgl: { gl: { canvas: {} }, clear: () => {} },
            getRenderBounds: () => ({}),
        });
        vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(
            new Proxy({}, { get: () => () => {}, set: () => true }) as never,
        );
        const blend = new ViewportBlend(
            ctx.viewerContext.image as never,
            ctx.win as never,
            () => ws.catalogue,
            16,
        );
        ws.attachViewport(0, {
            zoomPercent: 100,
            zoomBy: vi.fn(),
            reset: vi.fn(),
            layers: { ...ctx, viewerContext: from, blend } as never,
        });
        ws.setMagnifier({ on: true });
        renderPanel(ws, 1000, 700, (id) => ({
            eye: "OD",
            modality: "CF",
            patient: "P-1",
            date: DATES[id]!,
        }));
        ws.magnifierSource = {
            viewerContext: from,
            mainViewerContext: { repaint() {} } as unknown as MainViewerContext,
            position: 0,
            x: 10,
            y: 10,
            inside: true,
        };
        await tick();
        /** What the Magnifier draws now. */
        const shows = () => {
            // As the viewport's own effect does after each change.
            blend.apply(from);
            const [view] = mounted;
            // jsdom lays out nothing, so the box would measure 0 × 0.
            view!.measure = null;
            renderers.drawn = "";
            view!.repaint();
            return renderers.drawn;
        };
        return { ws, blend, from, shows };
    }

    it("shows the image the series is on, with the fade between two images", async () => {
        const { blend, shows } = await over();
        expect(shows()).toBe("img01 alone");
        blend.setMode("series");
        blend.toggleTick("img02");
        blend.step(-1);
        expect(shows()).toBe("overlay 64: img01 × 0, img03 × 1, img02 × 0");
        blend.setPosition(1.25);
        expect(shows()).toBe(
            "overlay 64: img01 × 0.75, img03 × 0, img02 × 0.25",
        );
    });

    it("shows the viewport's own image while the blend is hidden, can't draw or is off, and the blend again after", async () => {
        const { blend, shows } = await over();
        const BLEND = "overlay 64: img01 × 1, img02 × 1";
        blend.setMode("overlay");
        expect(shows()).toBe(BLEND);
        blend.hidden = true;
        expect(shows()).toBe("img01 alone");
        blend.hidden = false;
        expect(shows()).toBe(BLEND);
        const registration = formAnnotations.get(12)!;
        formAnnotations.delete(12);
        expect(shows()).toBe("img01 alone");
        formAnnotations.set(12, registration);
        expect(shows()).toBe(BLEND);
        blend.setMode("off");
        expect(shows()).toBe("img01 alone");
    });

    it("names the image a series shows, and the viewport's own while the series is hidden", async () => {
        const { blend } = await over();
        blend.setMode("series");
        blend.step(-1);
        await tick();
        expect(region()).toHaveTextContent("Viewport 1 · OD · CF · P-1 · 2020");
        blend.hidden = true;
        await tick();
        expect(region()).toHaveTextContent("Viewport 1 · OD · CF · P-1 · 2022");
        blend.hidden = false;
        blend.setMode("overlay");
        await tick();
        expect(region()).toHaveTextContent("Viewport 1 · OD · CF · P-1 · 2022");
    });
});
