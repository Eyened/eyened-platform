<!--
@component
Blend's list in row 1, open as long as Blend is armed. A pick draws the image into the selected viewport: a new blend starts in the two-image mode used last, a running one keeps its mode. Series, the last entry, starts a series or switches to one. Then the Cursor is armed with the blend selected. Closing the list arms the Cursor and changes no blend.
-->
<script lang="ts">
    import type { WithEntry } from "$lib/layers/blendLists";
    import BlendWith from "$lib/layers/pane/BlendWith.svelte";
    import { getContext, onDestroy } from "svelte";
    import type { LayersTarget, Workspace } from "../workspace.svelte";

    let {
        layers,
        entries,
        describedBy,
    }: {
        /** The selected viewport's. */
        layers: LayersTarget;
        entries: readonly WithEntry[];
        /** Row 2's text, which says what a pick does. */
        describedBy: string;
    } = $props();
    const workspace = getContext<Workspace>("workspace");

    function pick(entry: WithEntry) {
        const { blend } = layers;
        const starts = !blend.active || blend.mode === "series";
        blend.setWith(entry.imageId, entry.registrationId);
        if (starts) blend.setMode(workspace.blendMode);
        finish(`Blended with ${blend.shortNameOf(blend.other!)} and selected`);
    }

    function series() {
        layers.blend.setMode("series");
        layers.blend.hidden = false;
        // ASSUMPTION: the wording.
        finish("Blended as a series and selected");
    }

    /** Hands back to the Cursor with the blend selected, and says what was made. */
    function finish(said: string) {
        const { blend, selection, viewerContext } = layers;
        workspace.arm("cursor");
        selection.select({ kind: "blend", blend });
        void workspace.focusImages(viewerContext);
        void workspace.announce(said);
    }

    function close() {
        // Before the field goes, or the bar gives the focus to another of its controls.
        if (document.activeElement?.closest('[data-stop="target"]'))
            void workspace.focusImages(layers.viewerContext);
        workspace.arm("cursor");
    }

    /** The list closes on Tab with the focus in the viewport, from where Shift+Tab would go on to the viewport before it and select that one. */
    function onkeydowncapture(e: KeyboardEvent) {
        if (
            e.key !== "Tab" ||
            !e.shiftKey ||
            !(e.target as Element).closest('[data-stop="target"]')
        )
            return;
        // The list ignores a prevented key.
        e.preventDefault();
        close();
    }

    // A press that closed the list can leave the focus nowhere or on Blend's button: the keys go to the selected viewport.
    onDestroy(() =>
        requestAnimationFrame(() => {
            const at = document.activeElement;
            if (at === document.body || at?.closest('[data-stop="blend"]'))
                workspace.selectedViewport?.layers?.viewerContext.focus();
        }),
    );
</script>

<svelte:window {onkeydowncapture} />

<BlendWith
    blend={layers.blend}
    viewerContext={layers.viewerContext}
    {entries}
    {describedBy}
    bind:open={
        () => workspace.isArmed("blend"),
        // A pick has armed the Cursor before its list closes.
        (on) => {
            if (!on && workspace.isArmed("blend")) close();
        }
    }
    onpick={pick}
    onseries={series}
/>
