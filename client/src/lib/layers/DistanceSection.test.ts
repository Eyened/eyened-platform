import {
    cleanup,
    fireEvent,
    render,
    screen,
    within,
} from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Line } from "./distanceLines.svelte";
import type { Scale } from "./imageScale";
import { layersContexts } from "./testContexts";

const { default: DistanceSection } = await import("./DistanceSection.svelte");

afterEach(cleanup);

const SCALE: Scale = {
    x: 10,
    y: 10,
    source: "stored",
    pick: { kind: "stored" },
};

function renderSection() {
    const ctx = layersContexts("inst-1");
    const view = render(DistanceSection, {
        props: {
            distance: ctx.distance,
            scale: SCALE,
            open: true,
            ontoggle: vi.fn(),
        },
        context: ctx.context,
    });
    return { ...ctx, ...view };
}

describe("DistanceSection", () => {
    it("a line's eye hides it in this viewport and shows it again", async () => {
        const { distance, mainViewerContext } = renderSection();
        distance.add(new Line({ x: 0, y: 0 }, { x: 30, y: 40 }, 0));
        await tick();
        const [line] = distance.lines;
        await fireEvent.click(screen.getByRole("button", { name: "Hide" }));
        expect(mainViewerContext.hidden.has(line)).toBe(true);
        await fireEvent.click(screen.getByRole("button", { name: "Show" }));
        expect(mainViewerContext.hidden.has(line)).toBe(false);
    });

    it("lists this B-scan's lines as Line n with the length in the sub-line and focus highlights one; Delete line n removes it and focus moves on", async () => {
        const { distance, selection } = renderSection();
        distance.add(new Line({ x: 0, y: 0 }, { x: 30, y: 40 }, 0));
        distance.add(new Line({ x: 0, y: 0 }, { x: 300, y: 400 }, 1));
        distance.add(new Line({ x: 0, y: 0 }, { x: 0, y: 200 }, 0));
        await tick();
        expect(
            screen.getByRole("button", { name: "Distance lines 2" }),
        ).toBeInTheDocument();
        expect(screen.getByText(/^500\.00 µm ·/)).toBeInTheDocument();
        expect(screen.getByText(/^2\.00 mm ·/)).toBeInTheDocument();
        const remove = within(
            screen.getByRole("group", { name: "Line 2" }),
        ).getByRole("button", { name: "Delete line 2" });
        await fireEvent.focusIn(remove);
        expect(distance.highlighted?.end).toEqual({ x: 0, y: 200 });
        await fireEvent.click(remove);
        expect(screen.queryByText(/^Line 2/)).toBeNull();
        expect(distance.lines).toHaveLength(2);
        await vi.waitFor(() =>
            expect(
                screen.getByRole("button", { name: "Line 1" }),
            ).toHaveFocus(),
        );
        // Focus now sits in Line 1's row, so Line 1 is the highlighted one.
        expect(distance.highlighted?.end).toEqual({ x: 30, y: 40 });
        selection.select({
            kind: "line",
            line: distance.lines[0],
            lines: distance,
        });
        await tick();
        expect(screen.getByRole("button", { name: "Line 1" })).toHaveAttribute(
            "aria-pressed",
            "true",
        );
    });

    it("a line's name selects it in this viewport", async () => {
        const { distance, selection } = renderSection();
        const line = new Line({ x: 0, y: 0 }, { x: 3, y: 4 }, 0);
        distance.add(line);
        await tick();
        await fireEvent.click(screen.getByRole("button", { name: "Line 1" }));
        expect(selection.line()).toBe(line);
        expect(screen.getByRole("button", { name: "Line 1" })).toHaveAttribute(
            "aria-pressed",
            "true",
        );
    });
});
