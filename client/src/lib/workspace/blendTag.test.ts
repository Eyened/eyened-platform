import {
    cleanup,
    fireEvent,
    render,
    screen,
    waitFor,
} from "@testing-library/svelte";
import { createRawSnippet, tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BUILTIN_VIEWER_FORM_SCHEMA_NAMES } from "$lib/config/builtinFormSchemas";
import { formAnnotations, formSchemasByName } from "$lib/data/stores.svelte";
import { fakeImage, layersContexts } from "$lib/layers/testContexts";
import { workspaceContext, workspaceWith } from "./testUtils";

// Every image of the eye is registered to every other.
vi.mock("$lib/registration/glslPathBetween", () => ({
    glslPathBetween: (_r: unknown, _from: string, to: string) => `map-${to}`,
}));

const { default: ViewportGrid } = await import("./ViewportGrid.svelte");
const { ViewportBlend } = await import("$lib/layers/viewportBlend.svelte");

const SCHEMA = BUILTIN_VIEWER_FORM_SCHEMA_NAMES.POINTSET_REGISTRATION;
const tri = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 0, y: 10 },
];
const viewer = createRawSnippet((id: () => string) => ({
    render: () => `<div data-testid="${id()}"></div>`,
}));

afterEach(() => {
    cleanup();
    formAnnotations.clear();
    formSchemasByName.clear();
});

/** Registration 12 with this many pairs between the CF in viewport 1 and the FAF. */
function register(pairs: number) {
    formAnnotations.set(12, {
        id: 12,
        form_schema_id: 4,
        form_data: { img01: tri.slice(0, pairs), img02: tri.slice(0, pairs) },
    } as never);
}

/** Viewport 1 shows a CF, with a FAF and an older CF of the same eye open; no blend yet. */
async function stage() {
    formSchemasByName.set(SCHEMA, { id: 4, name: SCHEMA } as never);
    register(3);
    const ws = workspaceWith(3);
    const ctx = layersContexts("img01", {
        images: [
            fakeImage("img02"),
            fakeImage("img03", {
                modality: "ColorFundus",
                date: "2020-06-03",
            }),
        ],
    });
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
        layers: { ...ctx, blend } as never,
    });
    render(ViewportGrid, {
        props: {
            viewer,
            titleFor: () => ({
                eye: "OD",
                modality: "CF F2",
                patient: "0004172981",
                date: "2022-05-10",
                demographicsText: "female, 72 years",
            }),
            onchooseimage: vi.fn(),
        },
        context: workspaceContext(ws),
    });
    return { blend };
}

const viewport = () => screen.getByRole("group", { name: /^Viewport 1: / });
const title = () => viewport().querySelector<HTMLElement>(".title-text")!;
const tag = () => title().querySelector<HTMLElement>("[data-slot=tag]");

describe("the title's blend tag", () => {
    it("names the other image after the modality, in teal, only while the viewport has a blend", async () => {
        const { blend } = await stage();
        expect(tag()).toBeNull();
        blend.setMode("overlay");
        await tick();
        expect(tag()).toHaveTextContent(/^\+ FAF$/);
        expect(tag()).toHaveClass("bg-tag-background-teal");
        expect(tag()!.querySelector("svg")).toBeNull();
        expect(title().textContent!.replace(/\s+/g, " ")).toMatch(
            /OD · CF F2 ?\+ FAF ?· ?0004172981/,
        );
        blend.setMode("off");
        await tick();
        expect(tag()).toBeNull();
    });

    it.each([
        ["hidden", 3, true, "Overlay with FAF · 2024-03-12, hidden"],
        [
            "unable to draw",
            2,
            false,
            "Overlay with FAF · 2024-03-12, can't draw",
        ],
        [
            "hidden and unable to draw",
            2,
            true,
            "Overlay with FAF · 2024-03-12, hidden",
        ],
    ])(
        "is gray with an icon while the blend is %s, and the viewport's description says so",
        async (_state, pairs, hidden, text) => {
            const { blend } = await stage();
            blend.setMode("overlay");
            await tick();
            expect(viewport()).toHaveAccessibleDescription(
                "female, 72 years Overlay with FAF · 2024-03-12",
            );
            register(pairs);
            blend.hidden = hidden;
            await tick();
            expect(tag()).toHaveTextContent("+ FAF");
            expect(tag()).toHaveClass("bg-tag-background-gray");
            expect(tag()!.querySelector("svg")).toHaveAttribute(
                "aria-hidden",
                "true",
            );
            // Only the warning is yellow.
            expect(tag()!.className.includes("text-support-warning")).toBe(
                !hidden,
            );
            expect(viewport()).toHaveAccessibleDescription(
                `female, 72 years ${text}`,
            );
        },
    );

    it("puts the mode and the other image's full name in the title's tooltip, not in the viewport's name", async () => {
        const { blend } = await stage();
        blend.setMode("checker");
        await tick();
        expect(viewport()).toHaveAccessibleName(
            "Viewport 1: OD · CF F2 · 0004172981 · 2022-05-10",
        );
        await fireEvent.pointerMove(title());
        await waitFor(() =>
            expect(
                document.querySelector("[data-slot=tooltip-content]"),
            ).toHaveTextContent(
                /^OD · CF F2 · 0004172981 · 2022-05-10 ?Checker with FAF · 2024-03-12$/,
            ),
        );
    });

    it("reads Series, and stays the same while the grader walks", async () => {
        const { blend } = await stage();
        blend.setMode("series");
        await tick();
        expect(tag()).toHaveTextContent(/^\+ Series$/);
        expect(viewport()).toHaveAccessibleDescription(/Series · 2 images$/);
        const before = title().textContent;
        const shown = blend.showing;
        blend.step(-1);
        await tick();
        expect(blend.showing).not.toBe(shown);
        expect(title().textContent).toBe(before);
    });
});
