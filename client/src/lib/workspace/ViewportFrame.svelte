<!--
@component
One viewport: title bar, selection, empty state and title-bar drag. The image viewer comes in as a snippet.
-->
<script lang="ts">
    import { Button } from "$lib/components/ui/button/index.js";
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import { InlineLoading } from "$lib/components/ui/inline-loading/index.js";
    import { Tag } from "$lib/components/ui/tag/index.js";
    import * as Tooltip from "$lib/components/ui/tooltip/index.js";
    import { formWindow } from "$lib/forms/formWindow.svelte";
    import { openFormTarget } from "$lib/forms/openFormTarget";
    import Close from "carbon-icons-svelte/lib/Close.svelte";
    import Document from "carbon-icons-svelte/lib/Document.svelte";
    import Maximize from "carbon-icons-svelte/lib/Maximize.svelte";
    import Minimize from "carbon-icons-svelte/lib/Minimize.svelte";
    import ViewOff from "carbon-icons-svelte/lib/ViewOff.svelte";
    import WarningAltFilled from "carbon-icons-svelte/lib/WarningAltFilled.svelte";
    import { getContext, setContext, tick, type Snippet } from "svelte";
    import { IMAGE_MIME, SLOT_MIME } from "./dragTypes";
    import { OPEN_FLOATING } from "$lib/viewer/viewer-utils";
    import { titleText, type ViewportTitle } from "./imageMeta";
    import OverflowMenu from "./OverflowMenu.svelte";
    import RefusalNote from "./RefusalNote.svelte";
    import { windowKey } from "./tools/keymap";
    import type { Workspace } from "./workspace.svelte";
    import type { Slot } from "./workspaceRules";

    let {
        id,
        position,
        slot,
        title,
        style,
        viewer,
        onchooseimage,
    }: {
        id: string;
        position: number;
        slot: Slot;
        title: ViewportTitle | null;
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
    let hovered = $state(false);
    // Any other viewport's view bar shows only what is on.
    setContext("viewportInUse", () => selected || hovered);
    const selected = $derived(workspace.selected === position);
    const highlighted = $derived(
        slot.imageId !== null &&
            workspace.highlightedImages.includes(slot.imageId),
    );
    const maximised = $derived(workspace.maximised === position);
    // ASSUMPTION: the selected viewport's controls follow it in Tab order (plan decision 2).
    const tab = $derived(selected ? 0 : -1);
    const shownTitle = $derived(slot.imageId ? title : null);
    // The viewport's blend: a tag in the title, and words in its tooltip and the viewport's description, not in its name.
    const blendTag = $derived(
        shownTitle
            ? (workspace.handleAt(position)?.layers?.blend?.titleTag ?? null)
            : null,
    );
    const BLEND_ICONS = {
        on: undefined,
        hidden: ViewOff,
        cantDraw: WarningAltFilled,
    };
    const describedBy = $derived(
        [
            shownTitle?.demographicsText && `${id}-demographics`,
            blendTag && `${id}-blend`,
        ]
            .filter(Boolean)
            .join(" ") || undefined,
    );
    // The title bar may cut the start of a patient ID, never its last 4 characters.
    const idCut = $derived(Math.max(0, (shownTitle?.patient.length ?? 0) - 4));
    const inFormWindow = $derived(
        slot.imageId !== null &&
            !!openFormTarget(
                formWindow.formId,
                workspace.catalogue,
            )?.imageIds.includes(slot.imageId),
    );
    const emptyReason = $derived(workspace.emptyReason(position));
    const emptyTitle = $derived(workspace.loaded ? "Empty" : "Loading…");
    const name = $derived(
        `Viewport ${position + 1}: ${shownTitle ? titleText(shownTitle) : emptyTitle}`,
    );
    let dropTarget = $state(false);
    let titleOpen = $state(false);
    let controls: HTMLElement | undefined = $state();

    /** The button pressed may not exist at the new width; focus then goes to the one that takes its place. */
    async function toggleMaximise() {
        workspace.toggleMaximise(position);
        await tick();
        const shown = [
            ...(controls?.querySelectorAll<HTMLElement>("[data-resize]") ?? []),
        ].find((el) => el.getClientRects().length > 0);
        (shown?.querySelector("button") ?? shown)?.focus();
    }

    function onfocusin() {
        workspace.select(position);
    }

    /** Tab lets go in the viewport it moved to, and opens the title tooltip there. Focus that comes back from a list or a dialog doesn't: the tooltip would cover the options bar. */
    function onkeyup(e: KeyboardEvent) {
        if (shownTitle && e.key === "Tab") titleOpen = true;
    }

    function onfocusout(e: FocusEvent) {
        if (!(e.currentTarget as Node).contains(e.relatedTarget as Node | null))
            titleOpen = false;
    }

    /** A viewer takes its own keys. Without one, in an empty viewport or while the image loads, Esc and the letters that act on the window work here. */
    function onbodykeydown(e: KeyboardEvent) {
        if (
            workspace.handleAt(position) ||
            e.repeat ||
            e.ctrlKey ||
            e.metaKey ||
            e.altKey
        )
            return;
        if (e.key === "Escape") {
            e.preventDefault();
            workspace.escape();
        } else windowKey(workspace, e.key.toLowerCase());
    }

    /** A press in an empty viewport says why the armed tool does nothing. */
    function onemptypointerdown(e: PointerEvent) {
        if (e.button !== 0 || (e.target as Element).closest("button")) return;
        workspace.refuse(position, () => workspace.emptyReason(position));
    }

    async function onkeydown(e: KeyboardEvent) {
        if (e.key !== "PageUp" && e.key !== "PageDown") return;
        const delta = e.key === "PageUp" ? -1 : 1;
        const frame = e.currentTarget as HTMLElement;
        const blend = workspace.handleAt(position)?.layers?.blend;
        if (e.shiftKey) workspace.turnPage(workspace.page + delta);
        else if (blend?.mode === "series") {
            // Another image here would end the series, so the keys never reach the grid.
            if (!blend.hidden && !blend.cause) blend.step(delta);
        } else workspace.stepFrameSet(delta);
        e.preventDefault();
        // A new image rebuilds the viewer and drops its focus; focus moves to the new viewer, or to Choose an image.
        await tick();
        if (!frame.contains(document.activeElement)) {
            frame
                .querySelector<HTMLElement>(
                    ".body [tabindex]:not([data-empty-viewport]), .body button",
                )
                ?.focus();
            // The title bar already shows the new image; the tooltip would cover the viewport above.
            titleOpen = false;
        }
    }

    /** A press on the image while another viewport waits for a region box, or has a list open, only ends that and selects; the tool doesn't get it. */
    function onpointerdowncapture(e: PointerEvent) {
        // Looked up before select(), which closes the list.
        const endsOther =
            !selected &&
            (workspace.selectedViewport?.layers?.mainViewerContext
                .segmentationContext.regionToolActive ||
                document.querySelector(OPEN_FLOATING));
        workspace.select(position);
        if (endsOther && (e.target as Element).closest(".viewer"))
            e.stopPropagation();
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
        if (!(e.currentTarget as Node).contains(e.relatedTarget as Node | null))
            dropTarget = false;
    }

    function ondrop(e: DragEvent) {
        dropTarget = false;
        const data = e.dataTransfer;
        if (!data) return;
        const from = data.getData(SLOT_MIME);
        const imageId = data.getData(IMAGE_MIME);
        if (from !== "") {
            e.preventDefault();
            workspace.swap(Number(from), position);
        } else if (imageId) {
            e.preventDefault();
            workspace.load(position, imageId);
            workspace.select(position);
        }
    }
</script>

{#snippet dot()}&nbsp;·&nbsp;{/snippet}

{#snippet more(narrowest: boolean)}
    <OverflowMenu
        label="More"
        size="icon-xs"
        variant={narrowest && inFormWindow ? "primary" : "ghost"}
        tabindex={tab}
    >
        {#snippet children(close)}
            {#if narrowest}
                {#if inFormWindow}
                    {@render item("Show form window", () => {
                        close();
                        formWindow.focusWindow();
                    })}
                {/if}
                {@render item("Maximise", () => {
                    close();
                    void toggleMaximise();
                })}
            {/if}
            {@render item("Close", () => {
                // Focus returns to ⋯, which stays in the emptied, selected slot (V-038), as ✕ keeps focus when wide.
                close();
                workspace.close(position);
            })}
        {/snippet}
    </OverflowMenu>
{/snippet}

{#snippet item(label: string, onclick: () => void)}
    <Button variant="ghost" size="sm" {onclick}>{label}</Button>
{/snippet}

<!-- The frame forwards keys from the viewer inside it. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
    {id}
    role="group"
    aria-label={name}
    aria-describedby={describedBy}
    aria-current={selected ? "true" : undefined}
    class="frame"
    class:selected
    class:drop-target={dropTarget}
    {style}
    {onpointerdowncapture}
    onpointerenter={() => (hovered = true)}
    onpointerleave={() => (hovered = false)}
    {onfocusin}
    {onfocusout}
    {onkeydown}
    {onkeyup}
    {ondragover}
    {ondragleave}
    {ondrop}
>
    {#if shownTitle?.demographicsText}
        <span id="{id}-demographics" hidden>{shownTitle.demographicsText}</span>
    {/if}
    {#if blendTag}
        <span id="{id}-blend" hidden>{blendTag.text}</span>
    {/if}
    {#if highlighted}
        <!-- A Grading row is about this image: dashed, inside the selected frame. -->
        <div class="highlight" aria-hidden="true"></div>
    {/if}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="body" onkeydown={onbodykeydown}>
        {#if slot.imageId}
            {#key slot.imageId}
                {@render viewer(slot.imageId)}
            {/key}
        {:else}
            <!-- Focusable, so a click here keeps the keys working. -->
            <!-- svelte-ignore a11y_no_static_element_interactions -->
            <div
                data-empty-viewport
                tabindex="-1"
                class="empty"
                style:cursor={emptyReason === null ? undefined : "not-allowed"}
                onpointerdown={onemptypointerdown}
            >
                <div class="note"><RefusalNote at={position} /></div>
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
                            <span class="number" class:selected
                                >{position + 1}</span
                            >
                            {#if shownTitle}
                                <span class="lead">
                                    {#if shownTitle.eye}
                                        <b class="whole text-text-primary"
                                            >{shownTitle.eye}</b
                                        >
                                    {/if}
                                    {#if shownTitle.modality}
                                        <span class="modality"
                                            >{#if shownTitle.eye}{@render dot()}{/if}{shownTitle.modality}</span
                                        >
                                    {/if}
                                    {#if shownTitle.twin}
                                        <span class="twin"
                                            >&nbsp;{shownTitle.twin}</span
                                        >
                                    {/if}
                                    {#if blendTag}
                                        <Tag
                                            size="sm"
                                            type={blendTag.state === "on"
                                                ? "teal"
                                                : "gray"}
                                            icon={BLEND_ICONS[blendTag.state]}
                                            class={blendTag.state === "cantDraw"
                                                ? "[&>svg]:text-support-warning"
                                                : ""}
                                            >+<span class="blend-name"
                                                >&nbsp;{blendTag.name}</span
                                            ></Tag
                                        >
                                    {/if}
                                    {#if shownTitle.eye || shownTitle.modality || blendTag}
                                        <span class="whole id-dot"
                                            >{@render dot()}</span
                                        >
                                    {/if}
                                    <!-- No space between the ID's two parts: it would show up in a copy. -->
                                    <span
                                        class="id-start text-text-primary"
                                        class:cuts={idCut > 0}
                                        class:late={idCut <= 2}
                                        ><bdi dir="ltr"
                                            >{shownTitle.patient.slice(
                                                0,
                                                idCut,
                                            )}</bdi
                                        ></span
                                    ><span class="whole text-text-primary"
                                        >{shownTitle.patient.slice(idCut)}</span
                                    >
                                </span>
                                <span class="tail">
                                    {#if shownTitle.date}
                                        <span class="date"
                                            >{@render dot()}{shownTitle.date}</span
                                        >
                                    {/if}
                                    {#if shownTitle.demographics}
                                        <span class="demographics"
                                            >{@render dot()}{shownTitle.demographics}</span
                                        >
                                    {/if}
                                    {#if shownTitle.device}
                                        <span class="device"
                                            >{@render dot()}{shownTitle.device}</span
                                        >
                                    {/if}
                                </span>
                            {:else}
                                <span>{emptyTitle}</span>
                            {/if}
                        </span>
                    {/snippet}
                </Tooltip.Trigger>
                {#if shownTitle}
                    <Tooltip.Content>
                        {titleText(shownTitle)}
                        {#if blendTag}<div>{blendTag.text}</div>{/if}
                    </Tooltip.Content>
                {/if}
            </Tooltip.Root>
        </Tooltip.Provider>
        <span
            class="controls"
            class:with-form={inFormWindow}
            bind:this={controls}
        >
            <!-- Below 260 px Close goes into ⋯; in the narrowest viewports every button does, so the patient ID has room. -->
            <span class="not-narrowest">
                {#if inFormWindow}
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
                    data-resize
                    aria-pressed={maximised}
                    tabindex={tab}
                    onclick={toggleMaximise}
                >
                    {#if maximised}<Minimize />{:else}<Maximize />{/if}
                </IconButton>
            </span>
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
            <span class="narrow-only">{@render more(false)}</span>
            <span class="narrowest-only" data-resize>{@render more(true)}</span>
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
        overflow: hidden;
        white-space: nowrap;
        color: var(--color-text-secondary);
        font-size: var(--text-label-01);
        line-height: 1.5rem;
    }
    .number,
    .lead b {
        font-weight: var(--text-heading-compact-01--font-weight);
    }
    .number {
        flex: none;
        align-self: center;
        min-width: 1rem;
        margin-inline-end: 0.25rem;
        padding-inline: 0.25rem;
        background: var(--color-layer-selected-01);
        color: var(--color-text-primary);
        line-height: 1rem;
        text-align: center;
    }
    .number.selected {
        background: var(--color-background-brand);
        color: var(--color-text-on-color);
    }
    /* What gives way, in order: the tail's parts, the start of the patient ID, the modality, then the twin number and a blend's tag.
       Each step's flex-shrink is so much larger that the next one only starts when the last is used up. */
    .lead {
        display: flex;
        flex: 0 1 auto;
        min-width: 0;
        overflow: hidden;
    }
    .whole {
        flex: none;
    }
    .twin,
    .modality,
    .id-start {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    .twin {
        flex: 0 1 auto;
    }
    .modality {
        flex: 0 100000 auto;
    }
    /* Right to left, so the "…" is at the start; 1.5em is room for it and one character. */
    .id-start {
        flex: 0 10000000000 auto;
        direction: rtl;
    }
    .id-start.cuts {
        min-width: 1.5em;
    }
    /* On an ID of up to 6 characters "…" saves almost nothing, so it is cut only in the narrowest title bars. */
    .id-start.late {
        flex: none;
        min-width: 0;
    }
    /* Parts that don't fit wrap out of sight whole; the empty first part lets the date wrap too. */
    .tail {
        display: flex;
        flex: 0 10000000000 auto;
        flex-wrap: wrap;
        min-width: 0;
        height: 1.5rem;
        overflow: hidden;
    }
    .tail::before {
        content: "";
        height: 1.5rem;
    }
    .lead :global([data-slot="tag"]) {
        flex: 0 1 auto;
        align-self: center;
        margin-inline-start: 0.375rem;
    }
    @container (width < 640px) {
        .device {
            display: none;
        }
    }
    @container (width < 480px) {
        .demographics {
            display: none;
        }
    }
    @container (width < 360px) {
        .date {
            display: none;
        }
    }
    /* Only the tag's "+", or its state's icon. */
    @container (width < 260px) {
        .lead :global([data-slot="tag"]) {
            flex: none;
            justify-content: center;
            min-width: 1.125rem;
            margin-inline-start: 0.25rem;
            padding-inline: 0.3125rem;
        }
        .lead :global([data-slot="tag"] svg) {
            margin: 0;
        }
        .lead :global([data-slot="tag"] svg ~ *),
        .blend-name {
            display: none;
        }
    }
    /* Too narrow for a modality: the eye and the end of the ID come first. */
    @container (width < 200px) {
        .titlebar {
            gap: 0;
            padding-inline-start: 0.25rem;
        }
        .modality {
            display: none;
        }
        .id-start.cuts {
            flex: 0 10000000000 auto;
            min-width: 0.85em; /* "…" */
        }
        /* A browser never replaces the first character by "…", so an empty one comes first. */
        .id-start.cuts::before {
            content: "\200b";
        }
    }
    @container (width < 160px) {
        .id-dot {
            width: 0.25rem;
            visibility: hidden;
        }
        .lead :global([data-slot="tag"]) {
            min-width: 1rem;
            margin-inline-start: 0.125rem;
            padding-inline: 0.125rem;
        }
    }
    .controls,
    .not-narrowest,
    .wide-only {
        display: flex;
        flex: none;
    }
    .narrow-only,
    .narrowest-only {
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
    @container (width < 160px) {
        .not-narrowest,
        .narrow-only {
            display: none;
        }
        .narrowest-only {
            display: flex;
        }
    }
    /* The form window's button takes 24 px more, so these fold sooner. */
    @container (width < 176px) {
        .with-form .not-narrowest,
        .with-form .narrow-only {
            display: none;
        }
        .with-form .narrowest-only {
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
    .body > :global(*) {
        min-width: 0;
    }
    .note {
        position: absolute;
        top: 0.5rem;
        inset-inline: 0.5rem;
        pointer-events: none;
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
