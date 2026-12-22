import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from "@testing-library/svelte";
import { SvelteMap } from "svelte/reactivity";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
    formAnnotations,
    formSchemas,
    formSchemasByName,
} from "$lib/data/stores.svelte";
import { entry, expectNoAxeViolations, NO_URL } from "$lib/workspace/testUtils";
import { Workspace } from "$lib/workspace/workspace.svelte";
import { createFormAnnotation } from "$lib/data";
import type { FormAnnotationGET } from "../../types/openapi_types";
import FormsPanel from "./FormsPanel.svelte";
import { formWindow } from "./formWindow.svelte";

vi.mock("$lib/data", async (original) => ({
    ...(await original<typeof import("$lib/data")>()),
    createFormAnnotation: vi.fn(),
    deleteFormAnnotation: vi.fn(async (id: number) => {
        formAnnotations.delete(id);
    }),
}));

const ME = 5;
const SET = 77;
const QUALITY = {
    id: 1,
    name: "Image quality grading",
    entity_type: "ImageInstance",
    schema: {
        type: "object",
        required: ["quality"],
        properties: { quality: { type: "string" } },
    },
};
const NOTES = { ...QUALITY, id: 2, name: "Lesion notes" };

function image(id: string, laterality: "L" | "R", patientId = 1) {
    return {
        image_id: id,
        instance: {
            id,
            patient: { id: patientId, identifier: `P-000${patientId}` },
            study: { id: 10, date: "2024-05-02" },
            laterality,
            modality: "OCT",
            etdrs_field: null,
            device: { manufacturer: "Heidelberg", model: "Spectralis" },
        },
    };
}

function form(id: number, over: Partial<FormAnnotationGET> = {}) {
    return {
        id,
        form_schema_id: 1,
        patient_id: 1,
        study_id: 10,
        image_id: "img-a",
        laterality: "R",
        sub_task_id: SET,
        form_data: { quality: "good" },
        creator: { id: ME, name: "Me" },
        date_inserted: `2026-05-0${id % 10}T10:00:00`,
        annotation_type: "grader_form",
        ...over,
    } as FormAnnotationGET;
}

function renderGrading(
    config: unknown = { form_schema_name: QUALITY.name },
    // The patients of img-a and img-b.
    patients: [number, number] = [1, 1],
    onshown = () => {},
) {
    const ws = new Workspace();
    ws.hydrate([entry("img-a"), entry("img-b", { eyeRank: 1 })], {
        ...NO_URL,
        layout: "1x2",
    });
    const images = new SvelteMap([
        ["img-a", image("img-a", "R", patients[0])],
        ["img-b", image("img-b", "L", patients[1])],
    ]);
    render(FormsPanel, {
        props: { onshown },
        context: new Map<string, unknown>([
            ["workspace", ws],
            ["viewerWindowContext", { images }],
            [
                "taskContext",
                {
                    task: { id: 7, num_tasks: 10, task_definition: { config } },
                    subTask: { id: SET, comments: "" },
                    subTaskIndex: 0,
                },
            ],
            [
                "globalContext",
                {
                    user: { id: ME },
                    canEdit: (a: FormAnnotationGET) => a.creator.id === ME,
                },
            ],
        ]),
    });
    return ws;
}

const COLLEAGUE = {
    id: 8,
    name: "J. de Vries",
} as FormAnnotationGET["creator"];
const otherForms = () => screen.getByRole("button", { name: /^Other forms/ });
const notes = () =>
    screen.queryAllByRole("button", { name: /^Lesion notes, / });

/** The server makes each new form mine, in this set. */
function createStores(id: number) {
    vi.mocked(createFormAnnotation).mockImplementation(async (payload) => {
        const created = form(id, { ...payload, form_data: {} });
        formAnnotations.set(id, created);
        return created;
    });
}

/** Picks the form in Add form's Dropdown and presses Add form. */
async function addForm(name: string) {
    await fireEvent.keyDown(screen.getByRole("button", { name: /^Form/ }), {
        key: "ArrowDown",
    });
    await fireEvent.pointerUp(await screen.findByRole("option", { name }));
    await fireEvent.click(screen.getByRole("button", { name: "Add form" }));
}

function renderView() {
    const ws = new Workspace();
    ws.hydrate([entry("img-a"), entry("img-b", { eyeRank: 1 })], NO_URL);
    const images = new SvelteMap([
        ["img-a", image("img-a", "R", 1)],
        ["img-b", image("img-b", "L", 2)],
    ]);
    return render(FormsPanel, {
        context: new Map<string, unknown>([
            ["workspace", ws],
            ["viewerWindowContext", { images }],
            [
                "globalContext",
                {
                    user: { id: ME },
                    canEdit: (a: FormAnnotationGET) => a.creator.id === ME,
                },
            ],
        ]),
    });
}

beforeEach(() => {
    formWindow.dismissBlocked();
    vi.spyOn(window, "open").mockReturnValue(null);
    formSchemas.clear();
    formSchemasByName.clear();
    formAnnotations.clear();
    for (const s of [QUALITY, NOTES]) {
        formSchemas.set(s.id, s as never);
        formSchemasByName.set(s.name, s as never);
    }
});

describe("FormsPanel in a task (Grading)", () => {
    it("counts only complete forms, not every row with a form", () => {
        formAnnotations.set(9101, form(9101));
        formAnnotations.set(
            9102,
            form(9102, { image_id: "img-b", laterality: "L", form_data: {} }),
        );
        renderGrading();
        // "Graded" (any form) would read 2 of 2.
        expect(screen.getByText("1 of 2 complete")).toBeInTheDocument();
        expect(
            screen.getByRole("button", {
                name: "OS · OCT · 2024-05-02, not complete",
            }),
        ).toBeInTheDocument();
    });

    it("a task naming a form that doesn't exist says so instead of the rows", () => {
        renderGrading({ form_schema_name: "Retired form" });
        expect(
            screen.getByText(`This task's form "Retired form" wasn't found`),
        ).toBeInTheDocument();
        expect(screen.queryByText(/of 2 complete/)).toBeNull();
    });

    it("someone else's form can be copied, not deleted", async () => {
        formAnnotations.set(
            9101,
            form(9101, {
                form_schema_id: 2,
                creator: COLLEAGUE,
            }),
        );
        renderGrading();
        await fireEvent.click(otherForms());
        const row = screen
            .getByRole("button", { name: /^Lesion notes, / })
            .closest<HTMLElement>("[data-layer-row]")!;
        expect(
            within(row).getByRole("button", { name: "Copy" }),
        ).toBeInTheDocument();
        expect(
            within(row).queryByRole("button", { name: "Delete form" }),
        ).toBeNull();
    });

    it("after deleting the middle of three forms, focus is on the next row", async () => {
        formAnnotations.set(9103, form(9103, { form_schema_id: 2 }));
        formAnnotations.set(9102, form(9102, { form_schema_id: 2 }));
        formAnnotations.set(9101, form(9101, { form_schema_id: 2 }));
        renderGrading();
        const rows = screen.getAllByRole("button", { name: /^Lesion notes, / });
        const middle = rows[1].closest<HTMLElement>("[data-layer-row]")!;
        await fireEvent.click(
            within(middle).getByRole("button", { name: "Delete form" }),
        );
        await fireEvent.click(screen.getByRole("button", { name: "Delete" }));
        await waitFor(() => expect(document.activeElement).toBe(rows[2]), {
            timeout: 3000,
        });
    });

    it("after deleting a group's only form, the group goes and focus is on Other forms", async () => {
        formAnnotations.set(9101, form(9101, { form_schema_id: 2 }));
        renderGrading();
        await fireEvent.click(
            screen.getByRole("button", { name: "Delete form" }),
        );
        await fireEvent.click(screen.getByRole("button", { name: "Delete" }));
        await waitFor(() => expect(document.activeElement).toBe(otherForms()), {
            timeout: 3000,
        });
    });
});

describe("Grading's order", () => {
    it("starts with the task form, a heading that can't be folded over the form's whole name, then Other forms; passes axe", async () => {
        formAnnotations.set(9101, form(9101));
        formAnnotations.set(9102, form(9102, { form_schema_id: 2 }));
        renderGrading();
        const headings = screen.getAllByRole("heading", { level: 3 });
        expect(
            headings.map((h) => h.textContent?.replace(/\s+/g, " ").trim()),
        ).toEqual(["Task form 1 of 2 complete", "Other forms 1"]);
        expect(within(headings[0]).queryByRole("button")).toBeNull();
        const block = document.querySelector<HTMLElement>(
            "[data-layer-section=task-form]",
        )!;
        expect(within(block).getByText("Image quality grading")).toBeVisible();
        await expectNoAxeViolations(
            document.querySelector("[data-forms-panel]")!,
        );
    });
});

describe("Other forms' fold", () => {
    const theirs = form(9101, { form_schema_id: 2, creator: COLLEAGUE });
    const mine = form(9102, { form_schema_id: 2 });
    const mineElsewhere = form(9103, { form_schema_id: 2, sub_task_id: 78 });

    it.each([
        ["a colleague's form it starts folded", undefined, [theirs], "false"],
        [
            "my form from another set it starts folded",
            undefined,
            [mineElsewhere],
            "false",
        ],
        [
            "a form I made in this set it starts open",
            undefined,
            [theirs, mine],
            "true",
        ],
        [
            "a colleague's form, in a task that names no form, it starts folded",
            {},
            [theirs],
            "false",
        ],
        [
            "a form I made, in a task that names no form, it starts open",
            {},
            [mine],
            "true",
        ],
    ])("with %s", (_, config, forms, open) => {
        for (const f of forms) formAnnotations.set(f.id, f);
        renderGrading(config);
        expect(otherForms()).toHaveAttribute("aria-expanded", open);
    });

    it("opens once a form of mine has loaded, and after I fold it stays folded", async () => {
        formAnnotations.set(theirs.id, theirs);
        renderGrading();
        expect(notes()).toHaveLength(0);
        formAnnotations.set(mine.id, mine);
        await waitFor(() => expect(notes()).toHaveLength(2));
        await fireEvent.click(otherForms());
        formAnnotations.set(9104, form(9104, { form_schema_id: 2 }));
        await waitFor(() => expect(otherForms()).toHaveTextContent("3"));
        expect(notes()).toHaveLength(0);
    });

    it("Grade opens nothing in it; Add form opens it, the patient and the group", async () => {
        formAnnotations.set(theirs.id, theirs);
        formAnnotations.set(mine.id, mine);
        renderGrading(undefined, [1, 2]);
        const other = document.querySelector<HTMLElement>(
            "[data-layer-section=other-forms]",
        )!;
        const inOther = (name: RegExp) =>
            within(other).getByRole("button", { name });
        await fireEvent.click(inOther(/^OD · OCT · 2024-05-02/));
        await fireEvent.click(inOther(/^P-0001/));
        await fireEvent.click(otherForms());

        createStores(9201);
        await fireEvent.click(
            screen.getByRole("button", {
                name: "OD · OCT · 2024-05-02, not graded, grade",
            }),
        );
        await screen.findByRole("button", {
            name: "OD · OCT · 2024-05-02, not complete",
        });
        await waitFor(() =>
            expect(screen.getByRole("status")).toHaveTextContent(/^Added/),
        );
        expect(otherForms()).toHaveAttribute("aria-expanded", "false");
        await fireEvent.click(otherForms());
        expect(inOther(/^P-0001/)).toHaveAttribute("aria-expanded", "false");
        await fireEvent.click(otherForms());

        createStores(9202);
        await addForm("Lesion notes");
        await waitFor(() => expect(notes()).toHaveLength(3));
    });
});

describe("a form shown in its window", () => {
    const row = (name: RegExp) => screen.findByRole("button", { name });

    it("is told for a row and for Grade", async () => {
        vi.mocked(window.open).mockReturnValue({
            closed: false,
            document: document.implementation.createHTMLDocument(""),
            focus: vi.fn(),
            addEventListener: vi.fn(),
        } as never);
        createStores(9201);
        const shown = vi.fn();
        renderGrading(undefined, undefined, shown);
        await fireEvent.click(await row(/^OD .*not graded, grade$/));
        await waitFor(() => expect(shown).toHaveBeenCalledTimes(1));
        await fireEvent.click(await row(/^OD .*not complete/));
        expect(shown).toHaveBeenCalledTimes(2);
        formWindow.release();
    });

    it("isn't when the window was blocked or the form couldn't be made", async () => {
        const shown = vi.fn();
        renderGrading(undefined, undefined, shown);
        createStores(9201);
        await fireEvent.click(await row(/^OD .*not graded, grade$/));
        await fireEvent.click(await row(/^OD .*not complete$/));
        expect(screen.getByText("Form window blocked")).toBeInTheDocument();

        vi.mocked(createFormAnnotation).mockRejectedValue(new Error("offline"));
        await fireEvent.click(await row(/^OS .*not graded, grade$/));
        expect(await screen.findByText(/^Couldn't add/)).toBeInTheDocument();
        expect(shown).not.toHaveBeenCalled();
    });
});

describe("Add form's line", () => {
    it("names the selected viewport, and in the registration view the one picked there", async () => {
        const ws = renderGrading();
        ws.select(1);
        expect(
            await screen.findByText("For OS · OCT · 2024-05-02 (viewport 2)"),
        ).toBeInTheDocument();
        ws.openRegistrationView(null, "img-a", "img-b");
        expect(
            await screen.findByText("For OD · OCT · 2024-05-02 (Fixed)"),
        ).toBeInTheDocument();
    });
});

describe("FormsPanel in a task with two patients", () => {
    function setup() {
        formAnnotations.set(9101, form(9101));
        formAnnotations.set(
            9102,
            form(9102, {
                image_id: "img-b",
                laterality: "L",
                patient_id: 2,
                form_data: {},
            }),
        );
        formAnnotations.set(
            9103,
            form(9103, {
                form_schema_id: 2,
                patient_id: 2,
                image_id: "img-b",
                laterality: "L",
                creator: COLLEAGUE,
            }),
        );
        renderGrading(undefined, [1, 2]);
    }
    it("puts the task rows and the Other forms groups under a heading per patient, with its own count", async () => {
        setup();
        await fireEvent.click(otherForms());
        const task = document.querySelector("[data-layer-section=task-form]")!;
        const taskHeadings = within(task as HTMLElement)
            .getAllByRole("heading", { level: 4 })
            .map((h) => h.textContent?.replace(/\s+/g, " ").trim());
        expect(taskHeadings).toEqual([
            "P-0001 1 of 1 complete",
            "P-0002 0 of 1 complete",
        ]);
        // The block's own count stays set-wide.
        expect(screen.getByText("1 of 2 complete")).toBeInTheDocument();
        const other = document.querySelector(
            "[data-layer-section=other-forms]",
        )!;
        expect(
            within(other as HTMLElement)
                .getAllByRole("heading", { level: 4 })
                .map((h) => h.textContent?.trim()),
        ).toEqual(["P-0002"]);
        expect(
            within(other as HTMLElement)
                .getAllByRole("heading", { level: 5 })
                .map((h) => h.textContent?.replace(/\s+/g, " ").trim()),
        ).toEqual(["OS · OCT · 2024-05-02 1"]);
    });

    it("a patient heading folds its rows", async () => {
        setup();
        const task = document.querySelector("[data-layer-section=task-form]")!;
        const heading = within(task as HTMLElement).getByRole("button", {
            name: /^P-0002/,
        });
        await fireEvent.click(heading);
        expect(
            within(task as HTMLElement).queryByRole("button", {
                name: /^OS · OCT · 2024-05-02, /,
            }),
        ).toBeNull();
        await fireEvent.click(heading);
        expect(
            within(task as HTMLElement).getByRole("button", {
                name: /^OS · OCT · 2024-05-02, /,
            }),
        ).toBeInTheDocument();
    });

    it("after deleting a patient's only task form, focus is on that patient's heading", async () => {
        setup();
        const task = document.querySelector("[data-layer-section=task-form]")!;
        const deletes = within(task as HTMLElement).getAllByRole("button", {
            name: "Delete form",
        });
        await fireEvent.click(deletes[1]);
        await fireEvent.click(screen.getByRole("button", { name: "Delete" }));
        await waitFor(
            () =>
                expect(document.activeElement).toBe(
                    within(task as HTMLElement).getByRole("button", {
                        name: /^P-0002/,
                    }),
                ),
            { timeout: 3000 },
        );
    });

    it("Grade announces the patient with the target", async () => {
        vi.mocked(createFormAnnotation).mockResolvedValue(form(9200));
        renderGrading(undefined, [1, 2]);
        await fireEvent.click(
            screen.getByRole("button", {
                name: "OS · OCT · 2024-05-02, not graded, grade",
            }),
        );
        await waitFor(() =>
            expect(screen.getByRole("status")).toHaveTextContent(
                "Added Image quality grading for P-0002 · OS · OCT · 2024-05-02",
            ),
        );
    });

    it("with one patient the task rows sit directly in the block", () => {
        formAnnotations.set(9101, form(9101));
        renderGrading();
        const task = document.querySelector("[data-layer-section=task-form]")!;
        expect(
            within(task as HTMLElement).queryAllByRole("heading", { level: 4 }),
        ).toEqual([]);
    });
});

describe("FormsPanel on /view", () => {
    it("with several patients and no forms, says there are none", () => {
        renderView();
        expect(
            screen.getByText("No forms for these images yet."),
        ).toBeInTheDocument();
    });
});
