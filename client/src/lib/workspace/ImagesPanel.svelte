<!--
@component
The Images panel: the catalogue as one list per run of one patient and one visit, in catalogue order, under a patient heading and a visit heading each time they change. The patient heading stays at the top while that patient's rows scroll.
One tab stop for the rows: ↑ ↓ Home End move without loading; a click only focuses a row; Enter or Space, or a double-click, shows the image in the selected viewport; a drag shows it in any viewport.
The row under the pointer or focus swaps its viewport tag for Show in n and Remove; the row that holds the tab stop has them in the Tab order.
In the registration view the end slot says Fixed, Moving or the pairs with Fixed; a row that can't go into the selected cell dims its picture, says why there and in its description, and refuses a pick.
-->
<script lang="ts">
    import { Button } from "$lib/components/ui/button/index.js";
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import { InlineNotification } from "$lib/components/ui/inline-notification/index.js";
    import { Tag } from "$lib/components/ui/tag/index.js";
    import * as Tooltip from "$lib/components/ui/tooltip/index.js";
    import { getThumbUrl } from "$lib/data-loading/utils";
    import { mergeProps } from "bits-ui";
    import Subtract from "carbon-icons-svelte/lib/Subtract.svelte";
    import { getContext, tick } from "svelte";
    import { SvelteSet } from "svelte/reactivity";
    import type { ImageGET } from "../../types/openapi_types";
    import { IMAGE_MIME } from "./dragTypes";
    import {
        deviceText,
        imageRowName,
        octPart,
        type ViewportTitle,
    } from "./imageMeta";
    import { rovingIndex } from "./rovingIndex";
    import { viewPickStatus } from "./viewPicks";
    import type { Workspace } from "./workspace.svelte";

    let {
        titleFor,
        instanceFor,
        onaddimages,
        onloaded,
        onremove,
        unlinksFrom,
    }: {
        titleFor: (imageId: string) => ViewportTitle | null;
        instanceFor: (imageId: string) => ImageGET | null;
        onaddimages: () => void;
        onloaded: () => void;
        /** Takes the image out of the window; when the image has to stay, it rejects with the reason to show. */
        onremove: (imageId: string) => Promise<unknown>;
        /** What Remove also takes the image out of ("set 12's images"); null when only the window changes. */
        unlinksFrom: (imageId: string) => string | null;
    } = $props();

    const workspace = getContext<Workspace>("workspace");
    const uid = $props.id();
    let list: HTMLElement | undefined = $state();
    let addButton: HTMLElement | null = $state(null);

    type Visit = { date: string; dateId: string; images: string[] };
    /** Neighbouring entries of one patient, by visit. */
    type Run = { patient: string; patientId: string; visits: Visit[] };
    const runs = $derived.by(() => {
        const out: Run[] = [];
        for (const e of workspace.entries) {
            let run = out.at(-1);
            if (run?.patient !== e.patient) {
                run = {
                    patient: e.patient,
                    patientId: `${uid}-patient-${out.length}`,
                    visits: [],
                };
                out.push(run);
            }
            const visit = run.visits.at(-1);
            if (visit?.date === e.date) visit.images.push(e.imageId);
            else
                run.visits.push({
                    date: e.date,
                    dateId: `${run.patientId}-date-${run.visits.length}`,
                    images: [e.imageId],
                });
        }
        return out;
    });
    const order = $derived(
        runs.flatMap((run) => run.visits.flatMap((visit) => visit.images)),
    );
    const selectedImage = $derived(
        workspace.slots[workspace.selected]?.imageId ?? null,
    );
    /** The last focused row; the tab stop falls back to the selected viewport's image, then the first. */
    let focusId: string | null = $state(null);
    const tabStop = $derived(
        focusId !== null && order.includes(focusId)
            ? focusId
            : selectedImage !== null && order.includes(selectedImage)
              ? selectedImage
              : (order[0] ?? null),
    );
    /** Instances whose thumbnail failed (none stored, 422); their rows show a grey box. */
    const failed = new SvelteSet<string>();

    /** Null while the grid shows. */
    function viewStatus(imageId: string) {
        const view = workspace.registrationView;
        return view ? viewPickStatus(imageId, view, instanceFor) : null;
    }

    function load(imageId: string) {
        if (workspace.pick(imageId, () => viewStatus(imageId)?.reason ?? null))
            onloaded();
    }

    /** Keyboard focus that went with a removed control goes to this row, or to Add images… when there is none. */
    async function refocus(index: number) {
        await tick();
        if (document.activeElement !== document.body) return;
        (
            list?.querySelector<HTMLElement>(`[data-index="${index}"]`) ??
            addButton
        )?.focus();
    }

    function show(e: MouseEvent, imageId: string) {
        load(imageId);
        // After a mouse click the frame gives focus to the selected viewport.
        if (e.detail === 0) void refocus(order.indexOf(imageId));
    }

    const removing = new SvelteSet<string>();
    /** The image whose last Remove failed, and why. */
    let failure: { name: string; reason: string } | null = $state(null);
    /** The patient headings stay below the notice. */
    let noticeHeight = $state(0);

    async function remove(e: MouseEvent, imageId: string, name: string) {
        // The second click of a double-click lands on the next image's row.
        if (e.detail > 1 || removing.has(imageId)) return;
        const index = order.indexOf(imageId);
        failure = null;
        removing.add(imageId);
        try {
            await onremove(imageId);
        } catch (e) {
            failure = { name, reason: (e as Error).message };
            return;
        } finally {
            removing.delete(imageId);
        }
        if (e.detail === 0) void refocus(Math.min(index, order.length - 1));
    }

    // Focus moving never loads: selection following focus would replace the viewport's image on every arrow.
    async function onkeydown(e: KeyboardEvent, imageId: string) {
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            load(imageId);
            return;
        }
        const next = rovingIndex(e.key, order.indexOf(imageId), order.length, {
            prev: ["ArrowUp"],
            next: ["ArrowDown"],
        });
        if (next === null) return;
        e.preventDefault();
        focusId = order[next];
        await tick();
        list?.querySelector<HTMLElement>(`[data-index="${next}"]`)?.focus();
    }

    function ondragstart(e: DragEvent, imageId: string) {
        if (!e.dataTransfer) return;
        e.dataTransfer.setData(IMAGE_MIME, imageId);
        e.dataTransfer.effectAllowed = "copy";
    }
</script>

<div class="flex flex-col gap-2 pb-2">
    <Button
        bind:ref={addButton}
        variant="ghost"
        size="sm"
        class="mx-2 self-start"
        onclick={onaddimages}>Add images…</Button
    >
    {#if failure}
        <!-- Sticky, so it shows also when the row is far down the list. -->
        <div class="sticky top-0 z-10" bind:offsetHeight={noticeHeight}>
            <InlineNotification
                title="{failure.name} couldn't be removed"
                subtitle={failure.reason}
                onclose={() => (failure = null)}
            />
        </div>
    {/if}
    <div
        bind:this={list}
        class="list"
        style:--notice-height="{failure ? noticeHeight : 0}px"
        onfocusout={(e) => {
            // Leaving the list: the next Tab lands on the selected viewport's image again.
            if (!list?.contains(e.relatedTarget as Node)) focusId = null;
        }}
    >
        {#each runs as run (run.patientId)}
            <!-- The box ends the sticky heading with its patient's last row, so the next heading pushes it out. -->
            <div>
                <h3
                    id={run.patientId}
                    class="sticky top-(--notice-height) z-1 bg-layer-01 px-4 pt-3 pb-1 text-heading-compact-01 text-text-primary"
                >
                    {run.patient}
                </h3>
                {#each run.visits as visit (visit.dateId)}
                    <h4
                        id={visit.dateId}
                        class="px-4 pt-2 pb-1 text-label-01 text-text-secondary"
                    >
                        {visit.date}
                    </h4>
                    <ul aria-labelledby="{run.patientId} {visit.dateId}">
                        {#each visit.images as imageId (imageId)}
                            {@render row(imageId)}
                        {/each}
                    </ul>
                {/each}
            </div>
        {/each}
    </div>
</div>

{#snippet row(imageId: string)}
    {@const meta = instanceFor(imageId)}
    {@const twin = titleFor(imageId)?.twin}
    {@const slots = workspace.slotNumbers[imageId]}
    {@const device = meta ? deviceText(meta) : ""}
    {@const part = octPart(imageId, (id) => order.includes(id))}
    {@const name = meta ? imageRowName(meta, part) : imageId}
    {@const fullName = twin ? `${name} ${twin}` : name}
    {@const spoken = fullName.replaceAll(" · ", " ")}
    {@const selected = imageId === selectedImage}
    {@const tab = imageId === tabStop ? 0 : -1}
    {@const from = unlinksFrom(imageId)}
    {@const removeText = `Remove from this window${from ? ` and from ${from}` : ""}`}
    {@const inView = viewStatus(imageId)}
    {@const why = inView?.reason
        ? `${uid}-why-${order.indexOf(imageId)}`
        : undefined}
    <li
        class="group/row relative flex min-h-16 items-center {selected
            ? 'selected-look hover:bg-layer-selected-hover-01'
            : 'hover:bg-layer-hover-01'}"
        onfocusin={() => (focusId = imageId)}
    >
        <Tooltip.Provider delayDuration={100}>
            <Tooltip.Root>
                <Tooltip.Trigger>
                    {#snippet child({ props })}
                        <!-- Not a button element: Firefox can't drag one. -->
                        <div
                            {...mergeProps(props, {
                                ondblclick: () => load(imageId),
                                onclick: (e: MouseEvent) => {
                                    // A click with no pointer (screen reader, voice control) loads, like Enter.
                                    if (e.detail === 0) load(imageId);
                                },
                                onkeydown: (e: KeyboardEvent) =>
                                    onkeydown(e, imageId),
                                ondragstart: (e: DragEvent) =>
                                    ondragstart(e, imageId),
                            })}
                            role="button"
                            tabindex={tab}
                            aria-current={selected ? "true" : undefined}
                            aria-describedby={why}
                            draggable="true"
                            data-index={order.indexOf(imageId)}
                            class="flex min-w-0 flex-1 items-center gap-2 self-stretch py-2 ps-4 pe-2 {why
                                ? 'cursor-not-allowed'
                                : 'cursor-default'}"
                        >
                            {#if meta && !failed.has(meta.id)}
                                <img
                                    src={getThumbUrl(meta, 144)}
                                    alt=""
                                    loading="lazy"
                                    width="48"
                                    height="48"
                                    class="size-12 flex-none object-cover"
                                    class:dimmed={why}
                                    onerror={() => failed.add(meta.id)}
                                />
                            {:else}
                                <span
                                    aria-hidden="true"
                                    class="size-12 flex-none bg-layer-accent-01"
                                    class:dimmed={why}
                                ></span>
                            {/if}
                            <span class="flex min-w-0 flex-1 flex-col">
                                <span
                                    class="flex min-w-0 gap-1 text-body-compact-01 text-text-primary"
                                >
                                    <span class="min-w-0 truncate">{name}</span>
                                    {#if twin}
                                        <span class="flex-none">{twin}</span>
                                    {/if}
                                </span>
                                {#if device}
                                    <span
                                        class="truncate text-label-01 text-text-secondary"
                                        >{device}</span
                                    >
                                {/if}
                            </span>
                            <!-- Out of sight while the buttons show, but still part of the row's name. -->
                            <span
                                class="flex-none group-focus-within/row:sr-only group-hover/row:sr-only"
                            >
                                {#if inView}
                                    <!-- The reason is the row's description, so the name leaves it out. -->
                                    <span
                                        class="text-label-01 text-text-secondary"
                                        aria-hidden={why ? "true" : undefined}
                                        >{inView.label}</span
                                    >
                                {:else if slots}
                                    <Tag type="blue"
                                        ><span class="sr-only">in viewport</span
                                        >
                                        {slots.join(", ")}</Tag
                                    >
                                {:else}
                                    <span
                                        class="text-label-01 text-text-secondary"
                                        >Not in view</span
                                    >
                                {/if}
                            </span>
                        </div>
                    {/snippet}
                </Tooltip.Trigger>
                <Tooltip.Content side="right"
                    >{workspace.showGesture}</Tooltip.Content
                >
            </Tooltip.Root>
        </Tooltip.Provider>
        {#if why}<span id={why} hidden>{inView?.reason}</span>{/if}
        <!-- Out of sight at rest, not gone, so screen readers and voice control can reach them in every row. -->
        <div
            class="sr-only flex-none group-focus-within/row:not-sr-only group-hover/row:not-sr-only"
        >
            <div class="flex items-center gap-1 pe-2">
                {#if imageId !== workspace.showTarget.imageId}
                    <Button
                        variant="outline"
                        size="xs"
                        class="px-2 text-label-01 whitespace-nowrap"
                        aria-label="Show in {workspace.showTarget
                            .label}, {spoken}"
                        tabindex={tab}
                        onclick={(e) => show(e, imageId)}
                        >Show in {workspace.showTarget.label}</Button
                    >
                {/if}
                <IconButton
                    label="{removeText}, {spoken}"
                    tooltip={removeText}
                    description={part &&
                        (part === "enface"
                            ? "Also removes its B-scans"
                            : "Also removes its en-face image")}
                    size="icon-xs"
                    tabindex={tab}
                    onclick={(e) => remove(e, imageId, fullName)}
                >
                    <Subtract />
                </IconButton>
            </div>
        </div>
    </li>
{/snippet}

<style>
    /* Focus scrolls a row clear of the notice and the patient heading above it, also when a long ID takes two lines. */
    .list :global([tabindex]) {
        scroll-margin-top: calc(var(--notice-height) + 3.5rem);
    }
    /* Only the picture dims; the text keeps its contrast. */
    .dimmed {
        opacity: 0.4;
    }
</style>
