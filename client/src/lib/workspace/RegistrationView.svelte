<!--
@component
The registration view, in place of the hidden grid: its bar, then Fixed and Moving side by side above their Blend.
-->
<script lang="ts">
    import { getContext, untrack, type Snippet } from "svelte";
    import { formAnnotations } from "$lib/data/stores.svelte";
    import {
        dropFormAnnotationSaver,
        formAnnotationSavers,
    } from "$lib/saving/formAnnotationSavers";
    import { saveTracker } from "$lib/saving/saveTracker.svelte";
    import { titleText, type ViewportTitle } from "./imageMeta";
    import RegistrationViewBar from "./RegistrationViewBar.svelte";
    import ViewCell from "./ViewCell.svelte";
    import type { Workspace } from "./workspace.svelte";
    import { GRID_GAP } from "./workspaceRules";

    let {
        viewer,
        titleFor,
    }: {
        viewer: Snippet<[string]>;
        titleFor: (imageId: string) => ViewportTitle | null;
    } = $props();

    const workspace = getContext<Workspace>("workspace");
    // ViewportGrid mounts this only while the view is open.
    const view = $derived(workspace.registrationView!);
    // Both images are the same patient's eye, so the name leaves the patient out.
    const nameOf = (id: string | null) => {
        const title = id ? titleFor(id) : null;
        return title
            ? titleText({ ...title, patient: "", demographics: "" })
            : "";
    };
    // The registration deleted elsewhere: the view leaves by the one rule. Only once it was stored, as a New registration isn't yet.
    let stored: number | null = null;
    $effect(() => {
        const id = workspace.registrationView?.id ?? null;
        if (id !== null && formAnnotations.has(id)) stored = id;
        else if (id !== null && id === stored)
            untrack(() => workspace.closeRegistrationView());
    });
    // Deleted in another window: this window finds out when a save is answered 404. Taking it out here closes the view, above.
    $effect(() => {
        const id = workspace.registrationView?.id ?? null;
        if (id === null || !formAnnotationSavers.get(id)?.gone) return;
        untrack(() => {
            dropFormAnnotationSaver(id);
            formAnnotations.delete(id);
            // The change is lost, so the header doesn't go back to "Saved".
            if (!saveTracker.firstUnsaved()) saveTracker.edited = false;
        });
    });
    // A pair's note, or a failed change's warning, goes once a save of the registration works: Retry, the next pair or a move.
    $effect(() => {
        const view = workspace.registrationView;
        if (
            (view?.failed || view?.changeFailed) &&
            !workspace.viewSaver?.failed
        )
            untrack(() => workspace.endPairFailure(false));
    });
    const eye = $derived(titleFor(view.fixed)?.eye);
    const pickText = $derived(
        `Pick an image${eye ? ` of ${eye}` : ""} in Images or the strip`,
    );
</script>

<div class="frame">
    <RegistrationViewBar {titleFor} />
    <div class="view" style="gap: {GRID_GAP}px;">
        <ViewCell
            role="fixed"
            imageId={view.fixed}
            title="Fixed · {nameOf(view.fixed)}"
            {viewer}
        />
        <ViewCell
            role="moving"
            imageId={view.moving}
            title={view.moving ? `Moving · ${nameOf(view.moving)}` : "Moving"}
            {pickText}
            {viewer}
        />
        <ViewCell
            role="blend"
            imageId={view.fixed}
            title="Blend · {nameOf(view.fixed)}{view.moving
                ? ` + ${nameOf(view.moving)}`
                : ''}"
            note="place points in Fixed or Moving"
            {viewer}
        />
    </div>
</div>

<style>
    .frame {
        position: absolute;
        inset: 0;
        display: flex;
        flex-direction: column;
    }
    .view {
        flex: 1;
        min-height: 0;
        display: grid;
        grid-template-columns: 1fr 1fr;
        grid-template-rows: 1fr 1fr;
    }
    .view > :global(:last-child) {
        grid-column: 1 / span 2;
    }
</style>
