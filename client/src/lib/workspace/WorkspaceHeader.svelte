<script module lang="ts">
    import type { Snippet } from "svelte";
    import type { ResolvedPathname } from "$app/types";

    /** Task-mode set navigation and status. */
    export interface TaskHeader {
        label: string;
        /** The task's `task_panel` sections: the set label, ◀ ▶ and Task overview. */
        show: { title: boolean; nav: boolean; overview: boolean };
        prevDisabled: boolean;
        nextDisabled: boolean;
        /** The control showing a pending move, 1 s into its saves. */
        pending: "prev" | "next" | "primary" | null;
        prev(): void;
        next(): void;
        /** The Task overview page; the header opens it in a new tab. */
        overviewHref: ResolvedPathname;
        /** The set's status, right after the set label; below md in ☰. */
        tag?: Snippet;
        /** Who holds the set, with Claim / Give back, right after ◀ ▶; below md in ☰. */
        holder?: Snippet;
        /** The holder in words, announced below md also while ☰ is closed. */
        holderText?: string;
        /** The Comment button, just before the set's move, also when there is no move. */
        comment?: Snippet;
        /** The set's move and its Set status menu; unset when there is nothing to show. */
        status?: Snippet;
        /** After "Mark ready" on the last set; shown at the top of the canvas. */
        notice?: { title: string; subtitle: string } | null;
        /** While someone else holds the set; shown at the top of the canvas until closed. */
        holderNotice?: {
            title: string;
            subtitle: string;
            alert: boolean;
        } | null;
    }
</script>

<script lang="ts">
    import { Separator } from "$lib/components/ui/separator/index.js";
    import Launch from "carbon-icons-svelte/lib/Launch.svelte";
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import ChevronLeft from "carbon-icons-svelte/lib/ChevronLeft.svelte";
    import ChevronRight from "carbon-icons-svelte/lib/ChevronRight.svelte";
    import { InlineLoading } from "$lib/components/ui/inline-loading/index.js";
    import Menu from "carbon-icons-svelte/lib/Menu.svelte";
    import SaveStateSlot from "$lib/saving/SaveStateSlot.svelte";
    import { MediaQuery } from "svelte/reactivity";
    import { getContext } from "svelte";
    import CarouselHorizontal from "carbon-icons-svelte/lib/CarouselHorizontal.svelte";
    import LayoutPopover from "./LayoutPopover.svelte";
    import PatientsOpen from "./PatientsOpen.svelte";
    import BarPopover from "./tools/BarPopover.svelte";
    import type { Workspace } from "./workspace.svelte";
    import { writeStripOn } from "./workspacePrefs";

    let {
        task,
        narrow,
        patients = 1,
    }: {
        task: TaskHeader | null;
        narrow: boolean;
        /** Distinct patients in the catalogue, in view or not. */
        patients?: number;
    } = $props();

    // Below xlg (82rem) the save state and Task overview are icons.
    const xlg = new MediaQuery("min-width: 82rem");
    // Below lg (66rem) there is no room for the status tag either; ▾ still names the status.
    const lg = new MediaQuery("min-width: 66rem");
    // A task header has no room for "N patients open" below cds-max (99rem), so it shows "⚠ N pts".
    const cdsMax = new MediaQuery("min-width: 99rem");
    const workspace = getContext<Workspace>("workspace");

    function toggleStrip() {
        workspace.strip = !workspace.strip;
        writeStripOn(workspace.strip);
    }
</script>

{#snippet viewName()}
    <!-- A special view names itself after the product name, or after the set (Carbon Global header, Sense of place). -->
    {#if workspace.registrationView}
        <span
            aria-hidden="true"
            class="px-1 text-body-compact-01 text-text-secondary">/</span
        >
        <span
            class="pe-2 text-body-compact-01 whitespace-nowrap text-text-primary"
            >Registration view</span
        >
    {/if}
{/snippet}

{#snippet divider()}
    <!-- Divides the header's groups; decorative, so screen readers skip it. -->
    <Separator
        orientation="vertical"
        decorative
        class="mx-1 bg-border-subtle-01 data-[orientation=vertical]:h-6"
    />
{/snippet}

{#snippet overviewLink(href: ResolvedPathname)}
    <!-- Carbon standalone Link with Launch: it opens another tab, so the set stays open. -->
    <!-- eslint-disable svelte/no-navigation-without-resolve -- overviewHref is a ResolvedPathname from resolve() -->
    <a
        {href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Task overview, opens in a new tab"
        class="inline-flex items-center gap-2 px-2 text-body-compact-01 whitespace-nowrap text-link-primary hover:text-link-primary-hover hover:underline"
    >
        Task overview
        <Launch aria-hidden="true" />
    </a>
    <!-- eslint-enable svelte/no-navigation-without-resolve -->
{/snippet}

{#snippet setDetails(task: TaskHeader)}
    <!-- What has no room in the header below md, in the wide header's words. -->
    <BarPopover
        label="Set details"
        moveFocus
        class="flex w-72 flex-col items-start gap-3"
    >
        {#snippet trigger(props)}
            <IconButton {...props} label="Set details"><Menu /></IconButton>
        {/snippet}
        {#if task.show.title || task.tag}
            <div class="flex flex-wrap items-center gap-2">
                {#if task.show.title}
                    <span class="text-body-compact-01">{task.label}</span>
                {/if}
                {@render task.tag?.()}
            </div>
        {/if}
        {@render task.holder?.()}
        {#if task.show.overview}
            <!-- Lines the link's text up with the rows above. -->
            <div class="-ms-2">{@render overviewLink(task.overviewHref)}</div>
        {/if}
    </BarPopover>
    <!-- Always mounted, so a new holder is announced also while ☰ is closed. -->
    <span role="status" class="sr-only">{task.holderText}</span>
{/snippet}

<!-- Below md it wraps when it doesn't fit: the window's controls go to a second line first, then the set's move. -->
<header
    class="flex min-h-12 min-w-0 flex-wrap items-center border-b border-border-subtle-01 bg-background pe-2 md:h-12 md:flex-nowrap lg:gap-1"
    style="grid-area: header"
>
    <!-- Below md a set's header has ☰ in place of the name. -->
    {#if narrow && task}
        {@render setDetails(task)}
    {:else}
        <span
            class="ps-4 pe-2 text-heading-compact-01 text-text-primary lg:pe-4"
            >EyeNED</span
        >
    {/if}
    {#if !task?.show.title}{@render viewName()}{/if}
    <!-- ASSUMPTION: reserved slots in the overview's order. -->
    {#if task}
        {#if !narrow && (task.show.title || task.show.nav || task.show.overview || task.tag || task.holder)}
            {@render divider()}
        {/if}
        {#if task.show.title}
            {#if !lg.current}
                <!-- Below lg "Set" is dropped from view to fit; ◀ ▶ still say "set". -->
                <span class="sr-only">{task.label}</span>
                <span
                    aria-hidden="true"
                    class="ps-2 text-body-compact-01 whitespace-nowrap text-text-primary"
                    >{task.label.replace(/^Set /, "")}</span
                >
            {:else}
                <span
                    class="text-body-compact-01 whitespace-nowrap text-text-primary"
                    >{task.label}</span
                >
            {/if}
            {@render viewName()}
        {/if}
        {#if lg.current}{@render task.tag?.()}{/if}
        {#if task.show.nav}
            <!-- The two stay on one line when the header wraps. -->
            <div class="flex shrink-0 lg:gap-1">
                <IconButton
                    label="Previous set"
                    data-set-control="prev"
                    disabled={task.prevDisabled}
                    aria-disabled={task.pending === "prev" || undefined}
                    onclick={() => task.prev()}
                >
                    {#if task.pending === "prev"}
                        <InlineLoading
                            class="min-h-0 w-auto"
                            status="active"
                            live={false}
                        />
                    {:else}
                        <ChevronLeft />
                    {/if}
                </IconButton>
                <IconButton
                    label="Next set"
                    data-set-control="next"
                    disabled={task.nextDisabled}
                    aria-disabled={task.pending === "next" || undefined}
                    onclick={() => task.next()}
                >
                    {#if task.pending === "next"}
                        <InlineLoading
                            class="min-h-0 w-auto"
                            status="active"
                            live={false}
                        />
                    {:else}
                        <ChevronRight />
                    {/if}
                </IconButton>
            </div>
        {/if}
        {#if !narrow}{@render task.holder?.()}{/if}
        {#if !narrow && task.show.overview}
            {#if !xlg.current}
                <IconButton
                    label="Task overview, opens in a new tab"
                    tooltip="Task overview"
                    href={task.overviewHref}
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    <Launch />
                </IconButton>
            {:else}
                {@render overviewLink(task.overviewHref)}
            {/if}
        {/if}
    {/if}
    {#if !narrow}<div class="min-w-0 flex-1"></div>{/if}
    <!-- One element at every width, so an open comment box stays open across md. -->
    {#if task?.comment || task?.status}
        <div class={narrow ? "set-move" : "contents"}>
            {@render task.comment?.()}
            {@render task.status?.()}
        </div>
    {/if}
    <div
        class={narrow ? "window-controls" : "contents"}
        class:divided={task?.comment || task?.status}
    >
        {#if task?.comment || task?.status}
            <!-- The set's move on one side, the window's controls on the other. -->
            {@render divider()}
        {/if}
        <PatientsOpen
            count={patients}
            compact={task !== null && !cdsMax.current}
        />
        <div class="contents" data-header-slot="save-state">
            <SaveStateSlot iconOnly={!xlg.current} />
        </div>
        <!-- Below md the strip's toggle is in Layout. -->
        {#if !narrow}
            <IconButton
                label="Thumbnail strip"
                aria-pressed={workspace.strip}
                class="aria-pressed:selected-look aria-pressed:hover:bg-layer-selected-hover-01"
                onclick={toggleStrip}
            >
                <CarouselHorizontal />
            </IconButton>
        {/if}
        <LayoutPopover stripToggle={narrow} />
    </div>
</header>

<style>
    /* Comment, then the set's move, whose label wraps to a second line before the header does; a failed status's words go below them. */
    .set-move {
        display: grid;
        flex: 999 1 11rem;
        grid-template-columns: auto auto;
        align-items: center;
        justify-content: end;
        min-width: 0;
        padding-inline-end: 9px;
    }
    .window-controls {
        display: flex;
        flex: 1 0 auto;
        align-items: center;
        justify-content: end;
    }
    /* The 9 px divider hangs into the space before it, so at the start of a line it is out of sight. */
    .window-controls.divided {
        margin-inline-start: -9px;
    }
    .window-controls.divided > :global([data-slot="separator"]) {
        margin-inline-end: auto;
    }
</style>
