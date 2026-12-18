<!--
@component
One viewer of the registration view: a title line over the viewer. Fixed and Moving take tools and focus makes them the target; the Blend takes only the Cursor, and its Hide overlays starts pressed. Page Down leaves the view, and so does Esc once nothing else is left to take back.
Fixed or Moving without a viewer (empty, or while its image loads) takes focus itself, with Esc and the tool letters, so a click or Tab can make it the target.
-->
<script lang="ts">
    import {
        getContext,
        setContext,
        tick,
        untrack,
        type Snippet,
    } from "svelte";
    import RefusalNote from "./RefusalNote.svelte";
    import { windowKey } from "./tools/keymap";
    import {
        VIEW_POSITIONS,
        type ViewRole,
        type Workspace,
    } from "./workspace.svelte";

    let {
        role,
        imageId,
        title,
        note = "",
        pickText = "",
        viewer,
    }: {
        role: ViewRole;
        imageId: string | null;
        title: string;
        /** Says why, after the title. */
        note?: string;
        /** What an empty cell says. */
        pickText?: string;
        viewer: Snippet<[string]>;
    } = $props();

    const workspace = getContext<Workspace>("workspace");
    // The viewer inside attaches its handle here and reads its role.
    // A cell's role never changes while it is mounted.
    setContext("viewportPosition", () => VIEW_POSITIONS[role]);
    // The viewport keeps its Hide overlays toggle, so another image here doesn't show them again.
    // The Blend's is the workspace's, so the grader's choice outlasts the view.
    const ownHideToggle = $state({ on: false });
    setContext(
        "hideToggle",
        untrack(() => role) === "blend"
            ? workspace.blendHideToggle
            : ownHideToggle,
    );
    let hovered = $state(false);
    let focused = $state(false);
    // As in the grid; Blend is never the target, so focus in it counts too.
    setContext("viewportInUse", () => targeted || hovered || focused);
    setContext(
        "registrationViewRole",
        untrack(() => role),
    );
    const targeted = $derived(workspace.registrationView?.target === role);
    const position = untrack(() => VIEW_POSITIONS[role]);
    // Without a viewer, the cell takes focus and the keys a viewer would.
    const standsIn = $derived(
        role !== "blend" && !workspace.handleAt(position),
    );
    const name = $derived(
        !imageId ? `${title}, empty` : note ? `${title}, ${note}` : title,
    );

    function onfocusin() {
        focused = true;
        if (role !== "blend") workspace.setViewTarget(role);
    }

    function onfocusout(e: FocusEvent) {
        focused = (e.currentTarget as Node).contains(
            e.relatedTarget as Node | null,
        );
    }

    const focusGrid = () =>
        workspace.selectedViewport?.layers?.viewerContext.focus();

    async function onkeydown(e: KeyboardEvent) {
        const own = standsIn && e.target === e.currentTarget;
        if (own && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
            if (e.key === "Escape") {
                e.preventDefault();
                workspace.escape();
            } else windowKey(workspace, e.key.toLowerCase());
        }
        // The viewer inside has handled Esc already; its last step leaves the view.
        if (e.key === "Escape" && !workspace.registrationView) {
            await tick();
            focusGrid();
        }
        if (e.key !== "PageDown") return;
        e.preventDefault();
        const id = workspace.registrationView?.id;
        workspace.closeRegistrationView();
        await tick();
        // Focus goes back to the row's ›, else, with Display not shown, to the grid's selected viewer.
        document
            .querySelector<HTMLElement>(`[data-open-registration="${id}"]`)
            ?.focus();
        if (document.activeElement === document.body) focusGrid();
    }
</script>

<!-- Without a viewer the cell is the Tab stop that takes the keys, as a viewer is. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_no_noninteractive_tabindex -->
<div
    role="group"
    aria-label={name}
    data-view-cell={role}
    tabindex={standsIn ? 0 : undefined}
    aria-current={targeted ? "true" : undefined}
    class="cell"
    class:targeted
    onpointerenter={() => (hovered = true)}
    onpointerleave={() => (hovered = false)}
    {onfocusin}
    {onfocusout}
    {onkeydown}
>
    <p class="title px-2 text-body-compact-01 text-text-primary">
        {title}{#if note}<span class="text-text-secondary">{` · ${note}`}</span
            >{/if}
    </p>
    <div class="body">
        {#if imageId}
            {#key imageId}{@render viewer(imageId)}{/key}
        {:else}
            <p class="p-4 text-body-compact-01 text-text-secondary">
                {pickText}
            </p>
        {/if}
        <!-- A refused pick from Images or the strip. -->
        <div class="note"><RefusalNote at={position} /></div>
    </div>
</div>

<style>
    /* The targeted and focus rings copy ViewportFrame's: pseudo-elements above the viewer's layers.
       No background: the image draws on the shared canvas behind the cell. */
    .cell {
        position: relative;
        display: flex;
        flex-direction: column;
        min-width: 0;
        min-height: 0;
        box-shadow: 0 0 0 1px var(--color-border-subtle-01);
    }
    .cell::after {
        content: "";
        position: absolute;
        inset: 0;
        pointer-events: none;
        z-index: 3;
    }
    .cell.targeted::after {
        box-shadow: inset 0 0 0 2px var(--color-border-interactive);
    }
    /* An empty or loading cell takes focus itself. */
    .cell:focus-visible {
        outline: none;
    }
    .cell:focus-visible::before,
    .cell:has(:focus-visible)::before {
        content: "";
        position: absolute;
        inset: 2px;
        outline: 2px solid var(--color-focus);
        outline-offset: -2px;
        pointer-events: none;
        z-index: 3;
    }
    .title {
        flex: none;
        background: var(--color-layer-01);
        padding-block: 0.25rem;
        overflow-wrap: anywhere;
    }
    .body {
        position: relative;
        display: flex;
        flex: 1;
        min-height: 0;
    }
    .note {
        position: absolute;
        top: 0.5rem;
        inset-inline: 0.5rem;
        pointer-events: none;
    }
</style>
