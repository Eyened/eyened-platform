<!--
@component
The tool options bar: the armed tool's icon, then two rows. Row 1 holds every control: the tool's name, its target (the viewport number, then what it writes into), its options, ⋯, then Keys, which lists the keys without a button. Row 2 is one line of text that wraps: why the tool can't act, what it waits for, or a tip. When row 1 is short the segmentation name cuts with …, then trailing options move into ⋯ one at a time, last first; Keys never folds. A form's armed point field takes the bar instead of the armed tool.
-->
<script lang="ts">
    import { getContext, tick, untrack } from "svelte";
    import { MediaQuery } from "svelte/reactivity";
    import { pointArming } from "$lib/forms/pointArming.svelte";
    import InformationFilled from "carbon-icons-svelte/lib/InformationFilled.svelte";
    import WarningFilled from "carbon-icons-svelte/lib/WarningFilled.svelte";
    import OverflowMenu from "../OverflowMenu.svelte";
    import KeysPopover from "./KeysPopover.svelte";
    import type { Workspace } from "../workspace.svelte";
    import {
        ANY_TOOL_KEYS,
        isDrawTool,
        KEYBOARD_CURSOR_KEYS,
        toolById,
        type ToolId,
    } from "./registry";
    import ToolOption, { type OptionId } from "./ToolOption.svelte";

    const workspace = getContext<Workspace>("workspace");
    // Below 42rem there is no rail beside the bar: no tool cell, and row 1 may wrap.
    const md = new MediaQuery("min-width: 42rem");
    const tool = $derived(toolById(workspace.armedTool));
    const viewport = $derived(workspace.selectedViewport);
    const layers = $derived(viewport?.layers ?? null);
    // An armed form point field takes the bar: its field and form.
    // ASSUMPTION: the form session wins over a palette tool armed at the same time.
    const formSession = $derived(pointArming.session);
    const shownTool = $derived(formSession ? toolById("point") : tool);
    const shownName = $derived(formSession ? "Form points" : tool.name);
    // P names its pointset.
    const point = $derived(
        tool.id === "point" ? (layers?.pointTarget ?? null) : null,
    );
    // A Draw tool names the selected viewport's current segmentation.
    const draw = $derived(
        isDrawTool(tool.id) ? (layers?.drawTarget ?? null) : null,
    );
    // Place ETDRS names the grid it writes.
    const etdrs = $derived(
        tool.id === "etdrs" ? (layers?.etdrsTarget ?? null) : null,
    );
    const reason = $derived(workspace.cantActReason());
    // The Cursor and Cross-hair have nothing that belongs to the selected viewport, so they name none.
    const place = $derived.by(() => {
        if (!formSession && (tool.id === "cursor" || tool.id === "crosshair"))
            return null;
        const view = workspace.registrationView;
        if (view) return view.target === "fixed" ? "Fixed" : "Moving";
        return workspace.selected + 1;
    });
    const fullName = $derived(
        draw?.name
            ? [draw.name.segmentation, draw.name.feature]
                  .filter(Boolean)
                  .join(" › ")
            : "",
    );
    const cursorOn = $derived(layers?.viewerContext.keyboardCursor.on ?? false);
    // The one action the next press has to be, when there is one.
    const instruction = $derived.by(() => {
        if (!layers) return null;
        if (layers.mainViewerContext.segmentationContext.regionToolActive)
            return "Drag a box on the image · Esc cancels";
        if (!formSession && tool.id === "distance" && layers.distance.drawing)
            return "Click where the line ends · Esc cancels";
        return null;
    });
    const tip = $derived.by(() => {
        if (cursorOn) return "Arrows move · Space clicks · Esc leaves";
        // P can't place here, so its tip would be wrong.
        if (!formSession && point && !point.canEdit) return null;
        return shownTool.tip;
    });
    // On a read-only pointset P only steps through the points, so Keys lists only [ / ].
    const shownKeys = $derived(
        point?.id != null && !point.canEdit
            ? shownTool.keys.filter((row) => row.keys === "[ / ]")
            : shownTool.keys,
    );
    // The armed tool's keys, or the keyboard cursor's while it is on, then those that work with any tool.
    const keyLists = $derived([
        ...(cursorOn
            ? [{ title: "Keyboard cursor", rows: KEYBOARD_CURSOR_KEYS }]
            : shownKeys.length > 0
              ? [
                    {
                        title: shownName,
                        rows: shownKeys,
                    },
                ]
              : []),
        { title: "With any tool", rows: ANY_TOOL_KEYS },
    ]);

    /** Each tool's options, left to right. */
    function optionsFor(id: ToolId): OptionId[] {
        switch (id) {
            case "zoom":
                return ["zoom"];
            case "brush":
                return ["paintErase", "size", "dilateErode", "questionable"];
            case "polygon":
                return ["paintErase", "dilateErode", "questionable"];
            case "enhance":
                return ["size", "increaseDecrease", "hardness", "pressure"];
            case "distance":
                return ["scale", "delete"];
            case "circle":
                return ["circleSize", "scale", "radiusFraction"];
            case "etdrs":
                return [
                    "etdrsSlot",
                    "keepGridSize",
                    "radiusFraction",
                    "delete",
                ];
            case "point":
                if (point?.id == null) return [];
                return point.canEdit ? ["pointStep", "delete"] : ["pointStep"];
            default:
                return [];
        }
    }
    // A reason replaces the options, but the circle keeps its scale and Place ETDRS its fraction, so they can be set here. Size shows nothing without an image, so it is left out.
    const options = $derived<OptionId[]>(
        formSession
            ? reason
                ? []
                : ["pointStep"]
            : reason
              ? tool.id === "circle"
                  ? ["scale"]
                  : tool.id === "etdrs"
                    ? ["radiusFraction"]
                    : []
              : optionsFor(tool.id).filter(
                    (id) => id !== "size" || layers?.viewerContext.image,
                ),
    );

    let bar: HTMLElement | undefined = $state();

    // A popover can't open from inside ⋯ (it closes ⋯), and Fovea | Disc edge is Place ETDRS's main control, so these never fold.
    const PINNED: OptionId[] = ["scale", "etdrsSlot"];
    const foldable = $derived(options.filter((id) => !PINNED.includes(id)));
    /** How many trailing foldable options sit in ⋯. */
    let folds = $state(0);
    const folded = $derived(foldable.slice(foldable.length - folds));
    const shown = $derived(options.filter((id) => !folded.includes(id)));

    let fitting = 0;
    /** Starts with nothing folded, then moves the last option in the row into ⋯ until the row fits. */
    async function fit() {
        const el = bar;
        if (!el) return;
        // A newer fit replaces this one.
        const run = ++fitting;
        folds = 0;
        await tick();
        while (folds < foldable.length && el.scrollWidth > el.clientWidth) {
            if (run !== fitting) return;
            folds += 1;
            await tick();
        }
    }

    // Fits again when the bar resizes or what it shows changes.
    $effect(() => {
        void options;
        void draw?.name;
        void etdrs?.name;
        void layers?.scale;
        void place;
        if (!bar) return;
        untrack(() => void fit());
        const observer = new ResizeObserver(() => void fit());
        observer.observe(bar);
        return () => observer.disconnect();
    });
</script>

{#snippet divider()}
    <span
        aria-hidden="true"
        class="my-2.5 w-px shrink-0 self-stretch bg-border-subtle-01"
    ></span>
{/snippet}

{#snippet target(text: string)}
    <!-- Cuts with …, like the segmentation name. -->
    <span
        class="min-w-8 truncate text-body-compact-01 text-text-primary"
        title={text}>{text}</span
    >
{/snippet}

{#snippet message(text: string, kind: "warning" | "info")}
    {@const Icon = kind === "warning" ? WarningFilled : InformationFilled}
    <p
        class={[
            "flex min-h-8 items-start gap-2 border-l-3 px-4 py-1.75 text-body-compact-01 whitespace-normal text-text-primary",
            kind === "warning"
                ? "border-l-support-warning bg-notification-background-warning [&>svg]:text-support-warning"
                : "border-l-support-info bg-notification-background-info [&>svg]:text-support-info",
        ]}
    >
        <Icon aria-hidden="true" class="mt-px shrink-0" />{text}
    </p>
{/snippet}

<div bind:this={bar} data-slot="tool-options" class="flex h-full min-w-0">
    {#if md.current}
        <!-- The armed tool's icon under the rail, in its armed look; the name follows as text. -->
        <span
            aria-hidden="true"
            class="flex w-12 shrink-0 justify-center border-e border-border-subtle-01"
        >
            <span class="flex w-10 items-center justify-center selected-look"
                ><shownTool.icon /></span
            >
        </span>
    {/if}
    <div class="min-w-0 flex-1">
        <div
            class="flex min-h-8 items-center gap-3 ps-4 pe-2 whitespace-nowrap"
            class:flex-wrap={!md.current}
        >
            <span class="sr-only">Armed tool: {shownName}</span>
            <span
                aria-hidden="true"
                class="shrink-0 text-heading-compact-01 text-text-primary"
                >{shownName}</span
            >
            {#if place !== null}
                {@render divider()}
                <!-- Where the row wraps the target stays together; elsewhere its parts shrink with the row. -->
                <span
                    class={md.current
                        ? "contents"
                        : "flex min-w-0 items-center gap-2"}
                >
                    <span
                        class="shrink-0 text-body-compact-01 text-text-primary"
                    >
                        {#if typeof place === "number"}
                            <span aria-hidden="true">{place}</span>
                            <span class="sr-only">Viewport {place}</span>
                        {:else}{place}{/if}
                    </span>
                    {#if formSession}
                        {@render target(
                            [formSession.label, formSession.form]
                                .filter(Boolean)
                                .join(" · "),
                        )}
                    {:else if draw?.name}
                        <!-- The segmentation name cuts with …; the class stays whole. -->
                        {#if draw.color}
                            <span
                                aria-hidden="true"
                                class="size-3 shrink-0 rounded-full"
                                style:background-color={draw.color}
                            ></span>
                        {/if}
                        <span
                            class="min-w-8 truncate text-body-compact-01 text-text-primary"
                            title={fullName}>{draw.name.segmentation}</span
                        >
                        {#if draw.name.feature}
                            <span aria-hidden="true" class="text-text-secondary"
                                >›</span
                            >
                            <span
                                class="shrink-0 text-body-compact-01 text-text-primary"
                                title={fullName}>{draw.name.feature}</span
                            >
                        {/if}
                    {:else if etdrs?.name}
                        {@render target(etdrs.name)}
                    {:else if point && point.id !== null && !point.reason}
                        <span class="text-body-compact-01 text-text-primary"
                            >Registration {point.id}{point.canEdit
                                ? ""
                                : " · read-only"}</span
                        >
                    {/if}
                </span>
            {/if}
            {#if shown.length > 0 || folded.length > 0}
                {@render divider()}
            {/if}
            {#each shown as id (id)}
                <span data-option={id} class="flex shrink-0 items-center"
                    ><ToolOption {id} {viewport} /></span
                >
            {/each}
            {#if folded.length}
                <OverflowMenu label="More" size="icon-xs">
                    {#each folded as id (id)}
                        <div
                            data-option={id}
                            class="flex items-center px-2 py-1"
                        >
                            <ToolOption {id} {viewport} />
                        </div>
                    {/each}
                </OverflowMenu>
            {/if}
            <div class="ms-auto flex shrink-0">
                <KeysPopover lists={keyLists} iconOnly={!md.current} />
            </div>
        </div>
        <!-- Always mounted, so screen readers announce a new warning or instruction. A tip stays outside: arming a tool doesn't read it out. -->
        <div role="status">
            {#if reason}
                {@render message(reason, "warning")}
            {:else if instruction}
                {@render message(instruction, "info")}
            {/if}
        </div>
        {#if !reason && !instruction}
            <p
                class="min-h-8 px-4 py-1.75 text-body-compact-01 whitespace-normal text-text-secondary"
            >
                {tip ?? ""}
            </p>
        {/if}
    </div>
</div>
