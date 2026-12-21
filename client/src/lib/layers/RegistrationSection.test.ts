import {
    cleanup,
    fireEvent,
    render,
    screen,
    within,
} from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BUILTIN_VIEWER_FORM_SCHEMA_NAMES } from "$lib/config/builtinFormSchemas";
import { formAnnotations, formSchemasByName } from "$lib/data/stores.svelte";
import { saveTracker } from "$lib/saving/saveTracker.svelte";
import { saveRegistration } from "$lib/viewer-window/panelRegistration/bindRegistrationPointTool";
import { expectNoAxeViolations } from "$lib/workspace/testUtils";
import { fakeImage, layersContexts, ME, reg } from "./testContexts";

vi.mock("$lib/data/api", async (original) => ({
    ...(await original<typeof import("$lib/data/api")>()),
    deleteFormAnnotation: vi.fn(async (id: number) => {
        formAnnotations.delete(id);
    }),
}));
vi.mock("$lib/data/helpers", async (original) => ({
    ...(await original<typeof import("$lib/data/helpers")>()),
    putFormAnnotationValue: vi.fn(async () => {}),
}));

const { putFormAnnotationValue } = await import("$lib/data/helpers");
const put = vi.mocked(putFormAnnotationValue);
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

    it("Delete drops the registration's failed save, as Retry can't reach a deleted one", async () => {
        reg(13, ME, { "inst-1": [pt] });
        renderSection();
        put.mockRejectedValueOnce(new Error("offline"));
        const saver = saveRegistration(13, "inst-1", { "inst-1": [pt, pt] })!;
        await vi.waitFor(() => expect(saver.failed).toBe(true));
        await fireEvent.click(screen.getByRole("button", { name: "Delete" }));
        const dialog = await screen.findByRole("dialog");
        await fireEvent.click(
            within(dialog).getByRole("button", { name: "Delete" }),
        );
        await within(dialog).findByText("Deleted");
        expect(saveTracker.firstUnsaved()).toBeUndefined();
        expect(put).toHaveBeenCalledOnce();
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

    it("with no other loaded 2D image of the eye, the hint says to open one", () => {
        renderSection("inst-1", {
            images: [fakeImage("inst-9", { laterality: "L" })],
        });
        expect(
            screen.getByText("Open another image of this eye to add one."),
        ).toBeInTheDocument();
    });
});
