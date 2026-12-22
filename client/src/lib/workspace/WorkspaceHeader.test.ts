import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from "@testing-library/svelte";
import { createRawSnippet, tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ResolvedPathname } from "$app/types";
import {
    expectNoAxeViolations,
    mockWidth,
    workspaceContext,
    workspaceWith,
} from "./testUtils";
import { DebouncedSaver } from "$lib/saving/debouncedSaver.svelte";
import { saveTracker } from "$lib/saving/saveTracker.svelte";
import WorkspaceHeader, { type TaskHeader } from "./WorkspaceHeader.svelte";

function taskHeader(over: Partial<TaskHeader> = {}): TaskHeader {
    return {
        label: "Set 2 of 5",
        show: { title: true, nav: true, overview: true },
        pending: null,
        prevDisabled: false,
        nextDisabled: false,
        prev: vi.fn(),
        next: vi.fn(),
        overviewHref: "/tasks/7" as ResolvedPathname,
        ...over,
    };
}

function renderHeader(task: TaskHeader | null) {
    mockWidth({ md: true, xlg: true });
    return render(WorkspaceHeader, {
        props: { task, narrow: false },
        context: workspaceContext(workspaceWith(2)),
    });
}

/** From 1584 px, where everything is in full. */
const FULL = { md: true, lg: true, xlg: true, max: true };

const text = (words: string) =>
    createRawSnippet(() => ({ render: () => `<span>${words}</span>` }));

/** A task with every part of the set's header. */
const fullTask = () =>
    taskHeader({
        tag: text("In progress"),
        holder: text("Yours"),
        status: createRawSnippet(() => ({
            render: () => `<button type="button">Mark ready and next</button>`,
        })),
    });

function renderAt(
    size: Parameters<typeof mockWidth>[0],
    task: TaskHeader | null,
    patients = 1,
    narrow = false,
) {
    mockWidth(size);
    return render(WorkspaceHeader, {
        props: { task, narrow, patients },
        context: workspaceContext(workspaceWith(2)),
    });
}

/** What the header holds from left to right: names of controls, plain text, and dividers. */
function headerOrder(): string[] {
    const header = screen.getByRole("banner");
    return [
        ...header.querySelectorAll<HTMLElement>(
            'button, a, span, [data-slot="separator"]',
        ),
    ]
        .filter(
            (el) =>
                !el.closest("button, a")?.contains(el.parentElement) &&
                (el.matches('button, a, [data-slot="separator"]') ||
                    [...el.childNodes].some(
                        (n) => n.nodeType === 3 && n.textContent!.trim(),
                    )),
        )
        .map((el) =>
            el.matches('[data-slot="separator"]')
                ? "divider"
                : (el.getAttribute("aria-label") ?? el.textContent!.trim()),
        );
}

// The tracker is page-wide; savers left behind would leak into the next test.
const savers: DebouncedSaver<number>[] = [];
function formSaver(
    send: () => Promise<unknown>,
    id = 1,
    focus: () => void = () => {},
) {
    const saver = new DebouncedSaver<number>({
        kind: "form",
        group: `form-annotation-${id}`,
        target: { to: "focus", focus },
        delay: 0,
        send,
    });
    savers.push(saver);
    return saver;
}
afterEach(() => {
    for (const saver of savers.splice(0)) saver.discard();
    saveTracker.savers = [];
    saveTracker.edited = false;
    vi.restoreAllMocks();
});

describe("WorkspaceHeader", () => {
    it("shows no set navigation outside a task", () => {
        renderHeader(null);
        expect(screen.queryByRole("button", { name: "Next set" })).toBeNull();
        expect(screen.queryByText("Task overview")).toBeNull();
    });

    it("in a task, labels the set and wires Previous and Next", async () => {
        const task = taskHeader();
        renderHeader(task);
        expect(screen.getByText("Set 2 of 5")).toBeInTheDocument();
        await fireEvent.click(
            screen.getByRole("button", { name: "Previous set" }),
        );
        await fireEvent.click(screen.getByRole("button", { name: "Next set" }));
        expect(task.prev).toHaveBeenCalledTimes(1);
        expect(task.next).toHaveBeenCalledTimes(1);
    });

    it("disables Previous on the first set and Next on the last", () => {
        renderHeader(taskHeader({ prevDisabled: true, nextDisabled: true }));
        const prev = screen.getByRole("button", { name: "Previous set" });
        const next = screen.getByRole("button", { name: "Next set" });
        expect(prev).toBeDisabled();
        expect(next).toBeDisabled();
    });

    it("below md, in a task: ☰, the set's place and its arrows, the set's move, a divider, then patients, the failed save's count and Layout", async () => {
        const saver = formSaver(() => Promise.reject(new Error("offline")));
        saver.edit(1);
        await saver.flush();
        const { container } = renderAt(
            { md: false, xlg: false },
            fullTask(),
            2,
            true,
        );
        expect(headerOrder()).toEqual([
            "Set details",
            "Set 2 of 5",
            "2 of 5",
            "Previous set",
            "Next set",
            "Mark ready and next",
            "divider",
            "2 patients open",
            "2 patients open",
            "1 form couldn't save",
            "Layout",
        ]);
        expect(
            within(
                screen.getByRole("button", { name: "1 form couldn't save" }),
            ).getByText("1"),
        ).toBeInTheDocument();
        expect(
            screen.getByRole("button", { name: "2 patients open" }),
        ).toHaveTextContent(/^2 pts$/);
        await expectNoAxeViolations(container);
    });

    it("below md, names the registration view after the set, and after EyeNED on /view", () => {
        mockWidth({ md: false, xlg: false });
        const ws = workspaceWith(2);
        ws.openRegistrationView(20, "img01", "img02");
        const props = { narrow: true, patients: 1 };
        const context = workspaceContext(ws);
        const { unmount } = render(WorkspaceHeader, {
            props: { ...props, task: taskHeader() },
            context,
        });
        expect(screen.getByRole("banner")).toHaveTextContent(
            /2 of 5\s*\/\s*Registration view/,
        );
        unmount();
        render(WorkspaceHeader, { props: { ...props, task: null }, context });
        expect(screen.getByRole("banner")).toHaveTextContent(
            /^EyeNED\s*\/\s*Registration view/,
        );
        expect(
            screen.queryByRole("button", { name: "Set details" }),
        ).toBeNull();
    });

    it("on the grading route: the set on the left; the set's move, a divider and the window's controls on the right", async () => {
        const saver = formSaver(() => Promise.resolve());
        saver.edit(1);
        await saver.flush();
        renderAt(FULL, fullTask(), 2);
        expect(headerOrder()).toEqual([
            "EyeNED",
            "divider",
            "Set 2 of 5",
            "In progress",
            "Previous set",
            "Next set",
            "Yours",
            "Task overview, opens in a new tab",
            "Mark ready and next",
            "divider",
            "2 patients open",
            "Saved",
            "Thumbnail strip",
            "Layout",
        ]);
    });

    it("on /view: only EyeNED on the left, and no divider, also once the save state shows", async () => {
        const saver = formSaver(() => Promise.resolve());
        saver.edit(1);
        await saver.flush();
        renderAt(FULL, null, 2);
        expect(headerOrder()).toEqual([
            "EyeNED",
            "2 patients open",
            "Saved",
            "Thumbnail strip",
            "Layout",
        ]);
    });

    it.each([
        { from: 1056, size: { md: true, lg: true, xlg: false }, tag: true },
        { from: 672, size: { md: true, lg: false, xlg: false }, tag: false },
    ])(
        "from $from px: EyeNED stays, Task overview and the save state are icons; the status tag: $tag",
        async ({ size, tag }) => {
            const saver = formSaver(() => Promise.resolve());
            saver.edit(1);
            await saver.flush();
            renderAt(size, fullTask());
            expect(screen.getByText("EyeNED")).toBeInTheDocument();
            expect(
                screen.getByRole("link", {
                    name: "Task overview, opens in a new tab",
                }),
            ).not.toHaveTextContent("Task overview");
            expect(screen.getByText("Saved")).toHaveClass("sr-only");
            expect(screen.queryByText("In progress") !== null).toBe(tag);
        },
    );

    it("on the grading route, patients open is in full from 1584 px; below it is the count with a short word", () => {
        const { unmount } = renderAt({ ...FULL, max: false }, fullTask(), 2);
        expect(
            screen.getByRole("button", { name: "2 patients open" }),
        ).toHaveTextContent(/^2 pts$/);
        unmount();
        renderAt(FULL, fullTask(), 2);
        expect(screen.getByText("2 patients open")).not.toHaveClass("sr-only");
        expect(screen.queryByText("2 pts")).toBeNull();
    });

    it("a failed save stays red until it saves, also while it is sent again", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        let reply: { resolve: () => void; reject: (e: Error) => void };
        const saver = formSaver(
            () =>
                new Promise<void>(
                    (resolve, reject) => (reply = { resolve, reject }),
                ),
        );
        renderAt(FULL, fullTask());
        const state = () =>
            document.querySelector<HTMLElement>(
                '[data-header-slot="save-state"] [role="status"]',
            )!;
        saver.edit(1);
        await tick();
        expect(state()).toHaveTextContent("Saving…");
        const first = saver.flush();
        reply!.reject(new Error("offline"));
        await first;
        await tick();
        expect(state()).toHaveTextContent("1 form couldn't save");
        const retry = saver.flush();
        await tick();
        expect(
            within(state()).getByRole("button", {
                name: "1 form couldn't save",
            }),
        ).toBeInTheDocument();
        reply!.resolve();
        await retry;
        await tick();
        expect(state()).toHaveTextContent("Saved");
    });

    it("below 1312 px the failed save's icon shows how many failed, and its region says it in words", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        const fail = () => Promise.reject(new Error("offline"));
        const savers = [formSaver(fail, 1), formSaver(fail, 2)];
        const { container } = renderAt(
            { md: true, lg: true, xlg: false },
            fullTask(),
        );
        const region = document.querySelector<HTMLElement>(
            '[data-header-slot="save-state"] [role="status"]',
        )!;
        savers[0].edit(1);
        await savers[0].flush();
        await tick();
        expect(within(region).getByText("1")).toBeInTheDocument();
        savers[1].edit(1);
        await savers[1].flush();
        await tick();
        // Read once, in words: the badge is hidden from screen readers.
        expect(within(region).getByText("2")).toHaveAttribute(
            "aria-hidden",
            "true",
        );
        expect(
            within(region).getByText("2 forms couldn't save"),
        ).toBeInTheDocument();
        await expectNoAxeViolations(container);
    });

    it("the red save state goes to what failed, not to a save still running", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        const running = vi.fn();
        const failed = vi.fn();
        formSaver(() => new Promise<void>(() => {}), 1, running).edit(1);
        const saver = formSaver(
            () => Promise.reject(new Error("offline")),
            2,
            failed,
        );
        saver.edit(1);
        await saver.flush();
        renderAt(FULL, fullTask());
        await fireEvent.click(
            screen.getByRole("button", { name: "1 form couldn't save" }),
        );
        expect(failed).toHaveBeenCalledTimes(1);
        expect(running).not.toHaveBeenCalled();
    });

    it("Layout opens a non-modal dialog, and Esc returns focus to its button", async () => {
        renderAt(FULL, fullTask());
        const button = screen.getByRole("button", { name: "Layout" });
        button.focus();
        await fireEvent.click(button);
        const dialog = await screen.findByRole("dialog", { name: "Layout" });
        expect(dialog).not.toHaveAttribute("aria-modal", "true");
        await waitFor(() =>
            expect(dialog).toContainElement(
                document.activeElement as HTMLElement,
            ),
        );
        await fireEvent.keyDown(document.activeElement!, { key: "Escape" });
        await waitFor(() => expect(button).toHaveFocus());
    });
});
