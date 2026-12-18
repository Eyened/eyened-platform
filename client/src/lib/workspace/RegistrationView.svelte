<!--
@component
The registration view, in place of the hidden grid: its name, then Fixed and Moving side by side above their Blend.
-->
<script lang="ts">
    import { getContext, type Snippet } from "svelte";
    import { titleText, type ViewportTitle } from "./imageMeta";
    import ShapeJoin from "carbon-icons-svelte/lib/ShapeJoin.svelte";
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
    const eye = $derived(titleFor(view.fixed)?.eye);
    const pickText = $derived(
        `Pick an image${eye ? ` of ${eye}` : ""} in Images or the strip`,
    );
</script>

<!-- The view's name; the view's bar grows around it. -->
<p
    data-view-name
    class="name flex items-center gap-2 px-2 text-body-compact-01 text-text-primary"
>
    <ShapeJoin aria-hidden="true" />Registration view
</p>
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

<style>
    .name {
        position: absolute;
        inset: 0 0 auto;
        height: 2rem;
    }
    .view {
        position: absolute;
        inset: 2rem 0 0;
        display: grid;
        grid-template-columns: 1fr 1fr;
        grid-template-rows: 1fr 1fr;
    }
    .view > :global(:last-child) {
        grid-column: 1 / span 2;
    }
</style>
