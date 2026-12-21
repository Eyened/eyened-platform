import {
    cleanup,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from "@testing-library/svelte";
import { createRawSnippet, tick } from "svelte";
import {
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";
import { Line } from "$lib/layers/distanceLines.svelte";
import { recordLineDrawn } from "$lib/layers/objectHistory";
import {
    fakeImage,
    graderSegmentation,
    layersContexts,
    ME,
    reg,
} from "$lib/layers/testContexts";
import { DebouncedSaver } from "$lib/saving/debouncedSaver.svelte";
import { saveTracker } from "$lib/saving/saveTracker.svelte";
import { BUILTIN_VIEWER_FORM_SCHEMA_NAMES } from "$lib/config/builtinFormSchemas";
import {
    formAnnotations,
    formSchemasByName,
    segmentations,
} from "$lib/data/stores.svelte";
import { LocalizerLines } from "$lib/layers/localizerLines.svelte";
import {
    expectNoAxeViolations,
    instance,
    mockWidth,
    workspaceContext,
    workspaceWith,
} from "./testUtils";
import type { ResolvedPathname } from "$app/types";
import type { Workspace } from "./workspace.svelte";
import WorkspaceFrame from "./WorkspaceFrame.svelte";
import type { TaskHeader } from "./WorkspaceHeader.svelte";

// The Magnifier's viewer reaches cornerstone's WADO loader, which throws on import under jsdom.
vi.mock("cornerstone-wado-image-loader", () => ({
    external: {},
    configure: vi.fn(),
}));
vi.mock("cornerstone-core", () => ({}));
vi.mock("dicom-parser", () => ({}));

const viewer = createRawSnippet((imageId: () => string) => ({
    render: () => `<div data-testid="viewer-${imageId()}"></div>`,
}));
const tile = createRawSnippet((imageId: () => string) => ({
    render: () => `<div data-testid="tile-${imageId()}"></div>`,
}));
const titleFor = (imageId: string) => ({
    eye: "OD",
    modality: "CF F1",
    patient: "P-000417",
    device: imageId,
});

function taskHeader(): TaskHeader {
    return {
        label: "Set 1234 of 5000",
        prevDisabled: false,
        nextDisabled: false,
        prev: vi.fn(),
        next: vi.fn(),
        overviewHref: "/tasks/7" as ResolvedPathname,
        show: { title: true, nav: true, overview: true },
        pending: null,
    };
}

function renderFrame(
    ws: Workspace,
    task: TaskHeader | null = null,
    extra: Record<string, unknown> = {},
    context = workspaceContext(ws),
) {
    return render(WorkspaceFrame, {
        props: {
            viewer,
            tile,
            titleFor,
            instanceFor: (id: string) => instance(id),
            onaddimages: vi.fn(),
            onremoveimage: vi.fn(async (id: string) => ws.removeImage(id)),
            unlinksFrom: () => null,
            emptyMessage: null,
            task,
            ...extra,
        },
        context,
    });
}

/** The regions an open overlay must make inert. */
function underOverlay(container: HTMLElement): Element[] {
    return [
        container.querySelector(".tool-options")!,
        screen.getByRole("main"),
        container.querySelector(".pager")!,
    ];
}

// jsdom has no `inert` property, and Svelte sets it as a property; reflect it so the attribute is observable.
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
});

describe("WorkspaceFrame", () => {
    it("opens Images by default with the strip off and folds the right column below xlg", async () => {
        mockWidth({ md: true, xlg: false });
        const ws = workspaceWith(3);
        ws.strip = false;
        const { container } = renderFrame(ws);
        expect(
            screen.getByRole("region", { name: "Images" }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole("button", { name: "Segmentations" }),
        ).toHaveAttribute("aria-expanded", "false");
        await expectNoAxeViolations(container);
    });

    it("Remove on an Images row empties the viewport showing the image", async () => {
        mockWidth({ md: true, xlg: true });
        const ws = workspaceWith(2, { layout: "2x1" });
        ws.strip = false;
        renderFrame(ws);
        const images = screen.getByRole("region", { name: "Images" });
        await fireEvent.click(
            within(images).getAllByRole("button", { name: /^Remove/ })[1],
            { detail: 1 },
        );
        expect(
            await screen.findByRole("button", { name: "Choose an image" }),
        ).toBeInTheDocument();
    });

    it("Choose an image opens Images with focus on a row", async () => {
        mockWidth({ md: true, xlg: true });
        const ws = workspaceWith(2);
        ws.close(0);
        renderFrame(ws);
        await fireEvent.click(
            screen.getByRole("button", { name: "Choose an image" }),
        );
        await waitFor(() =>
            expect(
                screen.getAllByRole("button", { name: /Not in view$/ })[0],
            ).toHaveFocus(),
        );
    });

    it("with the strip on, shows the strip and starts with Images closed", async () => {
        mockWidth({ md: true, xlg: true });
        const { container } = renderFrame(workspaceWith(3));
        expect(
            screen.getByRole("list", { name: "Thumbnails" }),
        ).toBeInTheDocument();
        expect(screen.queryByRole("region", { name: "Images" })).toBeNull();
        await expectNoAxeViolations(container);
    });

    it("remembers the open panel and the right column per user", async () => {
        mockWidth({ md: true, xlg: false });
        renderFrame(workspaceWith(3));
        await fireEvent.click(screen.getByRole("button", { name: "Info" }));
        await fireEvent.click(
            screen.getByRole("button", { name: "Segmentations" }),
        );
        expect(
            screen.getByRole("button", { name: "Segmentations" }),
        ).toHaveAttribute("aria-expanded", "true");
        cleanup();
        renderFrame(workspaceWith(3));
        expect(
            screen.getByRole("region", { name: "Info" }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole("button", { name: "Segmentations" }),
        ).toHaveAttribute("aria-expanded", "true");
    });

    it("below md starts with the right column closed even when stored open, and has no icon columns", () => {
        localStorage.setItem("eyened:viewer:rightOpen", "true");
        mockWidth({ md: false, xlg: true });
        renderFrame(workspaceWith(3));
        expect(
            screen.queryByRole("navigation", { name: "Tools and panels" }),
        ).toBeNull();
        expect(
            screen.queryByRole("button", { name: "Segmentations" }),
        ).toBeNull();
        expect(
            screen.queryByRole("region", { name: "Segmentations" }),
        ).toBeNull();
        expect(screen.getByRole("main")).not.toHaveAttribute("inert");
    });

    it("below md the header button opens the right panel over inert regions; Esc returns focus; nothing is stored", async () => {
        mockWidth({ md: false, xlg: false });
        const { container } = renderFrame(workspaceWith(3), taskHeader());
        const button = screen.getByRole("button", {
            name: "Show Layers and Grading",
        });
        await fireEvent.click(button);
        expect(
            screen.getByRole("region", { name: "Grading" }),
        ).toBeInTheDocument();
        await waitFor(() =>
            expect(
                screen.getByRole("heading", { name: /^Grading/ }),
            ).toHaveFocus(),
        );
        for (const el of underOverlay(container))
            expect(el).toHaveAttribute("inert");
        expect(button).toHaveAccessibleName("Hide Layers and Grading");
        const panels = screen.getByRole("group", { name: "Panels" });
        const toLayers = within(panels).getByRole("button", {
            name: "Segmentations",
        });
        await fireEvent.click(toLayers);
        expect(
            screen.getByRole("region", { name: "Segmentations" }),
        ).toBeInTheDocument();
        expect(screen.queryByRole("region", { name: "Grading" })).toBeNull();
        await fireEvent.keyDown(toLayers, { key: "Escape" });
        await waitFor(() => expect(button).toHaveFocus());
        for (const el of underOverlay(container))
            expect(el).not.toHaveAttribute("inert");
        expect(localStorage.getItem("eyened:viewer:rightOpen")).toBeNull();
    });

    it("below md the menu holds Task overview, Layout…, the tools and Images; Esc closes it; nothing is stored", async () => {
        mockWidth({ md: false, xlg: false });
        const task = taskHeader();
        const { container } = renderFrame(workspaceWith(3), task);
        const menu = screen.getByRole("button", { name: "Show menu" });
        await fireEvent.click(menu);
        await waitFor(() =>
            expect(
                screen.getByRole("link", {
                    name: "Task overview, opens in a new tab",
                }),
            ).toHaveFocus(),
        );
        expect(menu).toHaveAccessibleName("Hide menu");
        expect(
            screen.getByRole("button", { name: "Layout…" }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole("toolbar", { name: "Tools" }),
        ).toBeInTheDocument();
        expect(screen.getByRole("tab", { name: "Images" })).toHaveAttribute(
            "aria-selected",
            "true",
        );
        expect(
            screen.getByRole("region", { name: "Images" }),
        ).toBeInTheDocument();
        await fireEvent.click(screen.getByRole("tab", { name: "Info" }));
        expect(
            screen.getByRole("region", { name: "Info" }),
        ).toBeInTheDocument();
        for (const el of underOverlay(container))
            expect(el).toHaveAttribute("inert");
        await expectNoAxeViolations(container);
        await fireEvent.keyDown(screen.getByRole("tab", { name: "Info" }), {
            key: "Escape",
        });
        await waitFor(() => expect(menu).toHaveFocus());
        expect(screen.queryByRole("region", { name: "Info" })).toBeNull();
        expect(localStorage.getItem("eyened:viewer:leftPanel")).toBeNull();
        await fireEvent.click(menu);
        const overview = await screen.findByRole("link", {
            name: "Task overview, opens in a new tab",
        });
        // jsdom can't open a tab; the menu still closes.
        overview.addEventListener("click", (e) => e.preventDefault());
        await fireEvent.click(overview);
        expect(screen.queryByRole("region", { name: "Images" })).toBeNull();
    });

    it("below md Layout… closes the menu and opens the Layout popover; Esc returns focus to the menu button", async () => {
        mockWidth({ md: false, xlg: false });
        renderFrame(workspaceWith(3));
        const menu = screen.getByRole("button", { name: "Show menu" });
        await fireEvent.click(menu);
        await fireEvent.click(
            await screen.findByRole("button", { name: "Layout…" }),
        );
        const one = await screen.findByRole("button", { name: "One viewport" });
        expect(screen.queryByRole("button", { name: "Layout…" })).toBeNull();
        expect(screen.getByRole("main")).not.toHaveAttribute("inert");
        await fireEvent.keyDown(one, { key: "Escape" });
        await waitFor(() => expect(menu).toHaveFocus());
    });

    it("below md loading an image into an empty viewport returns focus to the selected viewport", async () => {
        mockWidth({ md: false, xlg: false });
        const ws = workspaceWith(3, { layout: "2x1" });
        ws.close(1);
        ws.select(1);
        renderFrame(ws);
        const choose = screen.getByRole("button", { name: "Choose an image" });
        choose.focus();
        await fireEvent.click(choose);
        const panel = await screen.findByRole("region", { name: "Images" });
        await fireEvent.dblClick(
            within(panel).getAllByRole("button", { name: /Not in view$/ })[0],
        );
        await waitFor(() =>
            expect(screen.getByRole("main")).not.toHaveAttribute("inert"),
        );
        await waitFor(() =>
            expect(
                document.querySelector('main [aria-current="true"]'),
            ).toContainElement(document.activeElement as HTMLElement),
        );
    });

    it("closing the set notice returns focus to where it was before", async () => {
        mockWidth({ md: true, lg: true, xlg: true });
        renderFrame(workspaceWith(3), {
            ...taskHeader(),
            holderNotice: {
                title: "Anna de Vries holds this set",
                subtitle:
                    "What you save here is saved as yours, inside this set.",
                alert: false,
            },
        });
        const overview = screen.getByRole("link", {
            name: "Task overview, opens in a new tab",
        });
        overview.focus();
        // Tab moves on to the notice's close button.
        const notice = screen
            .getByText("Anna de Vries holds this set")
            .closest<HTMLElement>('[data-slot="alert"]')!;
        const close = within(notice).getByRole("button", { name: "Close" });
        close.focus();

        await fireEvent.click(close);

        expect(overview).toHaveFocus();
    });

    it("crossing md closes an open overlay and moves focus to the button that now controls it", async () => {
        const width = mockWidth({ md: false, xlg: false });
        renderFrame(workspaceWith(3));
        await fireEvent.click(
            screen.getByRole("button", { name: "Show Layers and Forms" }),
        );
        await waitFor(() =>
            expect(
                screen.getByRole("heading", { name: /^Segmentations/ }),
            ).toHaveFocus(),
        );
        width.resize({ md: true, xlg: false });
        await waitFor(() =>
            expect(
                screen.getByRole("button", { name: "Segmentations" }),
            ).toHaveFocus(),
        );
        expect(screen.getByRole("main")).not.toHaveAttribute("inert");
        expect(
            screen.queryByRole("region", { name: "Segmentations" }),
        ).toBeNull();

        await fireEvent.click(screen.getByRole("button", { name: "Info" }));
        await waitFor(() =>
            expect(screen.getByRole("heading", { name: "Info" })).toHaveFocus(),
        );
        width.resize({ md: false, xlg: false });
        await waitFor(() =>
            expect(
                screen.getByRole("button", { name: "Show menu" }),
            ).toHaveFocus(),
        );
        expect(screen.queryByRole("region", { name: "Info" })).toBeNull();
        expect(localStorage.getItem("eyened:viewer:leftPanel")).toBe("info");
    });

    it("F1 opens Help, but not from a text field", async () => {
        mockWidth({ md: true, xlg: true });
        renderFrame(workspaceWith(2));
        const field = document.body.appendChild(
            document.createElement("input"),
        );
        await fireEvent.keyDown(field, { key: "F1" });
        expect(screen.queryByRole("region", { name: "Help" })).toBeNull();
        field.remove();
        await fireEvent.keyDown(document.body, { key: "F1" });
        expect(
            screen.getByRole("region", { name: "Help" }),
        ).toBeInTheDocument();
    });

    it("a second F1 keeps the first opener, so Esc returns focus there", async () => {
        mockWidth({ md: false, xlg: false });
        renderFrame(workspaceWith(3));
        const menu = screen.getByRole("button", { name: "Show menu" });
        menu.focus();
        await fireEvent.keyDown(document.body, { key: "F1" });
        const help = await screen.findByRole("region", { name: "Help" });
        await fireEvent.keyDown(document.body, { key: "F1" });
        await fireEvent.keyDown(help, { key: "Escape" });
        await waitFor(() => expect(menu).toHaveFocus());
    });

    it("F1 with a tool armed scrolls to its Help group after focusing the heading, so the focus doesn't scroll back up", async () => {
        mockWidth({ md: true, xlg: true });
        const ws = workspaceWith(2);
        ws.arm("segment");
        renderFrame(ws);
        const focusedAtScroll: (Element | null)[] = [];
        const original = Element.prototype.scrollIntoView;
        Element.prototype.scrollIntoView = function () {
            focusedAtScroll.push(document.activeElement);
        };
        try {
            await fireEvent.keyDown(document.body, { key: "F1" });
            const heading = await screen.findByRole("heading", {
                name: "Help",
            });
            await waitFor(() => expect(focusedAtScroll).toHaveLength(1));
            expect(focusedAtScroll[0]).toBe(heading);
        } finally {
            Element.prototype.scrollIntoView = original;
        }
    });

    it("at md, F1 from an Images row then Esc returns focus to the Help icon, not the Images one", async () => {
        mockWidth({ md: true, xlg: true });
        renderFrame(workspaceWith(2));
        await fireEvent.click(screen.getByRole("button", { name: "Images" }));
        const images = await screen.findByRole("region", { name: "Images" });
        const option = within(images).getByRole("button", {
            name: /in viewport 1$/,
        });
        option.focus();
        await fireEvent.keyDown(option, { key: "F1" });
        const heading = await screen.findByRole("heading", { name: "Help" });
        await fireEvent.keyDown(heading, { key: "Escape" });
        await waitFor(() =>
            expect(screen.getByRole("button", { name: "Help" })).toHaveFocus(),
        );
    });

    it("Esc takes back one step from anywhere in the viewer, but not while typing or when something open takes it", async () => {
        mockWidth({ md: true, xlg: true });
        const ws = workspaceWith(2);
        renderFrame(ws);
        const esc = (from: Element) =>
            fireEvent.keyDown(from, { key: "Escape" });

        // A click on an empty part of the page leaves the focus on <body>.
        ws.arm("zoom");
        await esc(document.body);
        expect(ws.armedTool).toBe("cursor");

        // The Esc that closes Keys does only that; the next one, on its button, counts.
        ws.arm("zoom");
        const keys = screen.getByRole("button", { name: "Keys" });
        await fireEvent.click(keys);
        await screen.findByRole("dialog", { name: "Keys" });
        await esc(keys);
        await waitFor(() =>
            expect(screen.queryByRole("dialog", { name: "Keys" })).toBeNull(),
        );
        expect(ws.armedTool).toBe("zoom");
        await esc(keys);
        expect(ws.armedTool).toBe("cursor");

        // One press takes one step: with a tool armed and a line selected, only the tool goes.
        ws.arm("zoom");
        const escape = vi.spyOn(ws, "escape");
        await esc(document.querySelector('[aria-current="true"] .body *')!);
        expect(escape).toHaveBeenCalledTimes(1);

        // A field, and a left panel with the focus in it, take it first.
        ws.arm("zoom");
        const field = document.body.appendChild(
            document.createElement("input"),
        );
        await esc(field);
        field.remove();
        expect(ws.armedTool).toBe("zoom");
        await fireEvent.keyDown(document.body, { key: "F1" });
        await esc(await screen.findByRole("heading", { name: "Help" }));
        await waitFor(() =>
            expect(screen.queryByRole("region", { name: "Help" })).toBeNull(),
        );
        expect(ws.armedTool).toBe("zoom");
    });

    it("at md, Esc inside a left panel closes it and returns focus to where it was; Esc in a viewport leaves the panel open", async () => {
        mockWidth({ md: true, xlg: true });
        // With the strip on, Images starts closed.
        const ws = workspaceWith(2);
        ws.strip = false;
        renderFrame(ws);
        expect(
            screen.getByRole("region", { name: "Images" }),
        ).toBeInTheDocument();
        const control = document.querySelector<HTMLElement>(
            '[aria-current="true"] [tabindex="0"]',
        )!;
        control.focus();
        await fireEvent.keyDown(control, { key: "Escape" });
        expect(
            screen.getByRole("region", { name: "Images" }),
        ).toBeInTheDocument();

        await fireEvent.keyDown(control, { key: "F1" });
        const heading = await screen.findByRole("heading", { name: "Help" });
        await waitFor(() => expect(heading).toHaveFocus());
        // A right panel's icon pressed meanwhile is not where Esc returns.
        await fireEvent.click(
            screen.getByRole("button", { name: "Segmentations" }),
        );
        const box = screen.getByRole("searchbox", { name: "Search keys" });
        box.focus();
        await fireEvent.input(box, { target: { value: "space" } });
        await fireEvent.keyDown(box, { key: "Escape" });
        expect(box).toHaveValue("");
        expect(
            screen.getByRole("region", { name: "Help" }),
        ).toBeInTheDocument();
        // A second F1 with focus inside Help keeps the original opener.
        heading.focus();
        await fireEvent.keyDown(heading, { key: "F1" });
        await fireEvent.keyDown(box, { key: "Escape" });
        await waitFor(() => expect(control).toHaveFocus());
        expect(screen.queryByRole("region", { name: "Help" })).toBeNull();
    });
});

describe("Right panels", () => {
    it("/view opens on Layers; Forms swaps it in; the shown panel's icon folds the column", async () => {
        mockWidth({ md: true, xlg: true });
        renderFrame(workspaceWith(3));
        const layers = screen.getByRole("button", { name: "Segmentations" });
        const forms = screen.getByRole("button", { name: "Forms" });
        expect(layers).toHaveAttribute("aria-expanded", "true");
        expect(
            screen.getByRole("region", { name: "Segmentations" }),
        ).toBeInTheDocument();
        expect(screen.queryByRole("region", { name: "Forms" })).toBeNull();

        await fireEvent.click(forms);
        expect(forms).toHaveAttribute("aria-expanded", "true");
        expect(layers).toHaveAttribute("aria-expanded", "false");
        expect(
            screen.getByRole("region", { name: "Forms" }),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole("region", { name: "Segmentations" }),
        ).toBeNull();

        await fireEvent.click(forms);
        expect(forms).toHaveAttribute("aria-expanded", "false");
        expect(screen.queryByRole("region", { name: "Forms" })).toBeNull();
        expect(localStorage.getItem("eyened:viewer:rightOpen")).toBe("false");
    });

    it("the grade route opens on Grading", () => {
        mockWidth({ md: true, xlg: true });
        renderFrame(workspaceWith(3), taskHeader());
        expect(screen.getByRole("button", { name: "Grading" })).toHaveAttribute(
            "aria-expanded",
            "true",
        );
        expect(
            screen.getByRole("region", { name: "Grading" }),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole("region", { name: "Segmentations" }),
        ).toBeNull();
    });

    it("at md the panel's edge resizes it: ← / → by 16 px, Home / End to 288 / 480, Enter back to 288; the width is kept", async () => {
        mockWidth({ md: true, xlg: true });
        vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(
            1200,
        );
        renderFrame(workspaceWith(3));
        const edge = screen.getByRole("separator", {
            name: "Right panel width",
        });
        expect(edge).toHaveAttribute("aria-valuenow", "288");
        expect(edge).toHaveAttribute("aria-valuemin", "288");
        expect(edge).toHaveAttribute("aria-valuemax", "480");

        await fireEvent.keyDown(edge, { key: "ArrowLeft" });
        expect(edge).toHaveAttribute("aria-valuenow", "304");
        expect(localStorage.getItem("eyened:viewer:rightWidth")).toBe("304");
        await fireEvent.keyDown(edge, { key: "ArrowRight" });
        await fireEvent.keyDown(edge, { key: "ArrowRight" });
        expect(edge).toHaveAttribute("aria-valuenow", "288");
        await fireEvent.keyDown(edge, { key: "End" });
        expect(edge).toHaveAttribute("aria-valuenow", "480");
        await fireEvent.keyDown(edge, { key: "Home" });
        expect(edge).toHaveAttribute("aria-valuenow", "288");
        await fireEvent.keyDown(edge, { key: "End" });
        await fireEvent.keyDown(edge, { key: "Enter" });
        expect(edge).toHaveAttribute("aria-valuenow", "288");
        expect(localStorage.getItem("eyened:viewer:rightWidth")).toBe("288");
    });

    it("stops widening where the viewport grid keeps 320 px beside the rail and left panel", async () => {
        mockWidth({ md: true, xlg: true });
        // 1100 - 48 rail - 288 Images - 320 grid leaves the panel 444.
        vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(
            1100,
        );
        const ws = workspaceWith(3);
        ws.strip = false;
        renderFrame(ws);
        const edge = screen.getByRole("separator", {
            name: "Right panel width",
        });
        await fireEvent.keyDown(edge, { key: "End" });
        expect(edge).toHaveAttribute("aria-valuenow", "444");
    });
});

describe("The rail's tools", () => {
    it("are the same on /view and the grading route", () => {
        mockWidth({ md: true, xlg: true });
        const tools = () =>
            within(screen.getByRole("toolbar", { name: "Tools" }))
                .getAllByRole("button")
                .map((b) => b.getAttribute("aria-label"));
        renderFrame(workspaceWith(1));
        const onView = tools();
        cleanup();
        renderFrame(workspaceWith(1), taskHeader());
        expect(onView).toEqual(tools());
    });
});

describe("The rails' panel buttons", () => {
    it("say which panel is open and what they control, and only the armed tool is pressed", async () => {
        mockWidth({ md: true, xlg: true });
        renderFrame(workspaceWith(3));
        const rail = within(
            screen.getByRole("navigation", { name: "Tools and panels" }),
        );
        const info = rail.getByRole("button", { name: "Info" });
        expect(info).toHaveAttribute("aria-expanded", "false");
        await fireEvent.click(info);
        expect(info).toHaveAttribute("aria-expanded", "true");
        expect(info).toHaveAttribute(
            "aria-controls",
            screen.getByRole("region", { name: "Info" }).id,
        );
        expect(rail.getByRole("button", { name: "Images" })).toHaveAttribute(
            "aria-expanded",
            "false",
        );
        expect(
            rail
                .getAllByRole("button", { pressed: true })
                .map((b) => b.getAttribute("aria-label")),
        ).toEqual(["Cursor"]);
    });
});

describe("Header strip toggle and Layout", () => {
    it("on /view the strip toggle shows and hides the strip, says so when pressed, and remembers it", async () => {
        mockWidth({ md: true, xlg: true });
        renderFrame(workspaceWith(3));
        const toggle = screen.getByRole("button", { name: "Thumbnail strip" });
        expect(toggle).toHaveAttribute("aria-pressed", "true");
        expect(
            screen.getByRole("list", { name: "Thumbnails" }),
        ).toBeInTheDocument();

        await fireEvent.click(toggle);
        expect(toggle).toHaveAttribute("aria-pressed", "false");
        expect(screen.queryByRole("list", { name: "Thumbnails" })).toBeNull();
        expect(localStorage.getItem("eyened:viewer:strip")).toBe("false");

        await fireEvent.click(toggle);
        expect(toggle).toHaveAttribute("aria-pressed", "true");
        expect(
            screen.getByRole("list", { name: "Thumbnails" }),
        ).toBeInTheDocument();
    });

    it("Layout opens the popover without the strip switch; Crosshair tracking stays", async () => {
        mockWidth({ md: true, xlg: true });
        renderFrame(workspaceWith(3));
        await fireEvent.click(screen.getByRole("button", { name: "Layout" }));
        await screen.findByRole("button", { name: "One viewport" });
        expect(
            screen.getByRole("button", { name: "By visit" }),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole("switch", { name: "Thumbnail strip" }),
        ).toBeNull();
        expect(
            screen.getByRole("switch", { name: "Crosshair tracking" }),
        ).toBeInTheDocument();
    });
});

describe("Focus after a mouse click", () => {
    // A stand-in for Viewer.svelte's focusable `.viewer`.
    const focusable = createRawSnippet((imageId: () => string) => ({
        render: () =>
            `<div class="viewer" tabindex="0" data-testid="viewer-${imageId()}"></div>`,
    }));
    const selectedViewer = () =>
        document.querySelector<HTMLElement>('[aria-current="true"] .viewer');
    const nextFrame = () => new Promise((r) => requestAnimationFrame(r));

    it("a mouse click on a plain button gives keys back to the selected viewport; a key press keeps focus on it", async () => {
        mockWidth({ md: true, xlg: true });
        renderFrame(workspaceWith(3), null, { viewer: focusable });
        const toggle = screen.getByRole("button", { name: "Thumbnail strip" });
        toggle.focus();
        await fireEvent.click(toggle, { detail: 0 });
        await nextFrame();
        expect(toggle).toHaveFocus();

        await fireEvent.click(toggle, { detail: 1 });
        await nextFrame();
        expect(selectedViewer()).toHaveFocus();

        // Safari and Firefox on macOS don't focus a clicked button; focus stays on <body>.
        selectedViewer()!.blur();
        await fireEvent.click(toggle, { detail: 1 });
        await nextFrame();
        expect(selectedViewer()).toHaveFocus();
    });

    it("a mouse click gives keys back to a loading selected viewport", async () => {
        const placeholder = createRawSnippet((imageId: () => string) => ({
            render: () =>
                `<div data-image-placeholder tabindex="-1" data-testid="placeholder-${imageId()}"></div>`,
        }));
        mockWidth({ md: true, xlg: true });
        renderFrame(workspaceWith(3), null, { viewer: placeholder });
        const toggle = screen.getByRole("button", { name: "Thumbnail strip" });
        toggle.focus();
        await fireEvent.click(toggle, { detail: 1 });
        await nextFrame();
        expect(
            document.querySelector(
                '[aria-current="true"] [data-image-placeholder]',
            ),
        ).toHaveFocus();
    });

    it("closing an image and picking a tool with the mouse give keys to the empty viewport, so Esc puts the tool down", async () => {
        mockWidth({ md: true, xlg: true });
        const ws = workspaceWith(1);
        renderFrame(ws, null, { viewer: focusable });
        for (const name of ["Close", "Distance"]) {
            const button = screen.getByRole("button", { name });
            button.focus();
            await fireEvent.click(button, { detail: 1 });
            await nextFrame();
            expect(
                document.querySelector("[data-empty-viewport]"),
            ).toHaveFocus();
        }
        expect(ws.armedTool).toBe("distance");
        await fireEvent.keyDown(document.activeElement!, { key: "Escape" });
        expect(ws.armedTool).toBe("cursor");
    });

    it("a mouse-opened ⋯ list or tool list stays open; a strip tile title and a Copy button keep focus", async () => {
        Object.assign(navigator, {
            clipboard: { writeText: vi.fn(() => Promise.resolve()) },
        });
        mockWidth({ md: true, xlg: true, short: true });
        renderFrame(workspaceWith(3), null, { viewer: focusable });
        for (const opener of [
            screen.getAllByRole("button", { name: "More" })[0],
            screen.getByRole("button", { name: "View tools" }),
        ]) {
            opener.focus();
            await fireEvent.click(opener, { detail: 1 });
            await nextFrame();
            expect(opener).toHaveAttribute("aria-expanded", "true");
            expect(selectedViewer()).not.toHaveFocus();
        }
        for (const button of [
            document.querySelector<HTMLElement>("[data-tile-index]")!,
            screen.getAllByRole("button", { name: "Copy public ID" })[0],
        ]) {
            button.focus();
            await fireEvent.click(button, { detail: 1 });
            await nextFrame();
            expect(button).toHaveFocus();
        }
    });

    it("a mouse click on a right rail's panel button gives keys back to the selected viewport", async () => {
        mockWidth({ md: true, xlg: true });
        renderFrame(workspaceWith(3), null, { viewer: focusable });
        const forms = screen.getByRole("button", { name: "Forms" });
        forms.focus();
        await fireEvent.click(forms, { detail: 1 });
        await nextFrame();
        expect(selectedViewer()).toHaveFocus();
    });

    it("a button that moves focus itself keeps it there", async () => {
        mockWidth({ md: true, xlg: true });
        renderFrame(workspaceWith(3), null, { viewer: focusable });
        const help = screen.getByRole("button", { name: "Help" });
        help.focus();
        await fireEvent.click(help, { detail: 1 });
        await nextFrame();
        expect(screen.getByRole("heading", { name: "Help" })).toHaveFocus();
    });
});

describe("right rail", () => {
    it.each([
        ["/view", null, "Forms"],
        ["the grading route", taskHeader(), "Grading"],
    ] as const)(
        "on %s holds the image's panels, a divider, then the set's or window's panel",
        (_route, task, last) => {
            mockWidth({ md: true, xlg: true });
            const { container } = renderFrame(workspaceWith(1), task);
            const rail = container.querySelector<HTMLElement>(".right-rail")!;
            expect(
                [...rail.querySelectorAll("button, hr")].map((el) =>
                    el.tagName === "HR"
                        ? "divider"
                        : el.getAttribute("aria-label"),
                ),
            ).toEqual([
                "Segmentations",
                "Overlays",
                "Display",
                "divider",
                last,
            ]);
        },
    );

    it("gives no rail button to a panel the task's layout.hide leaves empty", () => {
        mockWidth({ md: true, xlg: true });
        const context = workspaceContext(workspaceWith(1));
        context.set("taskContext", {
            task: {
                task_definition: {
                    config: { layout: { hide: ["Registration"] } },
                },
            },
        });
        render(WorkspaceFrame, {
            props: {
                viewer,
                tile,
                titleFor,
                instanceFor: (id: string) => instance(id),
                onaddimages: vi.fn(),
                onremoveimage: vi.fn(),
                unlinksFrom: () => null,
                emptyMessage: null,
                task: null,
            },
            context,
        });
        expect(screen.queryByRole("button", { name: "Display" })).toBeNull();
        expect(
            screen.getByRole("button", { name: "Overlays" }),
        ).toBeInTheDocument();
    });

    it("drops Display while the selected image takes no registration or blend, with Overlays in its place", async () => {
        mockWidth({ md: true, xlg: true });
        const name = BUILTIN_VIEWER_FORM_SCHEMA_NAMES.POINTSET_REGISTRATION;
        formSchemasByName.set(name, { id: 4, name } as never);
        const ws = workspaceWith(2, { layout: "1x2" });
        const contexts = [false, true].map((is3D, position) => {
            const ctx = layersContexts(`img0${position + 1}`, { is3D });
            ws.attachViewport(position, {
                zoomPercent: 100,
                zoomBy: vi.fn(),
                reset: vi.fn(),
                layers: {
                    viewerContext: {
                        ...ctx.viewerContext,
                        keyboardCursor: { on: false },
                    },
                    mainViewerContext: ctx.mainViewerContext,
                    gridDraft: { step: 1 },
                    selection: ctx.selection,
                    grids: ctx.grids,
                    distance: ctx.distance,
                    scale: null,
                    localizer: new LocalizerLines(() => []),
                    projectionSources: [],
                } as never,
            });
            return ctx.context;
        });
        render(WorkspaceFrame, {
            props: {
                viewer,
                tile,
                titleFor,
                instanceFor: (id: string) => instance(id),
                onaddimages: vi.fn(),
                onremoveimage: vi.fn(),
                unlinksFrom: () => null,
                emptyMessage: null,
                task: null,
            },
            context: new Map([...contexts[0], ["workspace", ws]]),
        });
        const button = (label: string) =>
            screen.queryByRole("button", { name: label });
        await fireEvent.click(button("Display")!);
        expect(button("Display")).toHaveAttribute("aria-expanded", "true");

        ws.select(1);
        await waitFor(() => expect(button("Display")).toBeNull());
        expect(button("Overlays")).toHaveAttribute("aria-expanded", "true");
        expect(
            screen.getByRole("heading", { name: /^Overlays · Viewport 2/ }),
        ).toBeInTheDocument();

        ws.select(0);
        await waitFor(() =>
            expect(button("Display")).toHaveAttribute("aria-expanded", "true"),
        );
        formSchemasByName.delete(name);
    });
});

describe("Panel titles", () => {
    it("name the panel and its viewport, with the image in the heading's accessible name and tooltip, and no line under it", async () => {
        mockWidth({ md: true, xlg: true });
        const ws = workspaceWith(2, { layout: "1x2" });
        renderFrame(ws);
        const title = screen.getByRole("heading", {
            name: "Segmentations · Viewport 1 · OD · CF F1 · P-000417 · img01",
        });
        expect(title).toHaveTextContent(/^Segmentations · Viewport 1$/);
        expect(
            within(
                screen.getByRole("region", { name: "Segmentations" }),
            ).queryByText(/img01/),
        ).toBeNull();

        ws.select(1);
        await waitFor(() =>
            expect(title).toHaveTextContent(/^Segmentations · Viewport 2$/),
        );
        await fireEvent.pointerMove(title);
        await waitFor(() =>
            expect(
                document.querySelector('[data-slot="tooltip-content"]'),
            ).toHaveTextContent("Viewport 2 · OD · CF F1 · P-000417 · img02"),
        );

        await fireEvent.click(screen.getByRole("button", { name: "Overlays" }));
        expect(
            screen.getByRole("heading", { name: /^Overlays · Viewport 2 · / }),
        ).toHaveTextContent(/^Overlays · Viewport 2$/);
    });

    it("name Fixed or Moving in the registration view", async () => {
        mockWidth({ md: true, xlg: true });
        const ws = workspaceWith(2);
        renderFrame(ws);
        ws.openRegistrationView(20, "img01", "img02");
        expect(
            await screen.findByRole("heading", {
                name: "Segmentations · Fixed · OD · CF F1 · P-000417 · img01",
            }),
        ).toHaveTextContent(/^Segmentations · Fixed$/);
    });

    it("name the set in Grading, unless the task hides the set's number", () => {
        mockWidth({ md: true, xlg: true });
        const task = taskHeader();
        const { unmount } = renderFrame(workspaceWith(1), task);
        expect(
            screen.getByRole("heading", { name: "Grading · Set 1234 of 5000" }),
        ).toBeInTheDocument();
        unmount();

        renderFrame(workspaceWith(1), {
            ...task,
            show: { ...task.show, title: false },
        });
        expect(
            screen.getByRole("heading", { name: "Grading" }),
        ).toBeInTheDocument();
    });
});

const footerTag = createRawSnippet(() => ({
    render: () => `<span>In progress</span>`,
}));
const footerStatus = createRawSnippet((layout: () => string) => ({
    render: () =>
        `<button data-set-control="primary" data-layout="${layout()}">Mark ready and next</button>`,
}));

describe("below md, the Grading footer", () => {
    // The tracker is page-wide; a saver left behind by a failing test would leak into the next.
    let failing: DebouncedSaver<number> | null = null;
    afterEach(() => {
        failing?.discard();
        failing?.dispose();
        failing = null;
        saveTracker.edited = false;
    });

    it("holds the status tag, the save state and the stacked combo button", async () => {
        mockWidth({ md: false, xlg: false });
        renderFrame(workspaceWith(1), {
            ...taskHeader(),
            tag: footerTag,
            status: footerStatus,
        });
        await fireEvent.click(
            screen.getByRole("button", { name: "Show Layers and Grading" }),
        );
        const footer = document.querySelector("[data-set-footer]")!;
        expect(
            within(footer as HTMLElement).getByText("In progress"),
        ).toBeInTheDocument();
        expect(footer.querySelector('[data-layout="stacked"]')).not.toBeNull();
    });

    it("isn't there when the task shows neither status nor move", async () => {
        mockWidth({ md: false, xlg: false });
        renderFrame(workspaceWith(1), taskHeader());
        expect(document.querySelector("[data-set-footer]")).toBeNull();
    });

    it("a save that failed puts a dot on the panels button and says what failed", async () => {
        mockWidth({ md: false, xlg: false });
        failing = new DebouncedSaver<number>({
            kind: "form",
            group: "form-annotation-1",
            target: { to: "focus", focus: () => {} },
            delay: 0,
            send: () => Promise.reject(new Error("offline")),
        });
        failing.edit(1);
        await failing.flush();
        renderFrame(workspaceWith(1), taskHeader());
        expect(
            screen.getByRole("button", {
                name: "Show Layers and Grading, 1 form couldn't save",
            }),
        ).toBeInTheDocument();
    });

    it("arriving from the footer opens Grading and focuses its button", async () => {
        mockWidth({ md: false, xlg: false });
        renderFrame(
            workspaceWith(1),
            { ...taskHeader(), tag: footerTag, status: footerStatus },
            { startOnGrading: true },
        );
        await waitFor(() =>
            expect(document.activeElement).toBe(
                document.querySelector(
                    '[data-set-footer] [data-set-control="primary"]',
                ),
            ),
        );
    });

    it("arriving with no footer button focuses the Grading heading", async () => {
        mockWidth({ md: false, xlg: false });
        renderFrame(workspaceWith(1), taskHeader(), { startOnGrading: true });
        await waitFor(() =>
            expect(document.activeElement).toBe(
                screen.getByRole("heading", { name: /^Grading/ }),
            ),
        );
    });

    it("the header counts every open patient, in view or not", () => {
        mockWidth({ md: true, xlg: true });
        renderFrame(workspaceWith(3, { layout: "1x1" }), null, {
            instanceFor: (id: string) =>
                instance(id, {
                    patient:
                        id === "img03"
                            ? { id: 2, identifier: "P-000502" }
                            : { id: 1, identifier: "P-000417" },
                }),
        });
        expect(screen.getByText("2 patients open")).toBeInTheDocument();
    });
});

describe("the Cursor's bar, Options", () => {
    /** The viewer on Grading, with a distance line selected in viewport 1. */
    async function withLine() {
        const ws = workspaceWith(1);
        const layers = Object.assign(layersContexts("img01"), {
            localizer: { locators: () => [] },
            projectionSources: [],
            scale: null,
        });
        Object.assign(layers.viewerContext, {
            keyboardCursor: { on: false },
            returnFocus: vi.fn(),
        });
        const line = new Line({ x: 0, y: 0 }, { x: 30, y: 40 }, 0);
        layers.distance.add(line);
        const context = workspaceContext(ws);
        context.set("globalContext", layers.globalContext);
        ws.attachViewport(0, {
            zoomPercent: 100,
            zoomBy: vi.fn(),
            reset: vi.fn(),
            layers: layers as never,
        });
        renderFrame(ws, taskHeader(), {}, context);
        layers.selection.select({ kind: "line", line, lines: layers.distance });
        await tick();
        return ws;
    }

    it("selecting leaves the right panel as it is; Options shows the object's pane and opens its section", async () => {
        mockWidth({ md: true, xlg: true });
        const ws = await withLine();
        ws.setLayerSection("distance", false);
        expect(screen.getByRole("region", { name: "Grading" })).toBeVisible();

        const options = screen.getByRole("button", { name: "Options" });
        options.focus();
        await fireEvent.keyDown(options, { key: "Enter" });
        await fireEvent.click(options);
        const panel = screen.getByRole("region", { name: "Overlays" });
        expect(panel).toBeVisible();
        expect(screen.getByRole("heading", { name: "Line 1" })).toBeVisible();
        expect(
            within(panel).getByRole("group", { name: "Line 1" }),
        ).toBeVisible();
        // A keyboard user lands in the pane.
        await waitFor(() =>
            expect(
                document
                    .querySelector("[data-slot=selected-pane]")!
                    .contains(document.activeElement),
            ).toBe(true),
        );
        // Never on Delete, where a second Enter would delete the line.
        expect(
            within(panel).getByRole("button", { name: "Delete" }),
        ).not.toHaveFocus();
    });

    it("below md it opens the right column over the canvas; Esc goes back to Options", async () => {
        mockWidth({ md: false, xlg: false });
        await withLine();
        const options = screen.getByRole("button", { name: "Options" });
        options.focus();
        await fireEvent.click(options);
        expect(screen.getByRole("heading", { name: "Line 1" })).toBeVisible();
        await waitFor(() => expect(document.activeElement).not.toBe(options));
        await fireEvent.keyDown(document.activeElement!, { key: "Escape" });
        await waitFor(() => expect(options).toHaveFocus());
    });
});

describe("a deleted line", () => {
    /** Overlays open on viewport 1 of 2, with three distance lines, the second selected. */
    async function withLines() {
        mockWidth({ md: true, xlg: true });
        const ws = workspaceWith(2, { layout: "2x1" });
        ws.setLayerSection("distance", true);
        const layers = layersContexts("img01");
        Object.assign(layers, {
            localizer: { locators: () => [] },
            projectionSources: [],
            scale: null,
        });
        Object.assign(layers.viewerContext, {
            keyboardCursor: { on: false },
            focus: vi.fn(),
        });
        const lines = [30, 60, 90].map(
            (x) => new Line({ x: 0, y: 0 }, { x, y: 0 }, 0),
        );
        for (const line of lines) layers.distance.add(line);
        const context = workspaceContext(ws);
        context.set("globalContext", layers.globalContext);
        ws.attachViewport(0, {
            zoomPercent: 100,
            zoomBy: vi.fn(),
            reset: vi.fn(),
            layers: layers as never,
        });
        const { container } = renderFrame(ws, null, {}, context);
        await fireEvent.click(screen.getByRole("button", { name: "Overlays" }));
        layers.selection.select({
            kind: "line",
            line: lines[1],
            lines: layers.distance,
        });
        await tick();
        const places = () => lines.map((l) => layers.distance.lines.indexOf(l));
        return { ws, container, layers, places };
    }
    const row = (name: string) => screen.getByRole("group", { name });
    const overlays = () => screen.getByRole("region", { name: "Overlays" });
    const pane = () =>
        overlays().querySelector<HTMLElement>("[data-slot=selected-pane]")!;
    const bar = () =>
        document.querySelector<HTMLElement>("[data-slot=tool-options]")!;
    /** Presses a button as the keyboard does. */
    async function press(button: HTMLElement) {
        button.focus();
        await fireEvent.keyDown(button, { key: "Enter" });
        await fireEvent.click(button);
    }

    const nameOf = (line: string) =>
        within(row(line)).getByRole("button", { name: line });

    it.each([
        ["its row", () => row("Line 2"), "Delete line 2"],
        ["the pane", pane, "Delete"],
        ["the Cursor's bar", bar, "Delete"],
    ])(
        "goes at once from %s with its row, and the lines after it are numbered again",
        async (_, where, name) => {
            const { container, places } = await withLines();
            await press(within(where()).getByRole("button", { name }));
            expect(screen.queryByRole("dialog")).toBeNull();
            expect(places()).toEqual([0, -1, 1]);
            expect(nameOf("Line 1")).toBeVisible();
            expect(nameOf("Line 2")).toBeVisible();
            expect(screen.queryByRole("group", { name: /^Line 3/ })).toBeNull();
            await expectNoAxeViolations(container);
        },
    );

    it("leaves another selected line selected", async () => {
        const { layers } = await withLines();
        const selected = layers.distance.lines[1];
        await press(screen.getByRole("button", { name: "Delete line 1" }));
        expect(layers.selection.line()).toBe(selected);
        expect(nameOf("Line 1")).toHaveAttribute("aria-pressed", "true");
    });

    it.each([
        ["its row", () => row("Line 2"), "Delete line 2"],
        ["the pane", pane, "Delete"],
    ])(
        "deleted from %s with the keyboard, focus goes to the next line's row; with the mouse, to the image",
        async (_, where, name) => {
            await withLines();
            const next = nameOf("Line 3");
            await press(within(where()).getByRole("button", { name }));
            expect(next).toHaveFocus();
            cleanup();

            const { layers } = await withLines();
            const button = within(where()).getByRole("button", { name });
            await fireEvent.pointerDown(button);
            await fireEvent.click(button);
            expect(layers.viewerContext.returnFocus).toHaveBeenCalled();
            await tick();
            expect(document.activeElement).toBe(document.body);
        },
    );

    it.each([
        ["its row", () => row("Line 2"), "Delete line 2"],
        ["the pane", pane, "Delete"],
    ])(
        "deleted from %s with the keyboard comes back with Ctrl+Z, and goes again with Ctrl+Y, without moving focus first",
        async (_, where, name) => {
            const { places } = await withLines();
            await press(within(where()).getByRole("button", { name }));
            const keys = (key: string) =>
                fireEvent.keyDown(document.activeElement!, {
                    key,
                    ctrlKey: true,
                });
            expect(await keys("z")).toBe(false);
            expect(places()).toEqual([0, 1, 2]);
            await keys("y");
            expect(places()).toEqual([0, -1, 1]);
        },
    );

    it("keeps the keys in the panel when Ctrl+Z takes away the row that has focus", async () => {
        const { layers, places } = await withLines();
        const line = new Line({ x: 0, y: 0 }, { x: 120, y: 0 }, 0);
        layers.distance.add(line);
        recordLineDrawn(
            layers.viewerContext.image.history,
            line,
            layers.distance,
        );
        await tick();
        nameOf("Line 4").focus();
        const keys = (key: string) =>
            fireEvent.keyDown(document.activeElement!, { key, ctrlKey: true });
        await keys("z");
        expect(layers.distance.lines).not.toContain(line);
        await keys("y");
        expect(layers.distance.lines).toContain(line);
        expect(places()).toEqual([0, 1, 2]);
    });

    it("leaves Ctrl+Z in a text field to the browser", async () => {
        const { places } = await withLines();
        await press(screen.getByRole("button", { name: "Delete line 2" }));
        const field = document.createElement("input");
        pane().append(field);
        expect(
            await fireEvent.keyDown(field, { key: "z", ctrlKey: true }),
        ).toBe(true);
        expect(places()).toEqual([0, -1, 1]);
    });
});

describe("deleting saved work", () => {
    const { ETDRS_GRID, POINTSET_REGISTRATION } =
        BUILTIN_VIEWER_FORM_SCHEMA_NAMES;
    afterEach(() => {
        segmentations.clear();
        formAnnotations.clear();
        formSchemasByName.clear();
    });

    it.each([
        ["segmentation", "Segmentations", /^Drusen segmentation/],
        ["grid", "Overlays", /^ETDRS grid/],
        ["registration", "Overlays", /^Registration \[21\]/],
    ] as const)(
        "a %s asks first, on Cancel, from each place that deletes it",
        async (kind, panel, rowName) => {
            mockWidth({ md: true, xlg: true });
            formSchemasByName.set(ETDRS_GRID, { id: 3 } as never);
            formSchemasByName.set(POINTSET_REGISTRATION, { id: 4 } as never);
            const segmentation = graderSegmentation(1, ME, "Drusen", {
                image_id: "img01",
            });
            segmentations.set(1, segmentation);
            reg(11, ME, {}, { form_schema_id: 3, image_id: "img01" });
            reg(21, ME, { img01: [{ x: 1, y: 1 }] });
            const ws = workspaceWith(1);
            for (const id of [
                "segmentations",
                "etdrs",
                "registration",
            ] as const)
                ws.setLayerSection(id, true);
            ws.setLayerSection("blend", false);
            const layers = layersContexts("img01");
            Object.assign(layers, {
                localizer: { locators: () => [] },
                projectionSources: [],
                scale: null,
                blend: {},
                pointTarget: { id: null },
            });
            Object.assign(layers.viewerContext, {
                keyboardCursor: { on: false },
                focus: vi.fn(),
            });
            const context = workspaceContext(ws);
            context.set("globalContext", layers.globalContext);
            ws.attachViewport(0, {
                zoomPercent: 100,
                zoomBy: vi.fn(),
                reset: vi.fn(),
                layers: layers as never,
            });
            renderFrame(ws, null, {}, context);
            if (panel !== "Segmentations")
                await fireEvent.click(
                    screen.getByRole("button", { name: panel }),
                );
            layers.selection.select(
                kind === "segmentation"
                    ? {
                          kind,
                          item: layers.segmentationContext.getSegmentationItem(
                              segmentation,
                          ),
                      }
                    : kind === "grid"
                      ? { kind, id: 11 }
                      : { kind: "pointset", id: 21 },
            );
            await tick();
            for (const place of [
                document.querySelector<HTMLElement>(
                    "[data-slot=selected-pane]",
                )!,
                ...(rowName
                    ? [screen.getByRole("group", { name: rowName })]
                    : []),
                document.querySelector<HTMLElement>(
                    "[data-slot=tool-options]",
                )!,
            ]) {
                await fireEvent.click(
                    within(place).getByRole("button", { name: /^Delete/ }),
                );
                const dialog = await screen.findByRole("dialog");
                const cancel = within(dialog).getByRole("button", {
                    name: "Cancel",
                });
                await waitFor(() => expect(cancel).toHaveFocus());
                await fireEvent.click(cancel);
                await waitFor(() =>
                    expect(screen.queryByRole("dialog")).toBeNull(),
                );
            }
            expect(segmentations.size + formAnnotations.size).toBe(3);
        },
    );
});

describe("Segment on the rail", () => {
    it("opens the Paint into list, whose Feature box keeps the focus a mouse click would give the image", async () => {
        mockWidth({ md: true, xlg: true });
        const ws = workspaceWith(1);
        const layers = layersContexts("img01");
        Object.assign(layers, {
            localizer: { locators: () => [] },
            projectionSources: [],
            drawTarget: { name: null, representation: null, reason: "None" },
        });
        Object.assign(layers.viewerContext, { keyboardCursor: { on: false } });
        const context = workspaceContext(ws);
        context.set("globalContext", layers.globalContext);
        ws.attachViewport(0, {
            zoomPercent: 100,
            zoomBy: vi.fn(),
            reset: vi.fn(),
            layers: layers as never,
        });
        renderFrame(ws, null, {}, context);
        const segment = screen.getByRole("button", { name: "Segment" });
        segment.focus();
        await fireEvent.click(segment, { detail: 1 });
        await new Promise((done) => requestAnimationFrame(done));
        expect(screen.getByRole("combobox", { name: "Feature" })).toHaveFocus();
        expect(
            screen.getByRole("listbox", { name: "Paint into" }),
        ).toBeInTheDocument();
    });
});

describe("Fixed and Moving in the registration view", () => {
    const bar = () =>
        document.querySelector<HTMLElement>("[data-slot=tool-options]")!;

    it("an empty or loading cell takes focus, which selects it; the empty one says what to pick and takes Esc and the tool letters", async () => {
        mockWidth({ md: true, xlg: true });
        const ws = workspaceWith(2);
        renderFrame(ws);
        ws.openRegistrationView(20, "img01", null);
        const moving = await screen.findByRole("group", {
            name: "Moving, empty",
        });
        expect(moving).toHaveTextContent(
            "Pick an image of OD in Images or the strip",
        );
        // The stand-in viewer has no handle, as while the image loads.
        const fixed = screen.getByRole("group", { name: /^Fixed/ });
        fixed.focus();
        expect(ws.registrationView?.target).toBe("fixed");
        moving.focus();
        expect(ws.registrationView?.target).toBe("moving");

        await fireEvent.keyDown(moving, { key: "z" });
        expect(ws.armedTool).toBe("zoom");
        await fireEvent.keyDown(moving, { key: "Escape" });
        expect(ws.armedTool).toBe("cursor");
        await fireEvent.keyDown(moving, { key: "Escape" });
        expect(ws.registrationView).toBeNull();
    });

    it("a mouse click on a button gives the keys back to an empty Moving", async () => {
        mockWidth({ md: true, xlg: true });
        const ws = workspaceWith(2);
        renderFrame(ws);
        ws.openRegistrationView(20, "img01", null);
        ws.setViewTarget("moving");
        const moving = await screen.findByRole("group", {
            name: "Moving, empty",
        });
        const reset = screen.getByRole("button", { name: "Reset view" });
        reset.focus();
        await fireEvent.click(reset, { detail: 1 });
        await waitFor(() => expect(moving).toHaveFocus());
    });

    it("row 2 asks for Moving while it is empty", async () => {
        mockWidth({ md: true, xlg: true });
        const ws = workspaceWith(2);
        renderFrame(ws);
        ws.openRegistrationView(20, "img01", null);
        await tick();
        expect(bar()).toHaveTextContent(
            "Pick an image of OD in Images or the strip to make it Moving",
        );
        ws.loadSelected("img02");
        await tick();
        expect(bar()).not.toHaveTextContent("to make it Moving");
    });

    it("a refused pick shows its reason on row 2 and in the selected cell", async () => {
        mockWidth({ md: true, xlg: true });
        const ws = workspaceWith(2);
        renderFrame(ws, null, {
            instanceFor: (id: string) =>
                instance(id, { laterality: id === "img02" ? "L" : "R" }),
        });
        ws.openRegistrationView(20, "img01", null);
        await fireEvent.dblClick(await screen.findByTestId("tile-img02"));
        const moving = screen.getByRole("group", { name: "Moving, empty" });
        expect(within(moving).getByText("Other eye")).toBeInTheDocument();
        expect(bar()).toHaveTextContent("Other eye");
    });
});

describe("R's list", () => {
    const { POINTSET_REGISTRATION } = BUILTIN_VIEWER_FORM_SCHEMA_NAMES;
    const pt = { x: 1, y: 2 };
    const bar = () =>
        document.querySelector<HTMLElement>("[data-slot=tool-options]")!;
    const field = () => screen.getByRole("combobox", { name: /^Registration/ });
    // This eye's images: img01 a CF of 2022 (the selected viewport), img02 an IR, img03 a CF of 2021.
    const images = () => [
        fakeImage("img02", { modality: "InfraredReflectance" }),
        fakeImage("img03", { modality: "ColorFundus", date: "2021-06-03" }),
    ];

    beforeEach(() => {
        mockWidth({ md: true, xlg: true });
        formSchemasByName.set(POINTSET_REGISTRATION, {
            id: 4,
            name: POINTSET_REGISTRATION,
        } as never);
    });
    afterEach(() => {
        formAnnotations.clear();
        formSchemasByName.clear();
    });

    /** Viewport 1 shows img01 with a real Workspace around stand-in viewers. */
    function renderWithLayers(
        over: Parameters<typeof layersContexts>[1] = {},
        task: TaskHeader | null = null,
    ) {
        const ws = workspaceWith(3);
        const layers = layersContexts("img01", { images: images(), ...over });
        Object.assign(layers, {
            localizer: { locators: () => [] },
            projectionSources: [],
            drawTarget: { name: null, representation: null, reason: null },
            pointTarget: {
                id: null,
                canEdit: false,
                // As MainViewer's R binding: an OCT volume, or no other image of this eye.
                reason: over.is3D
                    ? "Registration works on a fundus or en-face image. Select one."
                    : over.images?.length === 0
                      ? "Open a second image of this eye to register"
                      : null,
            },
        });
        Object.assign(layers.viewerContext, { keyboardCursor: { on: false } });
        const context = workspaceContext(ws);
        context.set("globalContext", layers.globalContext);
        ws.attachViewport(0, {
            zoomPercent: 100,
            zoomBy: vi.fn(),
            reset: vi.fn(),
            layers: layers as never,
        });
        const view = renderFrame(ws, task, {}, context);
        return { ws, layers, ...view };
    }

    const armR = () =>
        fireEvent.click(screen.getByRole("button", { name: "Registration" }));

    it("opens at once with focus in it, headed by this eye; each option names the images it links with their pairs, New last", async () => {
        reg(12, ME, {
            img01: [pt, pt, pt],
            img02: [pt, pt, null],
            img03: [pt, pt, pt],
        });
        reg(14, 7, { img02: [pt] });
        reg(15, ME, { img01: [pt] }, { laterality: "L" }); // the other eye
        const { container } = renderWithLayers();
        await armR();
        await tick();
        expect(field()).toHaveFocus();
        expect(field()).toHaveAttribute("aria-expanded", "true");
        expect(field()).toHaveTextContent("Choose a registration");
        const list = screen.getByRole("listbox");
        expect(within(list).getByText("This eye · OD")).toBeInTheDocument();
        const options = within(list).getAllByRole("option");
        expect(options).toHaveLength(3);
        expect(options[0]).toHaveAccessibleName("Registration 12 · OD");
        expect(options[0]).toHaveAccessibleDescription("IR (2), CF 2021 (3)");
        expect(options[1]).toHaveAccessibleName("Registration 14 · OD");
        expect(options[1]).toHaveAccessibleDescription(
            "Grader 7 · read only · IR (0)",
        );
        expect(options[2]).toHaveAccessibleName("New registration");
        const advice =
            "Pick a registration of OD to open it in the registration view, or start a new one";
        expect(bar()).toHaveTextContent(advice);
        expect(field()).toHaveAccessibleDescription(advice);
        await expectNoAxeViolations(container);
    });

    it("with no registration of this eye, row 2 says to start one from viewport 1's image", async () => {
        renderWithLayers();
        await armR();
        await tick();
        expect(bar()).toHaveTextContent(
            "Start a new registration · Fixed is viewport 1's image",
        );
    });

    it("on an OCT volume stays closed and greyed, and row 2 says why", async () => {
        renderWithLayers({ is3D: true });
        await armR();
        await tick();
        expect(field()).toHaveAttribute("aria-expanded", "false");
        expect(field()).toBeDisabled();
        expect(bar()).toHaveTextContent(
            "Registration works on a fundus or en-face image. Select one.",
        );
    });

    it("a pick opens the view on this image and the one with the most pairs, names it in the header and the view, and focuses Fixed", async () => {
        reg(12, ME, {
            img01: [pt, pt, pt],
            img02: [pt, null, null],
            img03: [pt, pt, pt],
        });
        const { ws, container } = renderWithLayers({}, taskHeader());
        await armR();
        await tick();
        await fireEvent.pointerUp(
            screen.getByRole("option", { name: "Registration 12 · OD" }),
        );
        await tick();
        expect(ws.registrationView).toMatchObject({
            id: 12,
            fixed: "img01",
            moving: "img03",
        });
        const header = screen.getByRole("banner");
        expect(header).toHaveTextContent(
            /EyeNED.*Set 1234 of 5000\s*\/\s*Registration view/,
        );
        expect(
            screen.getByRole("main").querySelector("[data-slot=view-name]"),
        ).toHaveTextContent("Registration view");
        expect(document.activeElement).toBe(
            screen.getByRole("group", { name: /^Fixed/ }),
        );
        await expectNoAxeViolations(container);
    });

    it("with no points on this image the view opens on the registration's best pair among the open images", async () => {
        reg(12, ME, { img02: [pt, pt], img03: [pt, pt] });
        const { ws } = renderWithLayers();
        await armR();
        await tick();
        await fireEvent.pointerUp(
            screen.getByRole("option", { name: "Registration 12 · OD" }),
        );
        expect(ws.registrationView).toMatchObject({
            fixed: "img02",
            moving: "img03",
        });
    });

    it("another grader's registration opens the same way, read only", async () => {
        reg(14, 7, { img01: [pt], img02: [pt] });
        const { ws } = renderWithLayers();
        await armR();
        await tick();
        await fireEvent.pointerUp(
            screen.getByRole("option", { name: "Registration 14 · OD" }),
        );
        await tick();
        expect(ws.registrationView).toMatchObject({
            id: 14,
            fixed: "img01",
            moving: "img02",
        });
        expect(field()).toHaveTextContent("Registration 14 · OD · read only");
    });

    it("in the view R opens no list; its list switches the registration, keeping Fixed", async () => {
        reg(12, ME, { img01: [pt], img02: [pt] });
        reg(13, ME, { img01: [pt, pt], img03: [pt, pt] });
        const { ws } = renderWithLayers();
        await armR();
        await tick();
        await fireEvent.pointerUp(
            screen.getByRole("option", { name: "Registration 12 · OD" }),
        );
        await tick();
        // R again in the view: back to the Cursor, then R, and no list opens.
        await armR();
        await armR();
        await tick();
        expect(ws.armedTool).toBe("registration");
        expect(field()).toHaveAttribute("aria-expanded", "false");
        expect(field()).toHaveTextContent("Registration 12 · OD");
        // Carbon's keys: ArrowDown opens the list, arrows move, Enter picks.
        field().focus();
        await fireEvent.keyDown(field(), { key: "ArrowDown" });
        await fireEvent.pointerUp(
            await screen.findByRole("option", { name: "Registration 13 · OD" }),
        );
        expect(ws.registrationView).toMatchObject({
            id: 13,
            fixed: "img01",
            moving: "img03",
        });
    });

    it("with only one image of this eye open, New registration is off with its reason, and row 2 warns the same", async () => {
        reg(12, ME, { img01: [pt] });
        const { ws } = renderWithLayers({ images: [] });
        await armR();
        await tick();
        // The list still opens: this eye's registrations can be picked.
        expect(field()).toHaveAttribute("aria-expanded", "true");
        const reason = "Open a second image of this eye to register";
        const option = screen.getByRole("option", { name: "New registration" });
        expect(option).toHaveAttribute("aria-disabled", "true");
        expect(option).toHaveAccessibleDescription(reason);
        expect(bar()).toHaveTextContent(reason);
        expect(ws.warning).toBe(reason);
    });

    it("New registration opens the view at once on this image, Moving empty and focused, named New registration, with nothing saved", async () => {
        const { ws, container } = renderWithLayers();
        await armR();
        await tick();
        await fireEvent.pointerUp(
            screen.getByRole("option", { name: "New registration" }),
        );
        await tick();
        expect(ws.registrationView).toMatchObject({
            id: null,
            fixed: "img01",
            moving: null,
            target: "moving",
        });
        expect(document.activeElement).toBe(
            screen.getByRole("group", { name: "Moving, empty" }),
        );
        expect(field()).toHaveTextContent("New registration");
        expect(formAnnotations.size).toBe(0);
        await expectNoAxeViolations(container);
    });

    it("in the view, New registration starts one from this Fixed", async () => {
        reg(12, ME, { img01: [pt], img02: [pt] });
        const { ws } = renderWithLayers();
        await armR();
        await tick();
        await fireEvent.pointerUp(
            screen.getByRole("option", { name: "Registration 12 · OD" }),
        );
        await tick();
        field().focus();
        await fireEvent.keyDown(field(), { key: "ArrowDown" });
        await fireEvent.pointerUp(
            await screen.findByRole("option", { name: "New registration" }),
        );
        await tick();
        expect(ws.registrationView).toMatchObject({
            id: null,
            fixed: "img01",
            moving: null,
            target: "moving",
        });
        expect(document.activeElement).toBe(
            screen.getByRole("group", { name: "Moving, empty" }),
        );
    });
});
