import { fireEvent, render, screen, within } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { expectNoAxeViolations } from "$lib/workspace/testUtils";
import { viewerOf } from "./testViewer";
import ViewControls from "./ViewControls.svelte";
import type { ViewerContext } from "./viewerContext.svelte";

vi.mock("$lib/webgl/imageRenderer", () => ({ BaseImageRenderer: class {} }));

/** The view bar of a 128-slice volume on slice 65, with `scans` (0-based) holding segmentation. */
async function renderBar(
    scans: number[] = [],
    change?: (v: ViewerContext) => void,
) {
    const viewerContext = viewerOf("bscan");
    viewerContext.index = 64;
    change?.(viewerContext);
    const image = document.createElement("div");
    image.tabIndex = 0;
    image.append(viewerContext.canvas2D);
    document.body.append(image);
    const result = render(ViewControls, {
        context: new Map<string, unknown>([
            ["viewerContext", viewerContext],
            [
                "mainViewerContext",
                { segmentationContext: { scan_indices: scans } },
            ],
        ]),
    });
    await tick();
    return { ...result, viewerContext, image };
}

const bar = () => screen.getByRole("group", { name: "View controls" });
const combobox = () =>
    within(bar()).getByRole<HTMLInputElement>("combobox", { name: /B-scan/ });
const textbox = () =>
    within(bar()).getByRole<HTMLInputElement>("textbox", { name: /B-scan/ });
const options = () =>
    screen.queryAllByRole("option").map((o) => o.textContent?.trim());
const type = (field: HTMLInputElement, text: string) =>
    fireEvent.input(field, { target: { value: text } });
const key = (field: HTMLInputElement, name: string) =>
    fireEvent.keyDown(field, { key: name });

afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
});

describe("the B-scan field on a volume with segmentation", () => {
    // B-scans 3, 31, 65 and 128.
    const SCANS = [2, 30, 64, 127];

    it("shows the current B-scan and how many there are, 1-based", async () => {
        const { container } = await renderBar(SCANS);
        expect(combobox()).toHaveValue("65");
        expect(bar()).toHaveTextContent(/B-scan\s*\/ 128/);
        await expectNoAxeViolations(container);
    });

    it("in the narrowest viewports drops the total and the list's button; the tooltip has the total and ↓ opens the list", async () => {
        vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(
            118,
        );
        await renderBar(SCANS);
        expect(bar()).not.toHaveTextContent("128");
        expect(
            within(bar()).queryByRole("button", { name: "Open" }),
        ).toBeNull();
        expect(combobox()).toHaveAttribute("title", "Go to B-scan, 1 to 128");
        combobox().focus();
        await key(combobox(), "ArrowDown");
        expect(options()).toEqual(["3", "31", "65", "128"]);
    });

    it("goes to a typed number on Enter, also when the list shows a longer match", async () => {
        const { viewerContext } = await renderBar(SCANS);
        combobox().focus();
        await type(combobox(), "12");
        expect(options()).toEqual(["128"]);
        await key(combobox(), "Enter");
        expect(viewerContext.index).toBe(11);
        expect(combobox()).toHaveValue("12");
        expect(options()).toEqual([]);
        expect(combobox()).toHaveFocus();
    });

    it("snaps a number out of range to the ends and puts back anything else", async () => {
        const { viewerContext } = await renderBar(SCANS);
        await type(combobox(), "300");
        await key(combobox(), "Enter");
        expect(viewerContext.index).toBe(127);
        // The number is selected, so the next one typed replaces it.
        const { selectionStart, selectionEnd } = combobox();
        expect([selectionStart, selectionEnd]).toEqual([0, 3]);
        await type(combobox(), "0");
        await key(combobox(), "Enter");
        expect(viewerContext.index).toBe(0);
        await type(combobox(), "1x");
        await key(combobox(), "Enter");
        expect(viewerContext.index).toBe(0);
        expect(combobox()).toHaveValue("1");
    });

    it("goes to the typed number when the field loses focus", async () => {
        const { viewerContext } = await renderBar(SCANS);
        combobox().focus();
        await type(combobox(), "90");
        await fireEvent.blur(combobox());
        expect(viewerContext.index).toBe(89);
    });

    it("↓ opens the list of B-scans with segmentation on the current one, ticked", async () => {
        await renderBar(SCANS);
        expect(combobox()).toHaveAttribute("aria-expanded", "false");
        await key(combobox(), "ArrowDown");
        await tick();
        const list = screen.getByRole("listbox", { name: /segmentation/ });
        expect(combobox()).toHaveAttribute("aria-expanded", "true");
        expect(combobox()).toHaveAttribute("aria-controls", list.id);
        expect(list).toHaveTextContent("With segmentation · 4 of 128");
        expect(options()).toEqual(["3", "31", "65", "128"]);
        const current = screen.getByRole("option", { selected: true });
        expect(current).toHaveTextContent("65");
        expect(combobox()).toHaveAttribute("aria-activedescendant", current.id);
        await expectNoAxeViolations(document.body);
    });

    it("picks with ↓ and Enter", async () => {
        const { viewerContext } = await renderBar(SCANS);
        await key(combobox(), "ArrowDown");
        await tick();
        await key(combobox(), "ArrowDown");
        await key(combobox(), "Enter");
        expect(viewerContext.index).toBe(127);
        expect(combobox()).toHaveValue("128");
        expect(options()).toEqual([]);
    });

    it("typing filters the list, marks no option, and ↓ then takes the first match", async () => {
        const { viewerContext } = await renderBar(SCANS);
        await type(combobox(), "3");
        await tick();
        expect(options()).toEqual(["3", "31"]);
        expect(combobox()).not.toHaveAttribute("aria-activedescendant");
        await key(combobox(), "ArrowDown");
        expect(combobox()).toHaveAttribute(
            "aria-activedescendant",
            screen.getByRole("option", { name: "3" }).id,
        );
        await key(combobox(), "ArrowDown");
        await key(combobox(), "Enter");
        expect(viewerContext.index).toBe(30);
    });

    it("the chevron opens the list, and a click on a B-scan goes there and back to the image", async () => {
        const { viewerContext, image } = await renderBar(SCANS);
        await fireEvent.pointerDown(
            within(bar()).getByRole("button", { name: "Open" }),
            { button: 0 },
        );
        expect(options()).toEqual(["3", "31", "65", "128"]);
        await fireEvent.pointerUp(screen.getByRole("option", { name: "31" }));
        expect(viewerContext.index).toBe(30);
        expect(options()).toEqual([]);
        expect(image).toHaveFocus();
    });

    it("Esc closes the list, then puts the current number back and returns to the image", async () => {
        const { viewerContext, image } = await renderBar(SCANS);
        combobox().focus();
        await type(combobox(), "3");
        await key(combobox(), "Escape");
        expect(options()).toEqual([]);
        expect(combobox()).toHaveValue("3");
        expect(combobox()).toHaveFocus();
        await key(combobox(), "Escape");
        expect(combobox()).toHaveValue("65");
        expect(viewerContext.index).toBe(64);
        expect(image).toHaveFocus();
    });
});

describe("the B-scan field on a volume without segmentation", () => {
    it("is a plain number field with no list", async () => {
        const { container, viewerContext } = await renderBar();
        expect(textbox()).toHaveValue("65");
        expect(screen.queryByRole("combobox")).toBeNull();
        expect(
            within(bar()).queryByRole("button", { name: "Open" }),
        ).toBeNull();
        await type(textbox(), "100");
        await key(textbox(), "Enter");
        expect(viewerContext.index).toBe(99);
        await key(textbox(), "ArrowDown");
        expect(viewerContext.index).toBe(100);
        // A step drops half-typed text, so leaving the field doesn't go there.
        await type(textbox(), "7");
        await key(textbox(), "ArrowUp");
        expect(viewerContext.index).toBe(99);
        expect(textbox()).toHaveValue("100");
        await expectNoAxeViolations(container);
    });

    it("rounds a pointer between slices without writing it back", async () => {
        const { viewerContext } = await renderBar();
        const setIndex = vi.spyOn(viewerContext, "setIndex");
        viewerContext.index = 99.4;
        await tick();
        expect(textbox()).toHaveValue("100");
        expect(setIndex).not.toHaveBeenCalled();
    });
});

describe("Lock", () => {
    const lock = () => within(bar()).getByRole("button", { name: "Lock" });

    it("locks the image's B-scan, says what it reaches, and a drawing tool doesn't press it", async () => {
        const { viewerContext } = await renderBar();
        viewerContext.lockScroll = true;
        await tick();
        expect(lock()).toHaveAttribute("aria-pressed", "false");
        expect(lock()).toHaveAccessibleDescription(
            "Lock this B-scan in every viewport showing this image (the wheel, ↑ ↓ and the crosshair stop moving it)",
        );
        await fireEvent.click(lock());
        expect(viewerContext.sliceLocked).toBe(true);
        expect(lock()).toHaveAttribute("aria-pressed", "true");
    });

    it("leaves the field able to move a locked B-scan", async () => {
        const { viewerContext } = await renderBar();
        await fireEvent.click(lock());
        await type(textbox(), "100");
        await key(textbox(), "Enter");
        expect(viewerContext.index).toBe(99);
    });
});

it("the field and Lock stay when the task hides the rendering controls", async () => {
    await renderBar([], (v) => (v.renderControls = false));
    expect(textbox()).toBeInTheDocument();
    expect(
        within(bar()).getByRole("button", { name: "Lock" }),
    ).toBeInTheDocument();
    expect(
        within(bar()).queryByRole("button", { name: /Render mode/ }),
    ).toBeNull();
});
