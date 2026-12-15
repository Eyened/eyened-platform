import { fireEvent, render, screen, within } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { instances, studies } from "$lib/data/stores.svelte";
import { expectNoAxeViolations } from "$lib/workspace/testUtils";
import type { ImageGET, StudyGET } from "../../types/openapi_types";

vi.mock("$app/navigation", () => ({ goto: vi.fn(), afterNavigate: vi.fn() }));
vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("$app/state", () => ({
    page: { url: new URL("http://localhost/") },
}));
vi.mock("$lib/extensions", () => ({
    default: {
        browser: { study: { list_forms: [], additional_data_sources: [] } },
    },
}));
vi.mock("$lib/data", async (importOriginal) => ({
    ...(await importOriginal<typeof import("$lib/data")>()),
    fetchFormAnnotations: vi.fn(async () => []),
}));
vi.mock("$lib/data/api", async (importOriginal) => {
    const signature = [
        {
            name: "Patient Identifier",
            values: "string",
            type: "default",
            nullable: false,
            multi: true,
        },
    ];
    return {
        ...(await importOriginal<typeof import("$lib/data/api")>()),
        getInstancesSignature: vi.fn(async () => signature),
        getStudiesSignature: vi.fn(async () => signature),
        searchStudies: vi.fn(async () => ({
            result_ids: [42],
            count: 1,
            studies: [],
            instances: [],
        })),
    };
});

const { default: BrowserPicker } = await import("./BrowserPicker.svelte");

/** The picker over one study with the images a, b and c. */
function renderPicker(props: Record<string, unknown>) {
    const onConfirm = vi.fn(() => new Promise<void>(() => {}));
    render(BrowserPicker, {
        props: {
            open: true,
            onConfirm,
            errorTitle: "Failed",
            initialConditions: [
                {
                    type: "default",
                    variable: "Patient Identifier",
                    operator: "IN",
                    value: ["P1"],
                },
            ],
            ...props,
        },
        context: new Map([
            ["globalContext", { makeStudiesBrowserURL: () => "/studies" }],
        ]),
    });
    return onConfirm;
}
const tile = (id: string) =>
    screen.findByRole("checkbox", { name: new RegExp(`CFI ${id}`) });

beforeEach(() => {
    for (const id of ["a", "b", "c"])
        instances.set(id, {
            id,
            modality: "ColorFundus",
            laterality: "R",
            tags: [],
        } as unknown as ImageGET);
    studies.set(42, {
        id: 42,
        date: "2020-01-01",
        patient: { id: 1, identifier: "P1", sex: "M" },
        project: { name: "Test" },
        series: [{ id: 1, instance_ids: ["a", "b", "c"] }],
        tags: [],
    } as unknown as StudyGET);
});

describe("BrowserPicker", () => {
    it("an open image is ticked, disabled and tagged Open", async () => {
        renderPicker({ openIds: ["a"], primaryButtonText: () => "Add" });
        const open = await tile("a");
        expect(open).toHaveAccessibleName(/Open/);
        expect(await tile("b")).not.toHaveAccessibleName(/Open/);
        expect(open).toHaveAttribute("aria-disabled", "true");
        expect(open).toBeChecked();
        expect(within(open.parentElement!).getByText("Open")).toBeVisible();
        await expectNoAxeViolations(open.parentElement!);
    });

    it("the button counts and sends only the new images, and waits for the first", async () => {
        const onConfirm = renderPicker({
            openIds: ["a"],
            primaryButtonText: (n: number) => `Add ${n}`,
        });
        const none = screen.getByRole("button", { name: "Add 0" });
        expect(none).toHaveAttribute("aria-disabled", "true");
        await fireEvent.click(await tile("a"));
        expect(none).toHaveAccessibleName("Add 0");
        await fireEvent.click(await tile("b"));
        expect(
            screen.getByRole("button", { name: "Add 1" }),
        ).not.toHaveAttribute("aria-disabled");
        await fireEvent.click(await tile("c"));
        await fireEvent.click(screen.getByRole("button", { name: "Add 2" }));
        expect(onConfirm).toHaveBeenCalledWith(["b", "c"]);
    });
});
