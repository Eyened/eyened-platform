<!--
@component
One viewport: title bar, selection, empty state and title-bar drag. The image viewer comes in as a snippet.
-->
<script lang="ts">
    import { Button } from "$lib/components/ui/button/index.js";
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import { InlineLoading } from "$lib/components/ui/inline-loading/index.js";
    import * as Tooltip from "$lib/components/ui/tooltip/index.js";
    import { formWindow } from "$lib/forms/formWindow.svelte";
    import Close from "carbon-icons-svelte/lib/Close.svelte";
    import Document from "carbon-icons-svelte/lib/Document.svelte";
    import ImageIcon from "carbon-icons-svelte/lib/Image.svelte";
    import OverlayIcon from "carbon-icons-svelte/lib/Overlay.svelte";
    import Maximize from "carbon-icons-svelte/lib/Maximize.svelte";
    import Minimize from "carbon-icons-svelte/lib/Minimize.svelte";
    import { getContext, setContext, tick, type Snippet } from "svelte";
    import { IMAGE_MIME, SLOT_MIME } from "./dragTypes";
    import { titleText, type ViewportTitle } from "./imageMeta";
    import OverflowMenu from "./OverflowMenu.svelte";
    import type { Workspace } from "./workspace.svelte";
    import type { Slot } from "./workspaceRules";

    let {
        id,
        position,
        slot,
        title,
        mode,
        style,
        viewer,
        onchooseimage,
    }: {
        id: string;
        position: number;
        slot: Slot;
        title: ViewportTitle | null;
        mode: "grid" | "big" | "tile" | "hidden";
        style: string;
        viewer: Snippet<[string]>;
        onchooseimage: () => void;
    } = $props();

    const workspace = getContext<Workspace>("workspace");
    // The viewer inside attaches its zoom and reset to this position.
    setContext("viewportPosition", () => position);
    // The viewport keeps its Hide overlays toggle, so another image here doesn't show them again.
    const hideToggle = $state({ on: false });
    setContext("hideToggle", hideToggle);
    const selected = $derived(workspace.selected === position);
    const highlighted = $derived(
        slot.imageId !== null &&
            workspace.highlightedImages.includes(slot.imageId),
    );
    const maximised = $derived(workspace.maximised === position);
    // ASSUMPTION: the selected viewport's controls follow it in Tab order (plan decision 2).
    const tab = $derived(selected ? 0 : -1);
    const shownTitle = $derived(slot.imageId ? title : null);
    // The viewport's own addition, e.g. "· blended with FAF · 2024-03-12"; shown in the title and its tooltip, not in the viewport's name.
    const titleSuffix = $derived(
        workspace.handleAt(position)?.titleSuffix ?? null,
    );
    const tooltipText = $derived(
        [
            shownTitle ? titleText(shownTitle) : "",
            titleSuffix?.rest ?? "",
            titleSuffix?.twin ? ` ${titleSuffix.twin}` : "",
        ].join(""),
    );
    const emptyTitle = $derived(workspace.loaded ? "Empty" : "Loading…");
    const name = $derived(
        `Viewport ${position + 1}: ${shownTitle ? titleText(shownTitle) : emptyTitle}`,
    );
    let dropTarget = $state(false);
    let zone: "show" | "overlay" = $state("show");
    // "Overlay" only for a strip tile with pairs in this viewport's current registration.
    const overlayable = $derived(
        dropTarget &&
            workspace.draggedImageId !== null &&
            (workspace
                .handleAt(position)
                ?.layers?.blend.canOverlay(workspace.draggedImageId) ??
                false),
    );
    let titleOpen = $state(false);

    function onfocusin(e: FocusEvent) {
        workspace.select(position);
        // A press focuses the viewport too; only keyboard focus opens the title tooltip.
        if (shownTitle && (e.target as Element).matches(":focus-visible"))
            titleOpen = true;
    }

    function onfocusout(e: FocusEvent) {
        if (!(e.currentTarget as Node).contains(e.relatedTarget as Node | null))
            titleOpen = false;
    }

    async function onkeydown(e: KeyboardEvent) {
        if (e.key !== "PageUp" && e.key !== "PageDown") return;
        const delta = e.key === "PageUp" ? -1 : 1;
        const frame = e.currentTarget as HTMLElement;
        if (e.shiftKey) workspace.turnPage(workspace.page + delta);
        else workspace.stepFrameSet(delta);
        e.preventDefault();
        // A new image rebuilds the viewer and drops its focus; focus moves to the new viewer, or to Choose an image.
        await tick();
        if (!frame.contains(document.activeElement)) {
            frame
                .querySelector<HTMLElement>(".body [tabindex], .body button")
                ?.focus();
            // The title bar already shows the new image; the tooltip would cover the viewport above.
            titleOpen = false;
        }
    }

    function onclick(e: MouseEvent) {
        if (mode !== "tile" || (e.target as Element).closest("button")) return;
        workspace.setMaximised(position);
    }

    function choose() {
        workspace.select(position);
        onchooseimage();
    }

    function ondragstart(e: DragEvent) {
        if (!slot.imageId || !e.dataTransfer) {
            e.preventDefault();
            return;
        }
        e.dataTransfer.setData(SLOT_MIME, String(position));
        e.dataTransfer.effectAllowed = "move";
    }

    function accepts(e: DragEvent): boolean {
        const types = e.dataTransfer?.types ?? [];
        return types.includes(SLOT_MIME) || types.includes(IMAGE_MIME);
    }

    function ondragover(e: DragEvent) {
        if (!accepts(e)) return;
        e.preventDefault();
        dropTarget = true;
    }

    function ondragleave(e: DragEvent) {
        if (
            !(e.currentTarget as Node).contains(e.relatedTarget as Node | null)
        ) {
            dropTarget = false;
            zone = "show";
        }
    }

    function ondrop(e: DragEvent) {
        const overlay = overlayable && zone === "overlay";
        dropTarget = false;
        zone = "show";
        workspace.draggedImageId = null;
        const data = e.dataTransfer;
        if (!data) return;
        const from = data.getData(SLOT_MIME);
        const imageId = data.getData(IMAGE_MIME);
        if (from !== "") {
            e.preventDefault();
            workspace.swap(Number(from), position);
        } else if (imageId) {
            e.preventDefault();
            const blend = workspace.handleAt(position)?.layers?.blend;
            if (overlay && blend) blend.overlayWith(imageId);
            else workspace.load(position, imageId);
            workspace.select(position);
        }
    }
</script>

<!-- A strip tile's click is a shortcut for its Maximise button; the frame forwards keys from the viewer inside it. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
    {id}
    role="group"
    aria-label={name}
    aria-describedby={shownTitle?.demographicsText
        ? `${id}-demographics`
        : undefined}
    aria-current={selected ? "true" : undefined}
    data-mode={mode}
    class="frame"
    class:selected
    class:drop-target={dropTarget}
    {style}
    onpointerdowncapture={() => workspace.select(position)}
    {onfocusin}
    {onfocusout}
    {onkeydown}
    {onclick}
    {ondragover}
    {ondragleave}
    {ondrop}
>
    {#if shownTitle?.demographicsText}
        <span id="{id}-demographics" hidden>{shownTitle.demographicsText}</span>
    {/if}
    {#if highlighted}
        <!-- A Grading row is about this image: dashed, inside the selected frame. -->
        <div class="highlight" aria-hidden="true"></div>
    {/if}
    <div class="body">
        {#if overlayable}
            <div class="zones" aria-hidden="true">
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <div
                    class="zone"
                    class:active={zone === "show"}
                    ondragover={() => (zone = "show")}
                >
                    <span
                        class="chip {zone === 'show'
                            ? 'text-heading-compact-01'
                            : 'text-body-compact-01'}"
                        ><ImageIcon /><span>Show here</span></span
                    >
                </div>
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <div
                    class="zone"
                    class:active={zone === "overlay"}
                    ondragover={() => (zone = "overlay")}
                >
                    <span
                        class="chip {zone === 'overlay'
                            ? 'text-heading-compact-01'
                            : 'text-body-compact-01'}"
                        ><OverlayIcon /><span>Overlay</span></span
                    >
                </div>
            </div>
        {/if}
        {#if slot.imageId}
            {#key slot.imageId}
                {@render viewer(slot.imageId)}
            {/key}
        {:else}
            <div class="empty">
                {#if workspace.loaded}
                    <p class="text-body-compact-01 text-text-secondary">
                        Empty
                    </p>
                    <Button variant="ghost" size="sm" onclick={choose}
                        >Choose an image</Button
                    >
                {:else}
                    <InlineLoading
                        status="active"
                        description="Loading images…"
                        class="w-auto"
                    />
                {/if}
            </div>
        {/if}
    </div>
    <!-- The title bar is a mouse-only drag handle; without a drag, swap is two loads from the Images panel. -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="titlebar" draggable={slot.imageId !== null} {ondragstart}>
        <Tooltip.Provider delayDuration={100}>
            <Tooltip.Root bind:open={titleOpen}>
                <Tooltip.Trigger>
                    {#snippet child({ props })}
                        <span {...props} tabindex="-1" class="title-text">
                            {#if shownTitle}
                                <span class="patient"
                                    >{shownTitle.patient}{#if shownTitle.demographics}&nbsp;·
                                        {shownTitle.demographics}{/if}</span
                                >
                                <span class="title-body"
                                    >{#if shownTitle.eye}<span class="eye"
                                            >{shownTitle.eye}{#if shownTitle.rest}&nbsp;·&nbsp;{/if}</span
                                        >{/if}<span class="rest"
                                        >{shownTitle.rest}</span
                                    ></span
                                >
                                {#if shownTitle.twin}
                                    <span class="twin">{shownTitle.twin}</span>
                                {/if}
                                {#if titleSuffix}
                                    <span class="rest">{titleSuffix.rest}</span>
                                    {#if titleSuffix.twin}
                                        <span class="twin"
                                            >{titleSuffix.twin}</span
                                        >
                                    {/if}
                                {/if}
                            {:else}
                                <span class="rest">{emptyTitle}</span>
                            {/if}
                        </span>
                    {/snippet}
                </Tooltip.Trigger>
                {#if shownTitle}
                    <Tooltip.Content data-viewport-title
                        >{tooltipText}</Tooltip.Content
                    >
                {/if}
            </Tooltip.Root>
        </Tooltip.Provider>
        <span class="controls">
            <!-- Maximise never folds; below 260 px only Close does. -->
            {#if slot.imageId !== null && formWindow.imageIds.includes(slot.imageId)}
                <!-- Primary, so it stands out in a full grid; it brings the form window to the front. -->
                <IconButton
                    size="icon-xs"
                    variant="primary"
                    label="Show form window: {formWindow.label}"
                    tabindex={tab}
                    onclick={() => formWindow.focusWindow()}
                >
                    <Document />
                </IconButton>
            {/if}
            <IconButton
                size="icon-xs"
                label="Maximise"
                aria-pressed={maximised}
                tabindex={tab}
                onclick={() => workspace.toggleMaximise(position)}
            >
                {#if maximised}<Minimize />{:else}<Maximize />{/if}
            </IconButton>
            <span class="wide-only">
                <IconButton
                    size="icon-xs"
                    label="Close"
                    tabindex={tab}
                    onclick={() => workspace.close(position)}
                >
                    <Close />
                </IconButton>
            </span>
            <span class="narrow-only">
                <OverflowMenu label="More" size="icon-xs" tabindex={tab}>
                    {#snippet children(close)}
                        <Button
                            variant="ghost"
                            size="sm"
                            onclick={() => {
                                // Focus returns to ⋯, which stays in the emptied, selected slot (V-038), as ✕ keeps focus when wide.
                                close();
                                workspace.close(position);
                            }}
                        >
                            Close
                        </Button>
                    {/snippet}
                </OverflowMenu>
            </span>
        </span>
    </div>
</div>

<style>
    .frame {
        position: relative;
        display: flex;
        flex-direction: column;
        min-width: 0;
        min-height: 0;
        container-type: inline-size;
        box-shadow: 0 0 0 1px var(--color-border-subtle-01);
    }
    .frame::after {
        content: "";
        position: absolute;
        inset: 0;
        pointer-events: none;
        z-index: 3;
    }
    .frame.selected::after,
    .frame.drop-target::after {
        box-shadow: inset 0 0 0 2px var(--color-border-interactive);
    }
    .frame:has(:focus-visible)::before {
        content: "";
        position: absolute;
        inset: 2px;
        outline: 2px solid var(--color-focus);
        outline-offset: -2px;
        pointer-events: none;
        z-index: 3;
    }
    /* Its own element: ::after draws the selected frame and ::before the focus ring, which it sits inside. */
    .highlight {
        position: absolute;
        inset: 4px;
        outline: 2px dashed var(--color-border-interactive);
        outline-offset: -2px;
        pointer-events: none;
        z-index: 3;
    }
    .titlebar {
        order: -1;
        flex: none;
        display: flex;
        align-items: center;
        gap: 0.25rem;
        height: 1.5rem;
        padding-inline-start: 0.5rem;
        background: var(--color-layer-01);
        cursor: grab;
        user-select: none;
    }
    .titlebar:active {
        cursor: grabbing;
    }
    .title-text {
        display: flex;
        flex: 1 1 0;
        min-width: 0;
        gap: 0.5rem;
        overflow: hidden;
        white-space: nowrap;
        font-size: var(--text-label-01);
        line-height: 1.5rem;
    }
    .patient {
        flex: none;
        color: var(--color-text-primary);
    }
    /* The eye never shortens (BIR 4.16.4.2.2.6.7); the rest ends in an ellipsis from the device end. */
    .title-body {
        display: flex;
        flex: 0 1 auto;
        min-width: 0;
    }
    .eye {
        flex: none;
        color: var(--color-text-secondary);
    }
    .rest {
        flex: 0 1 auto;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        color: var(--color-text-secondary);
    }
    /* Never shortens, so a retake's number always shows. */
    .twin {
        flex: none;
        color: var(--color-text-secondary);
    }
    .controls,
    .wide-only {
        display: flex;
        flex: none;
    }
    .narrow-only {
        display: none;
    }
    @container (max-width: 259px) {
        .wide-only {
            display: none;
        }
        .narrow-only {
            display: flex;
        }
    }
    .body {
        position: relative;
        display: flex;
        flex: 1;
        min-height: 0;
        /* The viewer never grows past its frame. */
        overflow: hidden;
    }
    /* While a registered tile is dragged over: drop left to show it here, right to overlay it. */
    /* Carbon's file-uploader drop container per half: at rest a dashed border-strong, on drag-over no fill and a focus outline. Above the Magnifier (z-index 5). */
    .zones {
        position: absolute;
        inset: 0;
        z-index: 6;
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        pointer-events: auto;
    }
    .zone {
        display: flex;
        min-width: 0;
        align-items: center;
        justify-content: center;
        padding: 0.5rem;
        container-type: inline-size;
        background: var(--color-overlay);
        outline: 1px dashed var(--color-border-strong-01);
        outline-offset: -1px;
    }
    .zone.active {
        background: none;
        outline: 2px solid var(--color-focus);
        outline-offset: -2px;
        /* ASSUMPTION: ours, not on Carbon's drop container; keeps the white outline visible on a bright image. */
        box-shadow: inset 0 0 0 3px var(--color-focus-inset);
    }
    .chip {
        display: inline-flex;
        max-width: 100%;
        align-items: center;
        gap: 0.5rem;
        padding: 0.5rem 0.75rem;
        background: var(--color-layer-01);
        color: var(--color-text-secondary);
    }
    .zone.active .chip {
        color: var(--color-text-primary);
    }
    .chip > :global(svg) {
        flex: none;
    }
    .chip > span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    /* A narrow half: icon above the label, which wraps at spaces. */
    @container (max-width: 8rem) {
        .chip {
            flex-direction: column;
            gap: 0.25rem;
            padding: 0.5rem;
        }
        .chip > span {
            white-space: normal;
            overflow-wrap: break-word;
            text-align: center;
        }
    }
    .body > :global(*) {
        min-width: 0;
    }
    /* A maximise-strip tile shows only the image. */
    .frame[data-mode="tile"] :global(.viewport-overlay) {
        display: none;
    }
    .frame[data-mode="tile"] :global(.viewer-section) {
        padding-bottom: 0;
    }
    .empty {
        display: flex;
        flex: 1;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 0.5rem;
    }
</style>
