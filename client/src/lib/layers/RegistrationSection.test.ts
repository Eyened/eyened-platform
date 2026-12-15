import {
    cleanup,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BUILTIN_VIEWER_FORM_SCHEMA_NAMES } from "$lib/config/builtinFormSchemas";
import { formAnnotations, formSchemasByName } from "$lib/data/stores.svelte";
import { expectNoAxeViolations } from "$lib/workspace/testUtils";
import { eyeKey } from "./pointsets";
import { fakeImage, layersContexts, ME, reg } from "./testContexts";

vi.mock("$lib/data/api", async (original) => ({
    ...(await original<typeof import("$lib/data/api")>()),
    createFormAnnotation: vi.fn(),
}));

const { createFormAnnotation } = await import("$lib/data/api");
const { default: RegistrationSection } = await import(
    "./RegistrationSection.svelte"
);

const SCHEMA_NAME = BUILTIN_VIEWER_FORM_SCHEMA_NAMES.POINTSET_REGISTRATION;
const EYE = eyeKey({ patient: { id: 1 }, laterality: "R" });
const pt = { x: 1, y: 2 };

afterEach(() => {
    cleanup();
    formAnnotations.clear();
    formSchemasByName.delete(SCHEMA_NAME);
});

function renderSection(
    instanceId = "inst-1",
    over: Parameters<typeof layersContexts>[1] = {},
) {
    formSchemasByName.set(SCHEMA_NAME, { id: 4, name: SCHEMA_NAME } as never);
    const ctx = layersContexts(instanceId, {
        images: [fakeImage("inst-2")],
        ...over,
    });
    const view = render(RegistrationSection, {
        props: { open: true, ontoggle: vi.fn() },
        context: ctx.context,
    });
    return { ...ctx, ...view };
}

describe("RegistrationSection", () => {
    it("lists this eye's registrations in id order, colleagues' too, with your points on this image or the colleague's name, and passes axe", async () => {
        reg(12, 9, { "inst-1": [pt] });
        reg(11, ME, {}, { image_id: "inst-1" });
        reg(14, ME, { "inst-2": [pt] });
        const { container } = renderSection();
        const rows = screen.getAllByRole("group", { name: /^Registration/ });
        expect(rows.map((r) => r.getAttribute("aria-label"))).toEqual([
            "Registration [11]",
            "Registration [12]",
        ]);
        expect(within(rows[0]!).getByText("0 points")).toBeInTheDocument();
        expect(
            within(rows[1]!).getByText("Grader 9 · read only"),
        ).toBeInTheDocument();
        await expectNoAxeViolations(container);
    });

    it("a row selects the pointset here and leaves the eye's registration in use alone", async () => {
        reg(12, 9, { "inst-1": [pt, pt, pt], "inst-2": [pt, pt, null] });
        reg(13, ME, { "inst-1": [pt] });
        const { win, selection } = renderSection();
        win.pointsets.setCurrent(EYE, 13);
        await fireEvent.click(
            screen.getByRole("button", { name: "Registration [12]" }),
        );
        expect(selection.pointsetId()).toBe(12);
        expect(win.pointsets.currentId(EYE)).toBe(13);
        expect(
            within(
                screen.getByRole("group", { name: "Registration [13]" }),
            ).getByText("In use"),
        ).toBeInTheDocument();
        expect(
            screen.getByRole("button", { name: "Registration [12]" }),
        ).toHaveAttribute("aria-pressed", "true");
    });

    it("the registration this viewport shows has an eye: the selected one, else the one in use", async () => {
        reg(12, 9, { "inst-1": [pt] });
        reg(13, ME, { "inst-1": [pt] });
        const { win, selection, mainViewerContext } = renderSection();
        win.pointsets.setCurrent(EYE, 13);
        await tick();
        const eye = (id: number, name: string) =>
            within(
                screen.getByRole("group", { name: `Registration [${id}]` }),
            ).queryByRole("button", { name });
        expect(eye(12, "Hide")).toBeNull();
        await fireEvent.click(eye(13, "Hide")!);
        expect(mainViewerContext.hidden.has(13)).toBe(true);
        expect(eye(13, "Show")).toBeInTheDocument();
        selection.select({ kind: "pointset", id: 12 });
        await tick();
        expect(eye(12, "Hide")).toBeInTheDocument();
        expect(eye(13, "Show")).toBeNull();
    });

    it("New creates on this image, selects it, puts it in use and arms P; a failed New says so and arms nothing", async () => {
        vi.mocked(createFormAnnotation).mockImplementationOnce(async (body) => {
            return reg(
                20,
                ME,
                {},
                { image_id: (body as { image_id: string }).image_id },
            );
        });
        const { win, workspace, selection } = renderSection();
        expect(
            screen.getByText(
                "Use + to add one, then Point (P) on this image and another of this eye.",
            ),
        ).toBeInTheDocument();
        const newButton = () =>
            screen.getByRole("button", { name: "New registration" });
        await fireEvent.click(newButton());
        expect(createFormAnnotation).toHaveBeenLastCalledWith(
            expect.objectContaining({
                form_schema_id: 4,
                image_id: "inst-1",
                patient_id: 1,
            }),
        );
        expect(win.pointsets.currentId(EYE)).toBe(20);
        expect(selection.pointsetId()).toBe(20);
        expect(workspace.arm).toHaveBeenCalledWith("point");

        vi.mocked(createFormAnnotation).mockRejectedValueOnce(
            new Error("offline"),
        );
        workspace.arm.mockClear();
        await fireEvent.click(newButton());
        expect(
            await screen.findByText("Couldn't create a registration"),
        ).toBeInTheDocument();
        expect(workspace.arm).not.toHaveBeenCalled();
    });

    it("New puts the new registration in use even when the eye has one", async () => {
        reg(12, 9, { "inst-1": [pt] });
        vi.mocked(createFormAnnotation).mockImplementationOnce(async () =>
            reg(21, ME, {}, { image_id: "inst-1" }),
        );
        const { win, selection } = renderSection();
        win.pointsets.setCurrent(EYE, 12);
        await fireEvent.click(
            screen.getByRole("button", { name: "New registration" }),
        );
        await waitFor(() => expect(selection.pointsetId()).toBe(21));
        expect(win.pointsets.currentId(EYE)).toBe(21);
    });

    it("offers no New when the eye has no other loaded 2D image", () => {
        renderSection("inst-1", {
            images: [fakeImage("inst-9", { laterality: "L" })],
        });
        expect(
            screen.queryByRole("button", { name: /New registration/ }),
        ).toBeNull();
        expect(
            screen.getByText("Open another image of this eye to add one."),
        ).toBeInTheDocument();
    });
});
