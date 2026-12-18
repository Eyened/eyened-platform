<!--
@component
Names the segmentations, ETDRS grids and registrations that couldn't save, over the bottom right of the images. It stays until closed or until they have saved, and Show leads to Retry. Each press of Show goes to the next one. Forms, comments and the status show a failure where they are edited.
-->
<script lang="ts">
    import { Button } from "$lib/components/ui/button/index.js";
    import { InlineNotification } from "$lib/components/ui/inline-notification/index.js";
    import {
        saveTracker,
        type RevealItem,
        type Saver,
    } from "$lib/saving/saveTracker.svelte";
    import { getContext } from "svelte";
    import type { Workspace } from "./workspace.svelte";

    const workspace = getContext<Workspace>("workspace");

    function itemName(item: RevealItem): string {
        if (item.kind === "segmentation") return item.segmentation.feature.name;
        if (item.kind === "new registration") return "New registration";
        return item.kind === "grid"
            ? "ETDRS grid"
            : `Registration [${item.id}]`;
    }

    /** The object and the viewport that shows its image now, if any: "Drusen, viewport 3"; in the registration view, its cell: "Registration [20], Moving". */
    function nameOf({ target }: Saver): string | null {
        if (target.to !== "layers") return null;
        const name = itemName(target.item);
        const view = workspace.registrationView;
        const cell =
            view?.fixed === target.imageId
                ? "Fixed"
                : view?.moving === target.imageId
                  ? "Moving"
                  : null;
        if (cell) return `${name}, ${cell}`;
        const position = workspace.slots.findIndex(
            (slot) => slot.imageId === target.imageId,
        );
        return position === -1
            ? name
            : `${name}, viewport\u00a0${position + 1}`;
    }

    const failed = $derived(
        saveTracker.failed.filter((saver) => saver.target.to === "layers"),
    );
    // What the toast held when it was closed, by group; an object leaves the list once it saves.
    let closed: string[] = $state.raw([]);
    $effect(() => {
        const left = closed.filter((group) =>
            failed.some((saver) => saver.group === group),
        );
        if (left.length < closed.length) closed = left;
    });
    const shown = $derived(
        failed.filter((saver) => !closed.includes(saver.group)),
    );
    const names = $derived(shown.map(nameOf));
    // In the registration view row 2 speaks for its registration's failed save, so a toast about only that one is silent.
    const quiet = $derived(
        shown.length > 0 &&
            shown.every((saver) => saver === workspace.viewSaver),
    );

    // Where focus was before it entered the toast; closing returns it there.
    let returnTo: HTMLElement | null = null;
    function onfocusin(e: FocusEvent & { currentTarget: HTMLElement }) {
        const from = e.relatedTarget as HTMLElement | null;
        if (!e.currentTarget.contains(from)) returnTo = from;
    }

    function close() {
        if (returnTo?.isConnected) returnTo.focus();
        closed = [...closed, ...shown.map((saver) => saver.group)];
    }
</script>

<!-- Always mounted, so screen readers announce the toast when it appears or changes. 288 px is Carbon's toast width. -->
<div
    role="status"
    aria-live={quiet ? "off" : undefined}
    class="w-72 max-w-full self-end"
>
    {#if shown.length > 0}
        <InlineNotification
            class="wrap-anywhere shadow-popover *:data-[slot=alert-description]:block *:data-[slot=alert-description]:whitespace-pre-line *:data-[slot=alert-title]:block"
            title="Couldn't save {names.length === 1
                ? names[0]
                : `${names.length} items`}"
            subtitle={names.length === 1
                ? "The latest changes aren't saved yet."
                : names.join("\n")}
            role="none"
            {onfocusin}
            onclose={close}
        >
            <Button
                variant="outline"
                size="sm"
                class="mt-4"
                onclick={() => saveTracker.revealNext(shown)}>Show</Button
            >
        </InlineNotification>
    {/if}
</div>
