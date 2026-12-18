import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from "@testing-library/svelte";
import { createRawSnippet } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { formWindow } from "$lib/forms/formWindow.svelte";
import { IMAGE_MIME, SLOT_MIME } from "./dragTypes";
import {
    expectNoAxeViolations,
    workspaceContext,
    NO_URL,
    workspaceWith,
} from "./testUtils";
import ViewportGrid from "./ViewportGrid.svelte";
import { Workspace } from "./workspace.svelte";

const viewer = createRawSnippet((imageId: () => string) => ({
    render: () => `<div tabindex="0" data-testid="viewer-${imageId()}"></div>`,
}));
const titleFor = (imageId: string) => ({
    eye: "OD",
    modality: "CF F1",
    twin: "#2",
    patient: "P-000417",
    date: "2023-05-04",
    demographics: "F · 72 y",
    device: imageId,
});

function renderGrid(ws: Workspace) {
    const onchooseimage = vi.fn();
    const result = render(ViewportGrid, {
        props: { viewer, titleFor, onchooseimage },
        context: workspaceContext(ws),
    });
    return { onchooseimage, ...result };
}

describe("ViewportGrid", () => {
    describe("with a form in the window", () => {
        afterEach(() => {
            formWindow.imageIds = [];
            formWindow.label = "";
        });

        it("puts the form window's chip only on the viewports of the open form's target", () => {
            formWindow.imageIds = ["img01", "img03"];
            formWindow.label = "Image quality grading #9188";
            renderGrid(workspaceWith(3, { layout: "2x2" }));
            expect(
                screen.getAllByRole("button", {
                    name: "Show form window: Image quality grading #9188",
                }),
            ).toHaveLength(2);
        });
    });

    it("says Loading… with no Choose button until the workspace has hydrated", async () => {
        const ws = new Workspace();
        renderGrid(ws);
        expect(
            screen.getByRole("group", { name: "Viewport 1: Loading…" }),
        ).toHaveTextContent("Loading…");
        expect(screen.getByText("Loading images…")).toBeInTheDocument();
        expect(
            screen.queryByRole("button", { name: "Choose an image" }),
        ).not.toBeInTheDocument();
        ws.hydrate([], NO_URL);
        expect(
            await screen.findByRole("button", { name: "Choose an image" }),
        ).toBeInTheDocument();
        expect(screen.queryByText("Loading images…")).not.toBeInTheDocument();
        expect(
            screen.getByRole("group", { name: "Viewport 1: Empty" }),
        ).toBeInTheDocument();
    });

    it("names each viewport; only the selected one's controls are tab stops", async () => {
        const ws = workspaceWith(3, { layout: "2x2" });
        const { container } = renderGrid(ws);
        const first = screen.getByRole("group", {
            name: "Viewport 1: OD · CF F1 #2 · P-000417 · 2023-05-04 · F · 72 y · img01",
        });
        expect(first).toHaveAttribute("aria-current", "true");
        expect(
            screen.getByRole("group", { name: "Viewport 4: Empty" }),
        ).toBeInTheDocument();
        const maximise = screen.getAllByRole("button", { name: "Maximise" });
        expect(maximise.map((b) => b.tabIndex)).toEqual([0, -1, -1, -1]);
        expect(screen.getAllByRole("separator")).toHaveLength(2);
        await expectNoAxeViolations(container);
    });

    it("starts each title bar with the viewport's number, then eye, modality, patient ID, date, sex and age, and device; the tooltip has the full title", async () => {
        renderGrid(workspaceWith(2, { layout: "2x1" }));
        const second = screen.getByRole("group", { name: /^Viewport 2:/ });
        const title = within(second).getByText("OD").closest(".title-text")!;
        expect(title).toHaveTextContent(
            /^2 ?OD · CF F1 #2 · P-000417 · 2023-05-04 · F · 72 y · img02$/,
        );
        await fireEvent.pointerMove(title);
        await waitFor(() =>
            expect(
                document.querySelector('[data-slot="tooltip-content"]'),
            ).toHaveTextContent(
                "OD · CF F1 #2 · P-000417 · 2023-05-04 · F · 72 y · img02",
            ),
        );
    });

    it.each([
        ["another segmentation", { id: 2 }, false],
        ["no segmentation", undefined, false],
        ["the same segmentation", "same", true],
    ])(
        "a press in a viewport with %s as its target: Questionable and Dilate / Erode are already right when the stroke starts",
        (_, other, kept) => {
            const ws = workspaceWith(2, { layout: "1x2" });
            const target = { id: 1 };
            const items = [target, other === "same" ? target : other];
            items.forEach((segmentationItem, position) =>
                ws.attachViewport(position, {
                    zoomPercent: 100,
                    zoomBy: vi.fn(),
                    reset: vi.fn(),
                    layers: {
                        mainViewerContext: {
                            segmentationContext: { segmentationItem },
                        },
                        drawTarget: { reason: null },
                    } as never,
                }),
            );
            renderGrid(ws);
            ws.arm("segment");
            ws.questionable = true;
            ws.dilateErode = true;
            const atStroke: boolean[] = [];
            for (const id of ["viewer-img01", "viewer-img02"]) {
                const image = screen.getByTestId(id);
                image.addEventListener("pointerdown", () =>
                    atStroke.push(ws.questionable, ws.dilateErode),
                );
                image.dispatchEvent(
                    new PointerEvent("pointerdown", { bubbles: true }),
                );
            }
            // The first press is in the viewport that is selected already.
            expect(atStroke).toEqual([true, true, kept, kept]);
        },
    );

    it("empties a viewport on close and offers to choose an image", async () => {
        const ws = workspaceWith(2, { layout: "2x1" });
        const { onchooseimage } = renderGrid(ws);
        await fireEvent.click(
            screen.getAllByRole("button", { name: "Close" })[1],
        );
        expect(
            screen.getByRole("group", { name: "Viewport 2: Empty" }),
        ).toBeInTheDocument();
        await fireEvent.click(
            screen.getByRole("button", { name: "Choose an image" }),
        );
        expect(ws.selected).toBe(1);
        expect(onchooseimage).toHaveBeenCalled();
    });

    it("turns the page with Shift + Page Down and announces it", async () => {
        const ws = workspaceWith(6, { layout: "2x2" });
        renderGrid(ws);
        await fireEvent.keyDown(screen.getByTestId("viewer-img01"), {
            key: "PageDown",
            shiftKey: true,
        });
        expect(ws.page).toBe(2);
        expect(screen.getByText("Page 2 of 2, images 5–6")).toBeInTheDocument();
    });

    it("keeps focus in the viewport after a page turn or a step loads a new image", async () => {
        const ws = workspaceWith(6, { layout: "2x2" });
        renderGrid(ws);
        screen.getByTestId("viewer-img01").focus();
        await fireEvent.keyDown(document.activeElement!, {
            key: "PageDown",
            shiftKey: true,
        });
        await waitFor(() =>
            expect(document.activeElement).toBe(
                screen.getByTestId("viewer-img05"),
            ),
        );
        await fireEvent.keyDown(document.activeElement!, { key: "PageUp" });
        await waitFor(() =>
            expect(document.activeElement).toBe(
                screen.getByTestId("viewer-img04"),
            ),
        );
    });

    it("takes the tool keys and Esc where there is no viewer: in an empty viewport and one whose image is loading", async () => {
        const ws = workspaceWith(1, { layout: "2x1" });
        renderGrid(ws);
        const frame = screen.getByRole("group", { name: "Viewport 2: Empty" });
        const empty = frame.querySelector<HTMLElement>(
            "[data-empty-viewport]",
        )!;
        // The grid's viewer here never hands over its layers, as while an image loads.
        for (const el of [empty, screen.getByTestId("viewer-img01")]) {
            el.focus();
            expect(el).toHaveFocus();
            await fireEvent.keyDown(el, { key: "d" });
            expect(ws.armedTool).toBe("distance");
            await fireEvent.keyDown(el, { key: "c", ctrlKey: true });
            expect(ws.armedTool).toBe("distance");
            await fireEvent.keyDown(el, { key: "Escape" });
            expect(ws.armedTool).toBe("cursor");
        }
        ws.arm("distance");
        expect(ws.warning).toBeNull();
    });

    it("moves focus to Choose an image when a page turn empties the focused viewport", async () => {
        const ws = workspaceWith(6, { layout: "2x2" });
        renderGrid(ws);
        screen.getByTestId("viewer-img03").focus();
        await fireEvent.keyDown(document.activeElement!, {
            key: "PageDown",
            shiftKey: true,
        });
        await waitFor(() =>
            expect(document.activeElement).toBe(
                screen.getAllByRole("button", { name: "Choose an image" })[0],
            ),
        );
        expect(
            screen.getByRole("group", { name: "Viewport 3: Empty" }),
        ).toContainElement(document.activeElement as HTMLElement);
    });

    it.each([true, false])(
        "maximise hides the other viewports and the splitters without rebuilding a viewer, thumbnail strip on: %s",
        async (strip) => {
            const ws = workspaceWith(4, { layout: "2x2" });
            ws.strip = strip;
            renderGrid(ws);
            const viewers = ["img01", "img02", "img03", "img04"].map((id) =>
                screen.getByTestId(`viewer-${id}`),
            );
            await fireEvent.click(
                screen.getAllByRole("button", { name: "Maximise" })[0],
            );
            expect(viewers.every((v) => v.isConnected)).toBe(true);
            expect(viewers[0]).toBeVisible();
            for (const other of viewers.slice(1))
                expect(other).not.toBeVisible();
            expect(screen.queryAllByRole("separator")).toHaveLength(0);

            await fireEvent.click(
                screen.getByRole("button", { name: "Maximise" }),
            );
            for (const v of viewers) expect(v).toBeVisible();
        },
    );

    it("Tab into a viewport opens its title tooltip; focus given back by a list or dialog doesn't, as it would cover the options bar", async () => {
        renderGrid(workspaceWith(1));
        // Maximise has a tooltip of its own.
        const titleShown = () =>
            [
                ...document.querySelectorAll('[data-slot="tooltip-content"]'),
            ].some((el) => el.textContent?.includes("P-000417"));
        const control = screen.getByRole("button", { name: "Maximise" });
        control.focus();
        await new Promise((done) => setTimeout(done, 150));
        expect(titleShown()).toBe(false);
        await fireEvent.keyUp(control, { key: "Tab" });
        await waitFor(() => expect(titleShown()).toBe(true));
    });

    it("Esc closes a viewport's title tooltip before it does anything else", async () => {
        const ws = workspaceWith(1);
        ws.arm("zoom");
        renderGrid(ws);
        const tooltip = () =>
            document.querySelector('[data-slot="tooltip-content"]');
        await fireEvent.pointerMove(
            screen.getByText("OD").closest(".title-text")!,
        );
        await waitFor(() => expect(tooltip()).not.toBeNull());
        // As the real viewer's keymap does.
        const esc = () => {
            ws.escape();
            return fireEvent.keyDown(document.body, { key: "Escape" });
        };
        await esc();
        await waitFor(() => expect(tooltip()).toBeNull());
        expect(ws.armedTool).toBe("zoom");
        await esc();
        expect(ws.armedTool).toBe("cursor");
    });

    it("Page Up and Page Down do nothing in the registration view; Esc's last step leaves it, and the keys go to Fixed's viewport in the grid", async () => {
        const ws = workspaceWith(2);
        renderGrid(ws);
        const inGrid = screen.getByTestId("viewer-img01");
        ws.attachViewport(0, {
            zoomPercent: 100,
            zoomBy: vi.fn(),
            reset: vi.fn(),
            layers: {
                selection: { value: null, select: vi.fn() },
                mainViewerContext: {
                    segmentationContext: {},
                    shownPointsets: new Set(),
                },
                viewerContext: {
                    image: { image_id: "img01" },
                    cancel: () => false,
                    keyboardCursor: { on: false },
                    focus: () => inGrid.focus(),
                },
            } as never,
        });
        ws.openRegistrationView(20, "img01", "img02");
        // As a pick in R's list does.
        ws.arm("registration");
        const fixed = within(
            await screen.findByRole("group", { name: /^Fixed/ }),
        ).getByTestId("viewer-img01");
        // As the real viewer's keymap does.
        fixed.addEventListener("keydown", (e) => {
            if (e.key === "Escape") ws.escape();
        });
        fixed.focus();
        for (const key of ["PageDown", "PageUp"]) {
            await fireEvent.keyDown(fixed, { key });
            expect(ws.registrationView).not.toBeNull();
        }

        await fireEvent.keyDown(fixed, { key: "Escape" });
        expect(ws.armedTool).toBe("cursor");
        expect(fixed).toHaveFocus();
        await fireEvent.keyDown(fixed, { key: "Escape" });
        expect(ws.registrationView).toBeNull();
        await waitFor(() => expect(inGrid).toHaveFocus());
    });

    describe("drag and drop", () => {
        const transfer = (data: Record<string, string>) => ({
            types: Object.keys(data),
            getData: (type: string) => data[type] ?? "",
            setData: vi.fn(),
            effectAllowed: "none",
        });
        const frame = (n: number) =>
            screen.getByRole("group", { name: new RegExp(`^Viewport ${n}:`) });

        it("swaps two viewports when one's title bar is dropped on the other", async () => {
            const ws = workspaceWith(2, { layout: "2x1" });
            renderGrid(ws);
            const dataTransfer = transfer({});
            await fireEvent.dragStart(
                frame(1).querySelector(".titlebar") as Element,
                { dataTransfer },
            );
            expect(dataTransfer.setData).toHaveBeenCalledWith(SLOT_MIME, "0");
            await fireEvent.dragOver(frame(2), {
                dataTransfer: transfer({ [SLOT_MIME]: "0" }),
            });
            expect(frame(2)).toHaveClass("drop-target");
            await fireEvent.drop(frame(2), {
                dataTransfer: transfer({ [SLOT_MIME]: "0" }),
            });
            expect(ws.slots.map((s) => s.imageId)).toEqual(["img02", "img01"]);
            expect(frame(2)).not.toHaveClass("drop-target");
        });

        it("loads a dragged catalogue image into the frame it lands on and selects it", async () => {
            const ws = workspaceWith(3, { layout: "2x1" });
            renderGrid(ws);
            await fireEvent.drop(frame(2), {
                dataTransfer: transfer({ [IMAGE_MIME]: "img03" }),
            });
            expect(ws.slots[1].imageId).toBe("img03");
            expect(ws.selected).toBe(1);
        });

        it("ignores a drag it does not know and clears the highlight on leave", async () => {
            const ws = workspaceWith(2, { layout: "2x1" });
            renderGrid(ws);
            const unknown = { dataTransfer: transfer({ "text/plain": "x" }) };
            await fireEvent.dragOver(frame(2), unknown);
            expect(frame(2)).not.toHaveClass("drop-target");
            await fireEvent.dragOver(frame(2), {
                dataTransfer: transfer({ [IMAGE_MIME]: "img01" }),
            });
            await fireEvent.dragLeave(frame(2), { relatedTarget: null });
            expect(frame(2)).not.toHaveClass("drop-target");
        });

        it("does not start a drag from an empty viewport", async () => {
            const ws = workspaceWith(1, { layout: "2x1" });
            renderGrid(ws);
            const dataTransfer = transfer({});
            await fireEvent.dragStart(
                frame(2).querySelector(".titlebar") as Element,
                { dataTransfer },
            );
            expect(dataTransfer.setData).not.toHaveBeenCalled();
        });
    });

    describe("splitters", () => {
        afterEach(() => vi.restoreAllMocks());

        function renderSized() {
            vi.spyOn(
                HTMLElement.prototype,
                "clientWidth",
                "get",
            ).mockReturnValue(1000);
            vi.spyOn(
                HTMLElement.prototype,
                "clientHeight",
                "get",
            ).mockReturnValue(600);
            const ws = workspaceWith(2, { layout: "2x1" });
            renderGrid(ws);
            return ws;
        }

        it("Home and End move the column splitter to its limits and Enter resets it", async () => {
            const ws = renderSized();
            const splitter = screen.getByRole("separator");
            await fireEvent.keyDown(splitter, { key: "Home" });
            const [min] = ws.colSizes;
            expect(min).toBeLessThan(1);
            await fireEvent.keyDown(splitter, { key: "End" });
            expect(ws.colSizes[0]).toBeGreaterThan(1);
            await fireEvent.keyDown(splitter, { key: "Enter" });
            expect(ws.colSizes).toEqual([1, 1]);
        });

        it("an arrow key nudges the splitter along its axis", async () => {
            const ws = renderSized();
            await fireEvent.keyDown(screen.getByRole("separator"), {
                key: "ArrowRight",
            });
            expect(ws.colSizes[0]).toBeGreaterThan(1);
            expect(ws.colSizes[1]).toBeLessThan(1);
        });

        it("dragging moves the splitter", async () => {
            const ws = renderSized();
            const splitter = screen.getByRole("separator");
            await fireEvent.pointerDown(splitter, {
                clientX: 100,
                clientY: 0,
                pointerId: 1,
            });
            await fireEvent.pointerMove(splitter, {
                clientX: 160,
                clientY: 0,
                pointerId: 1,
            });
            expect(ws.colSizes[0]).toBeGreaterThan(1);
            await fireEvent.pointerUp(splitter, { pointerId: 1 });
            expect(ws.colSizes[0]).toBeGreaterThan(1);
        });

        it("Escape on a picked-up splitter restores the tracks", async () => {
            const ws = renderSized();
            const splitter = screen.getByRole("separator");
            const at = { clientX: 100, clientY: 0, pointerId: 1 };
            await fireEvent.pointerDown(splitter, at);
            await fireEvent.pointerUp(splitter, at);
            await fireEvent.pointerMove(screen.getByTestId("splitter-pickup"), {
                clientX: 160,
                clientY: 0,
            });
            expect(ws.colSizes[0]).toBeGreaterThan(1);
            await fireEvent.keyDown(splitter, { key: "Escape" });
            expect(ws.colSizes).toEqual([1, 1]);
        });
    });
});
