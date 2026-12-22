import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from "@testing-library/svelte";
import { SvelteMap, SvelteSet } from "svelte/reactivity";
import {
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";
import { updateSubTaskComments } from "$lib/data/helpers";
import { subtasks } from "$lib/data/stores.svelte";
import { saveTracker } from "$lib/saving/saveTracker.svelte";
import {
    expectNoAxeViolations,
    mockWidth,
    workspaceWith,
} from "$lib/workspace/testUtils";
import ViewerWindow from "./ViewerWindow.svelte";

vi.mock("$lib/data/helpers", async (original) => ({
    ...(await original<typeof import("$lib/data/helpers")>()),
    updateSubTaskComments: vi.fn(),
}));
vi.mock("cornerstone-wado-image-loader", () => ({
    external: {},
    configure: vi.fn(),
}));
vi.mock("cornerstone-core", () => ({}));
vi.mock("dicom-parser", () => ({}));

const save = vi.mocked(updateSubTaskComments);
const WIDE = { md: true, lg: true, xlg: true };
const NARROW = { md: false, xlg: false };

/** The viewer on set 12 of 240, which nobody holds and which has an open set after it. */
function openSet({
    comments = "",
    canEdit = true,
    config = {},
}: { comments?: string; canEdit?: boolean; config?: object } = {}) {
    const subTask = {
        id: 71,
        task_id: 7,
        task_state: "Busy",
        creator_id: null,
        creator: null,
        comments,
        images: [],
        next_open_index: 12,
        can_edit_status_and_comments: canEdit,
    };
    subtasks.set(71, subTask as never);
    return render(ViewerWindow, {
        props: {
            viewerWindowContext: {
                registration: new Proxy({}, { get: () => () => {} }),
                instanceIds: [],
                images: new SvelteMap(),
                failed: new SvelteSet(),
                twins: new Map(),
            } as never,
        },
        context: new Map<string, unknown>([
            ["workspace", workspaceWith(0)],
            ["globalContext", { user: { id: 1 }, canEdit: () => true }],
            [
                "taskContext",
                {
                    task: {
                        id: 7,
                        num_tasks: 240,
                        task_definition: { config },
                    },
                    subTask,
                    subTaskIndex: 11,
                },
            ],
        ]),
    });
}

const button = () => screen.getByRole("button", { name: /^Comment\b/ });
const field = () =>
    screen.findByRole("textbox", { name: "Comments on set 12" });
/** Presses the button; a real press focuses it too. */
async function press() {
    button().focus();
    await fireEvent.click(button());
}
const box = () => screen.queryByRole("dialog", { name: "Comments on set 12" });

/** Types a comment whose save fails, and closes the box with Esc. */
async function failToSave(text: string) {
    save.mockRejectedValue(new Error("offline"));
    await press();
    const area = await field();
    await waitFor(() => expect(area).toHaveFocus());
    await fireEvent.input(area, { target: { value: text } });
    await fireEvent.blur(area);
    expect(await screen.findByText("Couldn't save")).toBeInTheDocument();
    await fireEvent.keyDown(area, { key: "Escape" });
    await waitFor(() => expect(box()).toBeNull());
}

// jsdom has no `inert` property; Svelte sets it as a property.
beforeAll(() => {
    if ("inert" in HTMLElement.prototype) return;
    Object.defineProperty(HTMLElement.prototype, "inert", {
        configurable: true,
        get() {
            return this.hasAttribute("inert");
        },
        set(on: boolean) {
            this.toggleAttribute("inert", on);
        },
    });
});
beforeEach(() => {
    localStorage.clear();
    save.mockReset().mockResolvedValue({} as never);
    vi.spyOn(console, "error").mockImplementation(() => {});
    // jsdom has no layout; opening a popover looks for a control that has a box.
    vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([
        new DOMRect(0, 0, 10, 10),
    ] as never);
});
afterEach(() => {
    // The tracker is page-wide; a comment that failed would leak into the next test.
    saveTracker.savers = [];
    saveTracker.edited = false;
    subtasks.clear();
    vi.restoreAllMocks();
});

it("says in its name whether the set has a comment, also once one is typed", async () => {
    mockWidth(WIDE);
    openSet();
    expect(button()).toHaveAccessibleName("Comment");
    expect(button()).toHaveTextContent("Comment");
    await press();
    await fireEvent.input(await field(), { target: { value: "Blurry OS" } });
    expect(button()).toHaveAccessibleName("Comment, has a comment");
});

it("sits just before Mark ready and next, and below 82rem is its icon alone", () => {
    mockWidth({ md: true, lg: true, xlg: false });
    openSet({ comments: "Blurry OS" });
    const names = within(screen.getByRole("banner"))
        .getAllByRole("button")
        .map((el) => el.getAttribute("aria-label") ?? el.textContent!.trim());
    expect(names[names.indexOf("Mark ready and next") - 1]).toBe(
        "Comment, has a comment",
    );
    expect(button()).toHaveTextContent("");
});

it("opening moves focus into the text; Esc closes it and focus is back on the button", async () => {
    mockWidth(WIDE);
    openSet({ comments: "Blurry OS" });
    await press();
    const area = await field();
    await waitFor(() => expect(area).toHaveFocus());
    expect(area).toHaveValue("Blurry OS");
    await expectNoAxeViolations(box()!);
    await fireEvent.keyDown(area, { key: "Escape" });
    await waitFor(() => expect(box()).toBeNull());
    await waitFor(() => expect(button()).toHaveFocus());
});

it("a comment that failed to save is still there on reopening, with Couldn't save and Retry", async () => {
    mockWidth(WIDE);
    openSet({ comments: "Blurry" });
    await failToSave("Blurry OS");
    await press();
    const area = await field();
    expect(area).toHaveValue("Blurry OS");
    expect(screen.getByText("Couldn't save")).toBeInTheDocument();

    save.mockResolvedValue({} as never);
    await fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.queryByText("Couldn't save")).toBeNull());
    expect(save).toHaveBeenLastCalledWith(71, "Blurry OS");
    await waitFor(() => expect(area).toHaveFocus());
});

it("Comments couldn't save in the header opens the box with focus in the text", async () => {
    mockWidth(WIDE);
    openSet();
    await failToSave("Blurry OS");
    const failure = screen.getByRole("button", {
        name: "Comments couldn't save",
    });
    failure.focus();
    await fireEvent.click(failure);
    const area = await field();
    await waitFor(() => expect(area).toHaveFocus());
    expect(area).toHaveValue("Blurry OS");
    await fireEvent.keyDown(area, { key: "Escape" });
    await waitFor(() => expect(button()).toHaveFocus());
});

it("Stay in Leave set 12 without saving opens the box with focus in the text", async () => {
    mockWidth(WIDE);
    openSet();
    await failToSave("Blurry OS");
    await fireEvent.click(screen.getByRole("button", { name: "Next set" }));
    await fireEvent.click(
        await screen.findByRole("button", { name: "Stay in set 12" }),
    );
    const area = await field();
    await waitFor(() => expect(area).toHaveFocus());
});

it("when I may not change the comment it can still be read, also with no move beside it", async () => {
    mockWidth(WIDE);
    openSet({ comments: "Blurry OS", canEdit: false });
    subtasks.set(71, { ...subtasks.get(71)!, next_open_index: null });
    await waitFor(() =>
        expect(screen.queryByRole("button", { name: /next set$/ })).toBeNull(),
    );
    await press();
    const area = await field();
    expect(area).toHaveValue("Blurry OS");
    expect(area).toHaveAttribute("readonly");
});

it("a task that hides comments has no button", () => {
    mockWidth(WIDE);
    openSet({
        comments: "Blurry OS",
        config: { task_panel: { sections: { comments: false } } },
    });
    expect(screen.getByRole("banner")).toHaveTextContent("Set 12 of 240");
    expect(screen.queryByRole("button", { name: /^Comment\b/ })).toBeNull();
});

describe("below 672 px", () => {
    const set = () => screen.getByRole("button", { name: "Set details" });
    const details = () => screen.queryByRole("dialog", { name: "Set details" });
    async function openDetails() {
        set().focus();
        await fireEvent.click(set());
        return screen.findByRole("dialog", { name: "Set details" });
    }
    const noStatus = { task_panel: { sections: { status: false } } };

    it("☰ comes first and holds the set's label, status, holder and Task overview; Esc and a crossing close it", async () => {
        const width = mockWidth(NARROW);
        const { container } = openSet();
        expect(
            within(screen.getByRole("banner")).getAllByRole("button")[0],
        ).toBe(set());
        const dialog = await openDetails();
        for (const words of ["Set 12 of 240", "In progress", "Unclaimed"])
            expect(within(dialog).getByText(words)).toBeVisible();
        const link = within(dialog).getByRole("link", {
            name: "Task overview, opens in a new tab",
        });
        expect(link).toHaveTextContent("Task overview");
        // Claim is in ▾ while the task has a status.
        expect(within(dialog).queryByRole("button")).toBeNull();
        await waitFor(() => expect(link).toHaveFocus());
        await expectNoAxeViolations(container);

        await fireEvent.keyDown(link, { key: "Escape" });
        await waitFor(() => expect(details()).toBeNull());
        await waitFor(() => expect(set()).toHaveFocus());

        await openDetails();
        width.resize(WIDE);
        await waitFor(() => expect(details()).toBeNull());
        width.resize(NARROW);
        await waitFor(() => expect(set()).toBeInTheDocument());
        expect(details()).toBeNull();
    });

    it("☰ leaves out what the task hides, but not the holder; without a status it has Claim", async () => {
        mockWidth(NARROW);
        openSet({
            config: {
                task_panel: {
                    sections: {
                        status: false,
                        title: false,
                        overview: false,
                    },
                },
            },
        });
        const dialog = await openDetails();
        expect(dialog).toHaveTextContent(/^\s*Unclaimed\s*Claim\s*$/);
        expect(
            within(dialog).getByRole("button", { name: "Claim" }),
        ).toBeInTheDocument();
    });

    it.each([false, true])(
        "a new holder is announced once, with ☰ open: %s",
        async (open) => {
            mockWidth(NARROW);
            openSet({ config: noStatus });
            if (open) await openDetails();
            subtasks.set(71, {
                ...subtasks.get(71)!,
                creator_id: 8,
                creator: { id: 8, name: "Anna de Vries" },
            } as never);
            await waitFor(() =>
                expect(
                    screen
                        .getAllByRole("status")
                        .filter((el) =>
                            el.textContent!.includes("Held by Anna de Vries"),
                        ),
                ).toHaveLength(1),
            );
        },
    );

    it("Comment comes before Mark ready and next, and Comments couldn't save opens its box without opening Grading", async () => {
        mockWidth(NARROW);
        openSet({ comments: "Blurry" });
        const names = within(screen.getByRole("banner"))
            .getAllByRole("button")
            .map(
                (el) => el.getAttribute("aria-label") ?? el.textContent!.trim(),
            );
        expect(names[names.indexOf("Mark ready and next") - 1]).toBe(
            "Comment, has a comment",
        );
        await failToSave("Blurry OS");
        await fireEvent.click(
            screen.getByRole("button", { name: "Comments couldn't save" }),
        );
        const area = await field();
        await waitFor(() => expect(area).toHaveFocus());
        expect(screen.queryByRole("region", { name: "Grading" })).toBeNull();
    });
});
