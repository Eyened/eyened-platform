import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, waitFor, within } from "@testing-library/svelte";
import {
    formAnnotations,
    formSchemas,
    instances,
} from "$lib/data/stores.svelte";
import { formWindow } from "./formWindow.svelte";
import { pointArming } from "./pointArming.svelte";
import { imageAbout, storeForm } from "./testForms";
import { workspaceWith } from "$lib/workspace/testUtils";

// A form window with a document of its own, as the pop-up has.
function openForm() {
    storeForm("ImageInstance", {
        image_id: "a",
        form_data: {
            drusen: [
                { x: 5, y: 5 },
                { x: 9, y: 9 },
            ],
        },
    });
    formSchemas.set(91, {
        ...formSchemas.get(91)!,
        schema: {
            type: "object",
            properties: {
                drusen: {
                    "x-eyened-widget": "keypoint",
                    title: "Drusen",
                    type: "array",
                    items: {
                        type: "object",
                        properties: {
                            x: { type: "number" },
                            y: { type: "number" },
                            size: {
                                type: "string",
                                enum: ["small", "large"],
                            },
                        },
                        required: ["x", "y"],
                    },
                },
                type: {
                    type: "string",
                    title: "Drusen type",
                    enum: [
                        "none",
                        "hard",
                        "soft",
                        "cuticular",
                        "mixed",
                        "other",
                    ],
                },
                notes: { type: "string", title: "Notes" },
            },
        },
    } as never);
    instances.set("a", imageAbout("a") as never);
    const frame = document.body.appendChild(document.createElement("iframe"));
    const win = frame.contentWindow!;
    // jsdom takes no signal of another window's kind, as a browser does.
    const listen = win.addEventListener.bind(win);
    win.addEventListener = (type: string, listener: never) =>
        listen(type, listener);
    vi.spyOn(window, "open").mockReturnValue(win);
    formWindow.open(formAnnotations.get(9101)!, {
        source: "panel",
        canEdit: true,
        from: "viewer",
        contexts: new Map<string, unknown>([
            ["globalContext", { user: { id: 5 } }],
            ["workspace", workspaceWith(1)],
        ]),
    });
    return within(win.document.body);
}

afterEach(() => {
    formWindow.release();
    document.querySelector("iframe")?.remove();
    formAnnotations.clear();
    formSchemas.clear();
    instances.clear();
    vi.restoreAllMocks();
});

const escape = (el: Element) => fireEvent.keyDown(el, { key: "Escape" });

it("Esc in the form window stops placing, but first closes a list, a dialog or a point's editor that is open there", async () => {
    const form = openForm();
    await fireEvent.click(
        await form.findByRole("button", { name: "Place points" }),
    );
    const session = pointArming.session;
    expect(session).not.toBeNull();

    const kind = form.getByRole("button", { name: /^Drusen type/ });
    await fireEvent.keyDown(kind, { key: "Enter" });
    await form.findByRole("listbox");
    await escape(kind);
    await waitFor(() => expect(form.queryByRole("listbox")).toBeNull());
    expect(pointArming.session).toBe(session);

    await fireEvent.click(form.getByRole("button", { name: "Remove all" }));
    await escape(await form.findByRole("dialog"));
    await waitFor(() => expect(form.queryByRole("dialog")).toBeNull());
    expect(pointArming.session).toBe(session);

    await fireEvent.click(form.getByRole("button", { name: /^Point\s*2/ }));
    const size = form.getByRole("button", { name: /^size/ });
    await fireEvent.keyDown(size, { key: "Enter" });
    await form.findByRole("listbox");
    await escape(size);
    await waitFor(() => expect(form.queryByRole("listbox")).toBeNull());
    expect(form.queryByRole("spinbutton", { name: "x" })).not.toBeNull();
    expect(pointArming.session).toBe(session);
    await escape(form.getByRole("spinbutton", { name: "x" }));
    expect(form.queryByRole("spinbutton", { name: "x" })).toBeNull();
    expect(pointArming.session).toBe(session);

    await escape(form.getByRole("button", { name: "Stop placing" }));
    expect(pointArming.session).toBeNull();
    // A text field with nothing open has no use for Esc either.
    await fireEvent.click(form.getByRole("button", { name: "Place points" }));
    await escape(form.getByRole("textbox", { name: "Notes" }));
    expect(pointArming.session).toBeNull();
});

it("Esc in the form window leaves a placed point drawn", async () => {
    const form = openForm();
    await fireEvent.click(
        await form.findByRole("button", { name: "Place points" }),
    );
    // As a one-point question ends.
    pointArming.finish();
    const { drawn } = pointArming;
    await escape(form.getByRole("textbox", { name: "Notes" }));
    expect(drawn).not.toBeNull();
    expect(pointArming.drawn).toBe(drawn);
});

it("Esc in Edit tags gives the focus back to its button in the form window", async () => {
    const form = openForm();
    const button = await form.findByRole("button", { name: "Edit tags" });
    button.focus();
    await fireEvent.click(button);
    const dialog = await form.findByRole("dialog", { name: "Edit tags" });
    // The pop-up's document has a focus of its own.
    const focused = () => button.ownerDocument.activeElement!;
    await waitFor(() => expect(dialog.contains(focused())).toBe(true));
    await escape(focused());
    await waitFor(() => expect(focused()).toBe(button));
});
