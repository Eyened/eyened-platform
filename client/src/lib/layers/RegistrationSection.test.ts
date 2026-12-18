import {
    cleanup,
    fireEvent,
    render,
    screen,
    within,
} from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BUILTIN_VIEWER_FORM_SCHEMA_NAMES } from "$lib/config/builtinFormSchemas";
import { formAnnotations, formSchemasByName } from "$lib/data/stores.svelte";
import { expectNoAxeViolations } from "$lib/workspace/testUtils";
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
    it("lists this eye's registrations under Registrations · OD in id order, colleagues' too, each with a closed eye and Delete on your own, and passes axe", async () => {
        reg(12, 9, { "inst-1": [pt] });
        reg(11, ME, {}, { image_id: "inst-1" });
        reg(14, ME, { "inst-2": [pt] });
        const { container } = renderSection();
        expect(
            screen.getByRole("button", { name: /^Registrations · OD/ }),
        ).toBeInTheDocument();
        const rows = screen.getAllByRole("group", { name: /^Registration/ });
        expect(rows.map((r) => r.getAttribute("aria-label"))).toEqual([
            "Registration [11]",
            "Registration [12]",
        ]);
        expect(within(rows[0]!).getByText("0 points")).toBeInTheDocument();
        expect(
            within(rows[1]!).getByText("Grader 9 · read only"),
        ).toBeInTheDocument();
        for (const row of rows)
            expect(
                within(row).getByRole("button", { name: "Show" }),
            ).toBeInTheDocument();
        expect(
            within(rows[0]!).getByRole("button", { name: "Delete" }),
        ).toBeInTheDocument();
        expect(
            within(rows[1]!).queryByRole("button", { name: "Delete" }),
        ).toBeNull();
        await expectNoAxeViolations(container);
    });

    it("each row's eye shows its points on this viewport alone, independent of the other rows, and a row click only selects", async () => {
        reg(12, 9, { "inst-1": [pt] });
        reg(13, ME, { "inst-1": [pt] });
        const { selection, mainViewerContext } = renderSection();
        const eye = (id: number, name: string) =>
            within(
                screen.getByRole("group", { name: `Registration [${id}]` }),
            ).getByRole("button", { name });
        await fireEvent.click(eye(12, "Show"));
        await fireEvent.click(eye(13, "Show"));
        expect([...mainViewerContext.shownPointsets]).toEqual([12, 13]);
        await fireEvent.click(eye(12, "Hide"));
        expect([...mainViewerContext.shownPointsets]).toEqual([13]);
        expect(eye(13, "Hide")).toBeInTheDocument();
        await fireEvent.click(
            screen.getByRole("button", { name: "Registration [12]" }),
        );
        expect(selection.pointsetId()).toBe(12);
        expect([...mainViewerContext.shownPointsets]).toEqual([13]);
    });

    it("Delete on a row opens the danger dialog", async () => {
        reg(13, ME, { "inst-1": [pt] });
        renderSection();
        await fireEvent.click(screen.getByRole("button", { name: "Delete" }));
        expect(
            await screen.findByRole("heading", { name: "Delete registration" }),
        ).toBeInTheDocument();
    });

    it("New creates on this image, selects it with its eye open here and arms R; a failed New says so and arms nothing", async () => {
        vi.mocked(createFormAnnotation).mockImplementationOnce(async (body) => {
            return reg(
                20,
                ME,
                {},
                { image_id: (body as { image_id: string }).image_id },
            );
        });
        const { workspace, selection, mainViewerContext } = renderSection();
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
        expect(selection.pointsetId()).toBe(20);
        expect(mainViewerContext.shownPointsets.has(20)).toBe(true);
        expect(workspace.arm).toHaveBeenCalledWith("registration");
        await tick();
        expect(
            within(
                screen.getByRole("group", { name: "Registration [20]" }),
            ).getByRole("button", { name: "Hide" }),
        ).toBeInTheDocument();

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

    it("with none, the hint names R, and hides while R is armed", () => {
        renderSection();
        expect(
            screen.getByText("Use Registration (R) to add one."),
        ).toBeInTheDocument();
        cleanup();
        const ctx = layersContexts("inst-1", { images: [fakeImage("inst-2")] });
        Object.assign(ctx.workspace, {
            isArmed: (id: string) => id === "registration",
        });
        render(RegistrationSection, {
            props: { open: true, ontoggle: vi.fn() },
            context: ctx.context,
        });
        expect(screen.queryByText(/to add one/)).toBeNull();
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
