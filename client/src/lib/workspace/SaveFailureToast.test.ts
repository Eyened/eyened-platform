import {
    cleanup,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from "@testing-library/svelte";
import { createRawSnippet, tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BUILTIN_VIEWER_FORM_SCHEMA_NAMES } from "$lib/config/builtinFormSchemas";
import { putFormAnnotationValue } from "$lib/data";
import {
    formAnnotations,
    formSchemasByName,
    segmentations,
} from "$lib/data/stores.svelte";
import { LocalizerLines } from "$lib/layers/localizerLines.svelte";
import {
    graderSegmentation,
    layersContexts,
    ME,
    reg,
} from "$lib/layers/testContexts";
import { DebouncedSaver } from "$lib/saving/debouncedSaver.svelte";
import {
    dropFormAnnotationSaver,
    formAnnotationSaver,
} from "$lib/saving/formAnnotationSavers";
import { saveTracker, type RevealItem } from "$lib/saving/saveTracker.svelte";
import {
    expectNoAxeViolations,
    instance,
    mockWidth,
    workspaceWith,
} from "./testUtils";
import type { Workspace } from "./workspace.svelte";
import WorkspaceFrame from "./WorkspaceFrame.svelte";

// The Magnifier's viewer reaches cornerstone's WADO loader, which throws on import under jsdom.
vi.mock("cornerstone-wado-image-loader", () => ({
    external: {},
    configure: vi.fn(),
}));
vi.mock("cornerstone-core", () => ({}));
vi.mock("dicom-parser", () => ({}));
vi.mock(
    "$lib/viewer-window/panelSegmentation/NewSegmentationRegion.svelte",
    () => ({ default: () => {} }),
);
vi.mock("$lib/data", async (original) => ({
    ...(await original<typeof import("$lib/data")>()),
    putFormAnnotationValue: vi.fn(),
}));

const picture = createRawSnippet((imageId: () => string) => ({
    render: () => `<div data-testid="viewer-${imageId()}"></div>`,
}));

function renderFrame(
    ws: Workspace,
    context = new Map<string, unknown>(),
    viewer = picture,
) {
    mockWidth({ md: true, xlg: true });
    return render(WorkspaceFrame, {
        props: {
            viewer,
            tile: picture,
            titleFor: (imageId: string) => ({
                patient: "P-000417",
                rest: imageId,
            }),
            instanceFor: (id: string) => instance(id),
            onaddimages: vi.fn(),
            onremoveimage: vi.fn(),
            unlinksFrom: () => null,
        },
        context: new Map([...context, ["workspace", ws]]),
    });
}

// The tracker is page-wide, so each test's savers leave it again.
const savers: DebouncedSaver<void>[] = [];
afterEach(() => {
    cleanup();
    for (const saver of savers.splice(0)) {
        saver.discard();
        saver.dispose();
    }
    dropFormAnnotationSaver(20);
    saveTracker.edited = false;
    formAnnotations.clear();
    segmentations.clear();
    formSchemasByName.delete(BUILTIN_VIEWER_FORM_SCHEMA_NAMES.ETDRS_GRID);
    localStorage.clear();
});

/** One object on an image and its server: `save` edits it, and the request fails while `down`. */
function object(
    kind: "segmentation" | "registration" | "form",
    id: number,
    { imageId = "img01", focus = () => {}, scan = 0 } = {},
) {
    const item: RevealItem =
        kind === "segmentation"
            ? {
                  kind,
                  segmentation: graderSegmentation(id, ME, "Drusen"),
              }
            : { kind: "pointset", id };
    const server = { down: true };
    const saver = new DebouncedSaver<void>({
        kind,
        group: `${kind}-${id}`,
        target:
            kind === "form"
                ? { to: "focus", focus }
                : {
                      to: "layers",
                      section:
                          kind === "segmentation"
                              ? "segmentations"
                              : "registration",
                      imageId,
                      item,
                      scan,
                  },
        delay: 0,
        send: () =>
            server.down
                ? Promise.reject(new Error("offline"))
                : Promise.resolve(),
    });
    savers.push(saver);
    return {
        async save({ down }: { down: boolean }) {
            server.down = down;
            saver.edit();
            await saver.flush();
        },
    };
}

const images = () => screen.getByRole("main");
const toasts = () => within(images()).queryAllByText(/^Couldn't save/);
const toast = () => toasts()[0].closest<HTMLElement>('[data-slot="alert"]')!;

describe("The save-failure toast", () => {
    it("names the object that couldn't save, over the images, announced and without taking focus", async () => {
        renderFrame(workspaceWith(1));
        const before = screen.getByRole("button", { name: "Segmentations" });
        before.focus();

        await object("segmentation", 1).save({ down: true });

        await waitFor(() => expect(toasts()).toHaveLength(1));
        expect(toast()).toHaveTextContent("Couldn't save Drusen");
        expect(toast().closest('[role="status"]')).not.toBeNull();
        expect(before).toHaveFocus();
        await expectNoAxeViolations(images());
    });

    it("names every segmentation, grid and registration in one toast, but not a form", async () => {
        renderFrame(workspaceWith(1));
        await object("form", 3).save({ down: true });
        await object("segmentation", 1).save({ down: true });
        await object("registration", 12).save({ down: true });

        await waitFor(() =>
            expect(toasts().map((title) => title.textContent)).toEqual([
                "Couldn't save 2 items",
            ]),
        );
        expect(toast()).toHaveTextContent(
            "Drusen, viewport 1 Registration [12], viewport 1",
        );
    });

    it("stays until everything in it has saved", async () => {
        renderFrame(workspaceWith(1));
        const segmentation = object("segmentation", 1);
        const registration = object("registration", 12);
        await segmentation.save({ down: true });
        await registration.save({ down: true });
        await segmentation.save({ down: false });
        await waitFor(() =>
            expect(toasts().map((title) => title.textContent)).toEqual([
                "Couldn't save Registration [12], viewport\u00a01",
            ]),
        );

        await registration.save({ down: false });
        await waitFor(() => expect(toasts()).toHaveLength(0));
    });

    it("once closed, comes back only for another object, or after a save in between", async () => {
        renderFrame(workspaceWith(1));
        const segmentation = object("segmentation", 1);
        await segmentation.save({ down: true });
        await waitFor(() => expect(toasts()).toHaveLength(1));
        await fireEvent.click(
            within(toast()).getByRole("button", { name: "Close" }),
        );
        await segmentation.save({ down: true });
        expect(toasts()).toHaveLength(0);

        await object("registration", 12).save({ down: true });
        await waitFor(() =>
            expect(toasts().map((title) => title.textContent)).toEqual([
                "Couldn't save Registration [12], viewport\u00a01",
            ]),
        );

        await segmentation.save({ down: false });
        await segmentation.save({ down: true });
        await waitFor(() =>
            expect(toasts().map((title) => title.textContent)).toEqual([
                "Couldn't save 2 items",
            ]),
        );
    });

    it("closing it returns focus to where it was before", async () => {
        renderFrame(workspaceWith(1));
        await object("segmentation", 1).save({ down: true });
        await waitFor(() => expect(toasts()).toHaveLength(1));
        const before = screen.getByRole("button", { name: "Segmentations" });
        before.focus();
        const close = within(toast()).getByRole("button", { name: "Close" });
        close.focus();
        await fireEvent.click(close);
        expect(before).toHaveFocus();
    });

    it("Show selects the object in its viewport, opens its panel and focuses Retry, leaving the registration view by its rule", async () => {
        formSchemasByName.set(BUILTIN_VIEWER_FORM_SCHEMA_NAMES.ETDRS_GRID, {
            id: 4,
        } as never);
        reg(20, ME, {}, { image_id: "img02" });
        const ctx = layersContexts("img02");
        // The options bar reads these, which the layers stand-in doesn't have.
        Object.assign(ctx.viewerContext, {
            keyboardCursor: { on: false },
        });
        const ws = workspaceWith(2, { layout: "1x2" });
        ws.attachViewport(1, {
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
        // The other viewport fills the canvas, so the grid's own has to come up.
        ws.toggleMaximise(0);
        const context = new Map(ctx.context);
        context.set("viewerWindowContext", ctx.win);
        renderFrame(ws, context);
        vi.mocked(putFormAnnotationValue).mockRejectedValueOnce(
            new Error("offline"),
        );
        const saver = formAnnotationSaver(20, "ETDRS grid", {
            to: "layers",
            section: "etdrs",
            imageId: "img02",
            item: { kind: "grid", id: 20 },
        });
        saver.edit({ fovea: { x: 1, y: 2 } });
        await saver.flush();
        await waitFor(() =>
            expect(toasts().map((title) => title.textContent)).toEqual([
                "Couldn't save ETDRS grid, viewport\u00a02",
            ]),
        );
        // Another item's Show leaves the view: the Cursor comes back.
        ws.openRegistrationView(30, "img01", "img02");
        ws.arm("registration");
        await tick();

        await fireEvent.click(
            within(toast()).getByRole("button", { name: "Show" }),
        );
        expect(ws.registrationView).toBeNull();
        expect(ws.armedTool).toBe("cursor");

        const pane = await screen.findByRole("region", {
            name: "ETDRS grid, Yours",
        });
        const retry = within(pane).getByRole("button", { name: "Retry" });
        await waitFor(() => expect(retry).toHaveFocus());
        expect(ws.selected).toBe(1);
        expect(ws.maximised).toBe(1);
        expect(toasts()).toHaveLength(1);

        await fireEvent.click(retry);
        await waitFor(() => expect(toasts()).toHaveLength(0));
    });

    it("Show brings up an image that no viewport shows, in the selected viewport", async () => {
        formSchemasByName.set(BUILTIN_VIEWER_FORM_SCHEMA_NAMES.ETDRS_GRID, {
            id: 4,
        } as never);
        reg(20, ME, {}, { image_id: "img03" });
        const ctx = layersContexts("img03");
        const ws = workspaceWith(3, { layout: "1x2" });
        ws.select(1);
        // As the real viewer, it hands its layers to the viewport once it is mounted there.
        const viewer = createRawSnippet((imageId: () => string) => ({
            render: () => "<div></div>",
            setup: () =>
                imageId() === "img03"
                    ? ws.attachViewport(1, {
                          zoomPercent: 100,
                          zoomBy: vi.fn(),
                          reset: vi.fn(),
                          layers: {
                              viewerContext: {
                                  ...ctx.viewerContext,
                                  keyboardCursor: { on: false },
                              },
                              mainViewerContext: ctx.mainViewerContext,
                              selection: ctx.selection,
                              grids: ctx.grids,
                              distance: ctx.distance,
                              scale: null,
                              localizer: new LocalizerLines(() => []),
                              projectionSources: [],
                              pointTarget: {
                                  id: null,
                                  canEdit: false,
                                  reason: null,
                              },
                              drawTarget: {
                                  name: null,
                                  readOnly: false,
                                  color: null,
                                  reason: null,
                              },
                              gridDraft: {} as never,
                              blend: {},
                          } as never,
                      })
                    : undefined,
        }));
        renderFrame(
            ws,
            new Map([...ctx.context, ["viewerWindowContext", ctx.win]]),
            viewer,
        );
        vi.mocked(putFormAnnotationValue).mockRejectedValueOnce(
            new Error("offline"),
        );
        const saver = formAnnotationSaver(20, "ETDRS grid", {
            to: "layers",
            section: "etdrs",
            imageId: "img03",
            item: { kind: "grid", id: 20 },
        });
        saver.edit({ fovea: { x: 1, y: 2 } });
        await saver.flush();
        await waitFor(() => expect(toasts()).toHaveLength(1));

        await fireEvent.click(
            within(toast()).getByRole("button", { name: "Show" }),
        );

        const pane = await screen.findByRole("region", {
            name: "ETDRS grid, Yours",
        });
        await waitFor(() =>
            expect(
                within(pane).getByRole("button", { name: "Retry" }),
            ).toHaveFocus(),
        );
        expect(ws.slots.map((slot) => slot.imageId)).toEqual([
            "img01",
            "img03",
        ]);
    });

    it("each press of Show goes to the next failure, then starts over, and the header's button goes on from there", async () => {
        const ws = workspaceWith(3, { layout: "3x1" });
        renderFrame(ws);
        const focusForm = vi.fn();
        await object("segmentation", 1, { imageId: "img02" }).save({
            down: true,
        });
        await object("form", 3, { focus: focusForm }).save({ down: true });
        await object("registration", 12, { imageId: "img03" }).save({
            down: true,
        });
        await waitFor(() => expect(toasts()).toHaveLength(1));
        const press = async (button: HTMLElement) => {
            await fireEvent.click(button);
            return ws.selected + 1;
        };
        const show = () =>
            press(within(toast()).getByRole("button", { name: "Show" }));
        const header = () =>
            press(
                screen.getByRole("button", { name: "3 items couldn't save" }),
            );

        expect([await show(), await show(), await show()]).toEqual([2, 3, 2]);
        await header();
        expect(focusForm).toHaveBeenCalledOnce();
        expect([await header(), await header()]).toEqual([3, 2]);
    });

    it("names the viewport that shows each image now, and none for an image that isn't shown", async () => {
        const ws = workspaceWith(3, { layout: "2x1" });
        renderFrame(ws);
        const segmentation = object("segmentation", 1, { imageId: "img02" });
        const registration = object("registration", 12, { imageId: "img03" });
        await segmentation.save({ down: true });
        await registration.save({ down: true });
        await waitFor(() =>
            expect(toast()).toHaveTextContent(
                "Drusen, viewport 2 Registration [12] Show",
            ),
        );

        ws.load(0, "img03");
        await waitFor(() =>
            expect(toast()).toHaveTextContent(
                "Drusen, viewport 2 Registration [12], viewport 1 Show",
            ),
        );

        await registration.save({ down: false });
        await waitFor(() =>
            expect(toast()).toHaveTextContent(
                "Couldn't save Drusen, viewport 2 The latest changes",
            ),
        );
    });

    describe("Show on a segmentation", () => {
        /** Presses Show for a multi-class segmentation on img01; `before` is what the grader did first. */
        async function show(
            before: (
                ctx: ReturnType<typeof layersContexts>,
                ws: Workspace,
            ) => void = () => {},
            { is3D = false, scan = 0 } = {},
        ) {
            const setIndex = vi.fn();
            const segmentation = graderSegmentation(1, ME, "Drusen", {
                image_id: "img01",
                data_representation: "MultiClass",
            });
            segmentations.set(1, segmentation);
            const ctx = layersContexts("img01", { is3D });
            const ws = workspaceWith(1);
            // As the real window, so a new target switches Questionable off.
            Object.assign(ctx.segmentationContext.viewerWindowContext, {
                viewState: ws,
            });
            ws.attachViewport(0, {
                zoomPercent: 100,
                zoomBy: vi.fn(),
                reset: vi.fn(),
                layers: {
                    viewerContext: {
                        ...ctx.viewerContext,
                        keyboardCursor: { on: false },
                        setIndex,
                    },
                    mainViewerContext: ctx.mainViewerContext,
                    selection: ctx.selection,
                    grids: ctx.grids,
                    distance: ctx.distance,
                    scale: null,
                    localizer: new LocalizerLines(() => []),
                    projectionSources: [],
                    pointTarget: { id: null, canEdit: false, reason: null },
                    drawTarget: {
                        name: null,
                        readOnly: false,
                        color: null,
                        representation: null,
                        reason: null,
                    },
                    gridDraft: {} as never,
                    blend: {},
                } as never,
            });
            renderFrame(
                ws,
                new Map([...ctx.context, ["viewerWindowContext", ctx.win]]),
            );
            before(ctx, ws);
            await tick();
            await object("segmentation", 1, { scan }).save({ down: true });
            await waitFor(() => expect(toasts()).toHaveLength(1));
            await fireEvent.click(
                within(toast()).getByRole("button", { name: "Show" }),
            );
            const row = await screen.findByRole("group", {
                name: /^Drusen segmentation/,
            });
            return { ws, ctx, row, setIndex };
        }

        it("whose eye is closed, selects and shows it, so the next stroke is in sight", async () => {
            const { ctx, row } = await show();
            expect(ctx.selection.segmentationItem()?.segmentation.id).toBe(1);
            expect(
                within(row).getByRole("button", { name: "Hide" }),
            ).toBeVisible();
        });

        it("goes to the B-scan that isn't saved", async () => {
            const { setIndex } = await show(undefined, {
                is3D: true,
                scan: 73,
            });
            expect(setIndex).toHaveBeenCalledExactlyOnceWith(73);
        });

        it("already selected, keeps the class and Questionable the grader paints with", async () => {
            const { ctx, ws, row } = await show((ctx, ws) => {
                const { segmentationContext } = ctx;
                segmentationContext.segmentationItem =
                    segmentationContext.getSegmentationItem(
                        segmentations.get(1)!,
                    );
                segmentationContext.activeIndices = 3;
                ws.questionable = true;
            });
            expect(
                within(row).getByRole("button", { name: "Hide" }),
            ).toBeVisible();
            expect(ctx.segmentationContext.activeIndices).toBe(3);
            expect(ws.questionable).toBe(true);
        });
    });

    // Display has no rail button while a B-scan is selected.
    it.each([
        ["its viewport", "img01", "button", "Retry"],
        ["no viewport", "img09", "heading", /^Overlays · Viewport 2/],
    ])(
        "Show on a registration in %s moves focus off a selected B-scan",
        async (_, imageId, role, name) => {
            const schema =
                BUILTIN_VIEWER_FORM_SCHEMA_NAMES.POINTSET_REGISTRATION;
            formSchemasByName.set(schema, { id: 4, name: schema } as never);
            reg(20, ME, { img01: [{ x: 1, y: 2 }] });
            const ws = workspaceWith(2, { layout: "1x2" });
            const [first] = [false, true].map((is3D, position) => {
                const ctx = layersContexts(`img0${position + 1}`, { is3D });
                ws.attachViewport(position, {
                    zoomPercent: 100,
                    zoomBy: vi.fn(),
                    reset: vi.fn(),
                    layers: {
                        viewerContext: {
                            ...ctx.viewerContext,
                            keyboardCursor: { on: false },
                        },
                        mainViewerContext: ctx.mainViewerContext,
                        selection: ctx.selection,
                        grids: ctx.grids,
                        distance: ctx.distance,
                        scale: null,
                        localizer: new LocalizerLines(() => []),
                        projectionSources: [],
                        pointTarget: { id: null, canEdit: false, reason: null },
                        drawTarget: {
                            name: null,
                            readOnly: false,
                            color: null,
                            representation: null,
                            reason: null,
                        },
                        gridDraft: {} as never,
                        blend: {},
                    } as never,
                });
                return ctx;
            });
            ws.select(1);
            renderFrame(
                ws,
                new Map([...first.context, ["viewerWindowContext", first.win]]),
            );
            vi.mocked(putFormAnnotationValue).mockRejectedValueOnce(
                new Error("offline"),
            );
            const saver = formAnnotationSaver(20, "registration", {
                to: "layers",
                section: "registration",
                imageId,
                item: { kind: "pointset", id: 20 },
            });
            saver.edit({});
            await saver.flush();
            await waitFor(() => expect(toasts()).toHaveLength(1));

            await fireEvent.click(
                within(toast()).getByRole("button", { name: "Show" }),
            );

            await waitFor(() =>
                expect(screen.getByRole(role, { name })).toHaveFocus(),
            );
            formSchemasByName.delete(schema);
        },
    );
});
