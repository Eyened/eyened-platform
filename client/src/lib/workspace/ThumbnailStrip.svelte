<!--
@component
The thumbnail strip: one live picture per catalogue image, in catalogue order, scrolling sideways. A number badge marks each viewport that shows the image.
One tab stop for the tiles (plus that tile's Copy): ← → move between tiles, Home / End go to the ends, Enter or Space loads; the tool letters, X and M act as in a viewport.
The tile's title and gestures are in its tooltip. Its Copy public ID bar shows on hover or while focus is inside the tile; its button takes Tab only in the tile that holds the tab stop.
A click only focuses a tile; a double-click or Enter loads into the selected viewport, or into the registration view's Fixed or Moving while it is open; drag loads onto any viewport. Tiles never write the shared pointer.
-->
<script lang="ts">
    import {
        getContext,
        onDestroy,
        setContext,
        tick,
        type Snippet,
    } from "svelte";
    import { mergeProps } from "bits-ui";
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import * as Tooltip from "$lib/components/ui/tooltip/index.js";
    import { copyToClipboard } from "$lib/utils/copyToClipboard";
    import { instanceIdFromImageId } from "$lib/viewer-window/viewerViewState";
    import Copy from "carbon-icons-svelte/lib/Copy.svelte";
    import { IMAGE_MIME } from "./dragTypes";
    import { titleText, type ViewportTitle } from "./imageMeta";
    import { STRIP_PX } from "./magnifier";
    import { rovingIndex } from "./rovingIndex";
    import { windowKey } from "./tools/keymap";
    import type { Workspace } from "./workspace.svelte";

    let {
        tile,
        titleFor,
        failed = () => false,
    }: {
        tile: Snippet<[string]>;
        titleFor: (imageId: string) => ViewportTitle | null;
        /** Whether the image couldn't load; its tile's name says so. */
        failed?: (imageId: string) => boolean;
    } = $props();

    const workspace = getContext<Workspace>("workspace");
    const uid = $props.id();
    let strip: HTMLElement | undefined = $state();
    /** The last focused tile; the tab stop falls back to the first tile. */
    let focusId: string | null = $state(null);
    const tabStop = $derived(
        focusId !== null && workspace.catalogue.includes(focusId)
            ? focusId
            : workspace.catalogue[0],
    );

    // Tile viewers clip their drawing to the strip, so a tile scrolled out of view draws nothing.
    setContext("viewportClip", () => strip?.getBoundingClientRect() ?? null);

    /** 1-based numbers of the slots showing each image. */
    const slotNumbers = $derived(
        workspace.slots.reduce<Record<string, number[]>>(
            (out, slot, i) =>
                // The registration view covers the grid, so no viewport shows.
                slot.imageId && !workspace.registrationView
                    ? {
                          ...out,
                          [slot.imageId]: [...(out[slot.imageId] ?? []), i + 1],
                      }
                    : out,
            {},
        ),
    );

    /** The tile whose public ID was copied in the last 2 s. */
    let copiedId: string | null = $state(null);
    let announcement = $state("");
    let copiedTimer: ReturnType<typeof setTimeout> | undefined;
    onDestroy(() => clearTimeout(copiedTimer));

    function tileName(imageId: string, text: string): string {
        const slots = slotNumbers[imageId];
        return [
            text,
            slots ? `, in viewport ${slots.join(", ")}` : "",
            failed(imageId) ? " (couldn't load)" : "",
        ].join("");
    }

    // Carbon CopyButton feedback for 2 s. Its clicks must not reach the tile, which takes focus and loads on a double-click.
    async function copy(e: MouseEvent, imageId: string) {
        e.stopPropagation();
        if (!(await copyToClipboard(instanceIdFromImageId(imageId)))) return;
        clearTimeout(copiedTimer);
        copiedId = imageId;
        // Blank the live region first, so a repeat copy is announced again.
        announcement = "";
        await tick();
        announcement = "Copied";
        copiedTimer = setTimeout(() => {
            copiedId = null;
            announcement = "";
        }, 2000);
    }

    function ondragstart(e: DragEvent, imageId: string, i: number) {
        if (!e.dataTransfer) return;
        e.dataTransfer.setData(IMAGE_MIME, imageId);
        e.dataTransfer.effectAllowed = "copy";
        // The browser would drag a picture of the button, which is transparent.
        const id = strip?.children[i]?.querySelector(".copy-bar");
        if (id) e.dataTransfer.setDragImage(id, 0, 0);
        workspace.draggedImageId = imageId;
    }

    // Enter and Space load here, since a click only focuses.
    async function onkeydown(e: KeyboardEvent, i: number) {
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            workspace.loadSelected(workspace.catalogue[i]);
            return;
        }
        const next = rovingIndex(e.key, i, workspace.catalogue.length, {
            prev: ["ArrowLeft"],
            next: ["ArrowRight"],
        });
        if (next === null) {
            if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat)
                windowKey(workspace, e.key.toLowerCase());
            return;
        }
        e.preventDefault();
        focusId = workspace.catalogue[next];
        await tick();
        strip
            ?.querySelector<HTMLElement>(`[data-tile-index="${next}"]`)
            ?.focus();
    }
</script>

<Tooltip.Provider delayDuration={100}>
    <ul
        bind:this={strip}
        class="strip"
        style="--tile-height: {STRIP_PX}px;"
        aria-label="Thumbnails"
    >
        {#each workspace.catalogue as imageId, i (imageId)}
            {@const title = titleFor(imageId)}
            {@const text = title ? titleText(title) : imageId}
            <!-- A click anywhere on the tile focuses its button; a double-click loads, as its button's Enter does. -->
            <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
            <li
                class="tile"
                class:highlighted={workspace.highlightedImages.includes(
                    imageId,
                )}
                onclick={(e) =>
                    e.currentTarget
                        .querySelector<HTMLElement>("[data-tile-index]")
                        ?.focus()}
                ondblclick={() => workspace.loadSelected(imageId)}
            >
                {@render tile(imageId)}
                <Tooltip.Root>
                    <Tooltip.Trigger>
                        {#snippet child({ props })}
                            <!-- Covers the picture, so hover, click and drag work anywhere on it. -->
                            <button
                                {...mergeProps(props, {
                                    onfocus: () => (focusId = imageId),
                                    onclick: (e: MouseEvent) => {
                                        // A click with no pointer (screen reader, voice control) loads, like Enter.
                                        if (e.detail === 0)
                                            workspace.loadSelected(imageId);
                                    },
                                    onkeydown: (e: KeyboardEvent) =>
                                        onkeydown(e, i),
                                    ondragstart: (e: DragEvent) =>
                                        ondragstart(e, imageId, i),
                                    ondragend: () =>
                                        (workspace.draggedImageId = null),
                                })}
                                type="button"
                                draggable="true"
                                class="tile-button"
                                aria-label={tileName(imageId, text)}
                                aria-describedby="{title?.demographicsText
                                    ? `${uid}-demographics-${i} `
                                    : ''}{uid}-gesture"
                                data-tile-index={i}
                                tabindex={imageId === tabStop ? 0 : -1}
                            ></button>
                        {/snippet}
                    </Tooltip.Trigger>
                    <Tooltip.Content size="icon" side="bottom"
                        >{text}<span class="block pb-1 text-helper-text-01"
                            >{workspace.showGesture}</span
                        ></Tooltip.Content
                    >
                </Tooltip.Root>
                {#if title?.demographicsText}
                    <span id="{uid}-demographics-{i}" hidden
                        >{title.demographicsText}</span
                    >
                {/if}
                <div class="over-picture">
                    <!-- The tile's name already gives these numbers. -->
                    <div class="badges" aria-hidden="true">
                        {#each slotNumbers[imageId] ?? [] as n (n)}
                            <span
                                class="badge"
                                class:selected={n === workspace.selected + 1}
                                >{n}</span
                            >
                        {/each}
                    </div>
                    <div class="copy-bar">
                        <span class="public-id"
                            >{instanceIdFromImageId(imageId)}</span
                        >
                        <IconButton
                            label="Copy public ID"
                            tooltip={copiedId === imageId
                                ? "Copied"
                                : undefined}
                            size="icon-xs"
                            closeOnClick={false}
                            tabindex={imageId === tabStop ? 0 : -1}
                            onclick={(e) => copy(e, imageId)}
                            ondblclick={(e) => e.stopPropagation()}
                            onpointerdown={(e) => e.stopPropagation()}
                        >
                            <Copy />
                        </IconButton>
                    </div>
                </div>
            </li>
        {/each}
    </ul>
</Tooltip.Provider>
<span id="{uid}-gesture" hidden>{workspace.showGesture}</span>
<p class="sr-only" aria-live="polite">{announcement}</p>

<style>
    .strip {
        display: flex;
        flex: none;
        gap: 2px;
        min-height: var(--tile-height);
        overflow-x: auto;
        overflow-y: hidden;
    }
    .tile {
        position: relative;
        display: flex;
        flex: none;
        width: 132px;
        height: var(--tile-height);
        box-shadow: 0 0 0 1px var(--color-border-subtle-01);
    }
    .tile.highlighted {
        outline: 2px dashed var(--color-border-interactive);
        outline-offset: -2px;
    }
    .tile-button {
        position: absolute;
        inset: 0;
        cursor: default;
    }
    /* The badges and the Copy bar share one line, so neither covers the other. */
    .over-picture {
        position: absolute;
        inset: 0.25rem 0.25rem auto;
        display: flex;
        align-items: flex-start;
        gap: 0.25rem;
        pointer-events: none;
    }
    .badges {
        display: flex;
        flex: 1 0 2.625rem;
        flex-wrap: wrap;
        gap: 2px;
    }
    .badge {
        min-width: 1.25rem;
        height: 1.25rem;
        padding-inline: 0.25rem;
        background: var(--color-layer-02);
        color: var(--color-text-primary);
        font-size: var(--text-label-01);
        line-height: 1.25rem;
        text-align: center;
    }
    .badge.selected {
        background: var(--color-background-brand);
        color: var(--color-text-on-color);
    }
    /* Development's hover bar, also shown while focus is inside the tile; solid, so text and icon keep their contrast over a light image. */
    .copy-bar {
        display: flex;
        align-items: center;
        gap: 0.25rem;
        min-width: 0;
        padding-inline-start: 0.5rem;
        background: var(--color-background);
        color: var(--color-text-primary);
        font-size: var(--text-label-01);
        opacity: 0;
    }
    .tile:hover .copy-bar,
    .tile:focus-within .copy-bar {
        opacity: 1;
        pointer-events: auto;
    }
    .public-id {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
</style>
