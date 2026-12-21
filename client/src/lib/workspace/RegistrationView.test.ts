import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from "@testing-library/svelte";
import { createRawSnippet, tick } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BlendStyles } from "$lib/layers/blendStyles";
import { fakeImage } from "$lib/layers/testContexts";
import ViewportGrid from "./ViewportGrid.svelte";
import {
    expectNoAxeViolations,
    mockWidth,
    workspaceContext,
    workspaceWith,
} from "./testUtils";
import { VIEW_POSITIONS, type Workspace } from "./workspace.svelte";

const viewer = createRawSnippet((imageId: () => string) => ({
    render: () => `<div data-testid="viewer-${imageId()}"></div>`,
}));
const TITLES: Record<string, { modality: string; date: string }> = {
    img01: { modality: "CF F2", date: "2024-03-12" },
    img02: { modality: "IR", date: "2024-03-12" },
};
const titleFor = (imageId: string) => ({
    eye: "OD",
    patient: "P-000417",
    ...TITLES[imageId],
});

function renderView(ws: Workspace) {
    const win = {
        images: new SvelteMap<string, unknown>([
            ["img01", fakeImage("img01", { modality: "ColorFundus" })],
            ["img02", fakeImage("img02", { modality: "Infrared" })],
        ]),
        blendStyles: new BlendStyles(),
        twins: new Map<string, string>(),
    };
    const context = workspaceContext(ws);
    context.set("viewerWindowContext", win);
    // The grid mounts the view while it is open.
    return render(ViewportGrid, {
        props: { viewer, titleFor, onchooseimage: vi.fn() },
        context,
    });
}

function openView() {
    const ws = workspaceWith(2);
    ws.openRegistrationView(20, "img01", "img02");
    return ws;
}

const theBar = () => screen.getByRole("group", { name: "Registration view" });

describe("the registration view's bar", () => {
    beforeEach(() => mockWidth({ md: true, xlg: true }));
    afterEach(() => vi.restoreAllMocks());

    it("holds the name, the pair, the blend modes, Appearance and Back to grid, in that order and in Tab order", () => {
        renderView(openView());
        const bar = theBar();
        expect(bar).toHaveTextContent(
            /^Registration view\s*P-000417 · OD\s*Fixed\s*CF F2 · 2024-03-12\s*Moving\s*IR · 2024-03-12\s*Blend\s*Back to grid$/,
        );
        const blend = within(bar).getByRole("group", { name: "Blend" });
        expect(
            within(blend)
                .getAllByRole("radio")
                .map((b) => b.getAttribute("aria-label")),
        ).toEqual(["Overlay", "Checker", "Flicker"]);
        // Icons only: the names are in the tooltips and accessible names.
        expect(blend).not.toHaveTextContent(/\w/);
        const tabStops = [
            ...bar.querySelectorAll<HTMLElement>("button, [tabindex]"),
        ].filter((el) => el.tabIndex >= 0);
        expect(
            tabStops.map(
                (el) => el.getAttribute("aria-label") ?? el.textContent?.trim(),
            ),
        ).toEqual(["Overlay", "Appearance", "Back to grid"]);
    });

    it("shows Play and Swap only while Flicker is on", async () => {
        const ws = openView();
        renderView(ws);
        const bar = theBar();
        expect(
            within(bar).queryByRole("button", { name: "Play flicker" }),
        ).toBeNull();
        await fireEvent.click(
            within(bar).getByRole("radio", { name: "Flicker" }),
        );
        expect(ws.registrationView?.mode).toBe("flicker");
        expect(
            within(bar).getByRole("button", { name: "Play flicker" }),
        ).toBeInTheDocument();
        expect(
            within(bar).getByRole("button", { name: "Swap" }),
        ).toBeInTheDocument();
        await fireEvent.click(
            within(bar).getByRole("radio", { name: "Checker" }),
        );
        expect(within(bar).queryByRole("button", { name: "Swap" })).toBeNull();
    });

    /** Opens the view in Flicker with a stand-in for the Blend cell's flicker. */
    async function inFlicker(moving: string | null, blend: object) {
        const ws = workspaceWith(2);
        ws.openRegistrationView(20, "img01", moving);
        ws.setViewMode("flicker");
        renderView(ws);
        ws.attachViewport(VIEW_POSITIONS.blend, {
            layers: { blend },
        } as never);
        await tick();
        const button = (name: string) =>
            within(theBar()).getByRole("button", { name });
        return button;
    }

    it("Play, Pause and Swap are icons; Swap says why it waits while the flicker plays", async () => {
        const blend = { aligned: true, playing: true, swap: vi.fn() };
        const button = await inFlicker("img02", blend);
        expect(button("Pause flicker")).toHaveTextContent(/^$/);
        expect(button("Pause flicker")).not.toHaveAttribute("aria-disabled");
        expect(button("Swap")).toHaveTextContent(/^$/);
        expect(button("Swap")).toHaveAttribute("aria-disabled", "true");
        expect(button("Swap")).toHaveAccessibleDescription(
            "Pause the flicker to swap",
        );
        await fireEvent.click(button("Swap"));
        expect(blend.swap).not.toHaveBeenCalled();
    });

    it("Swap ignores a held Enter", async () => {
        const button = await inFlicker("img02", {
            aligned: true,
            playing: false,
        });
        // A browser clicks a button on every Enter keydown that isn't cancelled; jsdom doesn't.
        const clicks = (repeat: boolean) =>
            fireEvent.keyDown(button("Swap"), { key: "Enter", repeat });
        expect(await clicks(false)).toBe(true);
        expect(await clicks(true)).toBe(false);
    });

    it.each([
        ["img02", "Flicker needs 3 pairs"],
        [null, "Flicker needs a Moving image"],
    ])(
        "with %s as Moving and nothing to flicker, Play and Swap say why: %s",
        async (moving, why) => {
            const blend = {
                aligned: false,
                playing: false,
                play: vi.fn(),
                swap: vi.fn(),
            };
            const button = await inFlicker(moving, blend);
            for (const name of ["Play flicker", "Swap"]) {
                expect(button(name)).toHaveAttribute("aria-disabled", "true");
                expect(button(name)).toHaveAccessibleDescription(why);
                await fireEvent.click(button(name));
            }
            expect(blend.play).not.toHaveBeenCalled();
            expect(blend.swap).not.toHaveBeenCalled();
        },
    );

    it("Back to grid closes the view", async () => {
        const ws = openView();
        renderView(ws);
        await fireEvent.click(
            within(theBar()).getByRole("button", { name: "Back to grid" }),
        );
        expect(ws.registrationView).toBeNull();
    });

    it("Appearance opens one popover with a Fixed and a Moving section; Esc closes it back to the button", async () => {
        const { container } = renderView(openView());
        const button = screen.getByRole("button", { name: "Appearance" });
        button.focus();
        await fireEvent.click(button);
        const popover = await screen.findByRole("dialog", {
            name: "Appearance",
        });
        await waitFor(() =>
            expect(popover).toContainElement(
                document.activeElement as HTMLElement,
            ),
        );
        const fixed = within(popover).getByRole("group", {
            name: "Fixed CF F2 · 2024-03-12 · in every blend with this image",
        });
        const moving = within(popover).getByRole("group", {
            name: "Moving IR · 2024-03-12 · in every blend with this image",
        });
        for (const [section, role] of [
            [fixed, "Fixed"],
            [moving, "Moving"],
        ] as const) {
            expect(
                within(section).getByRole("slider", { name: "Tint" }),
            ).toBeInTheDocument();
            expect(
                within(section).getByRole("radiogroup", {
                    name: "Tint colour",
                }),
            ).toBeInTheDocument();
            expect(
                within(section).getByRole("slider", { name: "Opacity" }),
            ).toBeInTheDocument();
            expect(
                within(section).getByRole("checkbox", { name: "Invert" }),
            ).toBeInTheDocument();
            expect(
                within(section).getByRole("button", { name: `Reset ${role}` }),
            ).toBeInTheDocument();
        }
        expect(container).not.toHaveTextContent(/\blooks?\b/i);
        await expectNoAxeViolations(container);

        await fireEvent.keyDown(document.activeElement!, { key: "Escape" });
        await tick();
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(button).toHaveFocus();
    });

    it("passes axe", async () => {
        const { container } = renderView(openView());
        await expectNoAxeViolations(container);
    });
});

describe("the registration view's bar when full", () => {
    beforeEach(() => mockWidth({ md: true, xlg: true }));
    afterEach(() => vi.restoreAllMocks());

    // jsdom has no layout: the bar is `px` wide; the pair text takes 300 px, the name's word 120 px and the rest 400 px. A wrapped bar fits.
    function barWidth(px: number) {
        const isBar = (el: Element) => el.matches("[data-slot=view-bar]");
        vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(
            function (this: Element) {
                return isBar(this) ? px : 0;
            },
        );
        vi.spyOn(Element.prototype, "scrollWidth", "get").mockImplementation(
            function (this: Element) {
                if (!isBar(this)) return 0;
                if ((this as HTMLElement).style.flexWrap === "wrap") return px;
                const pair = this.textContent?.includes("P-000417") ? 300 : 0;
                const word = this.querySelector("[data-slot=view-name-word]")
                    ? 120
                    : 0;
                return 400 + pair + word;
            },
        );
    }

    it.each([
        [900, true, true, false],
        [700, false, true, false],
        [500, false, false, false],
        [300, false, false, true],
    ])(
        "at %i px folds the pair text first, then the name's word, then wraps; Back to grid never folds",
        async (px, pair, word, wraps) => {
            barWidth(px);
            renderView(openView());
            const bar = theBar();
            await waitFor(() => {
                expect(bar.textContent?.includes("P-000417")).toBe(pair);
                expect(
                    bar.querySelector("[data-slot=view-name-word]") !== null,
                ).toBe(word);
                expect(bar.style.flexWrap === "wrap").toBe(wraps);
            });
            // The icon stays.
            expect(
                bar.querySelector("[data-slot=view-name] svg"),
            ).not.toBeNull();
            expect(
                within(bar).getByRole("button", { name: "Back to grid" }),
            ).toHaveTextContent("Back to grid");
        },
    );
});
