<!--
@component
A viewport's bottom bar: render mode, W/L and, on B-scans, stretch, in the largest state that fits; in a series its slider; then the states,
which never fold: on volumes the slice field and Lock, while a blend flickers Swap and Pause, then Hide overlays, in the same corner on every image.
Out of use, the bar shows only the slice field, a series' date and the states that are on.
-->
<script lang="ts" module>
    import type { BarWidths } from "./viewControlsFit";

    // A type's control widths are fixed, so each is measured once.
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- A plain cache; nothing reads it reactively.
    const measured = new Map<string, BarWidths>();
</script>

<script lang="ts">
    import { Button } from "$lib/components/ui/button/index.js";
    import { Dropdown } from "$lib/components/ui/dropdown/index.js";
    import * as Popover from "$lib/components/ui/popover/index.js";
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import { Separator } from "$lib/components/ui/separator/index.js";
    import { Slider } from "$lib/components/ui/slider/index.js";
    import { ToggleGroup } from "$lib/components/ui/toggle-group/index.js";
    import type { ViewportBlend } from "$lib/layers/viewportBlend.svelte";
    import ArrowsHorizontal from "carbon-icons-svelte/lib/ArrowsHorizontal.svelte";
    import BrightnessContrast from "carbon-icons-svelte/lib/BrightnessContrast.svelte";
    import ChevronDown from "carbon-icons-svelte/lib/ChevronDown.svelte";
    import Pause from "carbon-icons-svelte/lib/Pause.svelte";
    import Play from "carbon-icons-svelte/lib/Play.svelte";
    import View from "carbon-icons-svelte/lib/View.svelte";
    import ViewOff from "carbon-icons-svelte/lib/ViewOff.svelte";
    import { getContext, type Snippet } from "svelte";
    import { RENDER_MODE_DIGITS } from "$lib/workspace/tools/keymap";
    import LevelField from "./LevelField.svelte";
    import SeriesControls from "./SeriesControls.svelte";
    import SliceControls from "./SliceControls.svelte";
    import {
        barState,
        nonDefaultLabel,
        seriesBarState,
        notchToStretch,
        shortStretch,
        STRETCH_NOTCHES,
        STRETCH_PRESETS,
        stretchPreset,
        stretchToNotch,
    } from "./viewControlsFit";
    import { getAvailableRenderModes, type RenderMode } from "./viewer-utils";
    import type { ViewerContext } from "./viewerContext.svelte";

    let {
        blend,
    }: {
        /** The viewport's blend; none in the registration view's Blend, whose controls are on the view's bar. */
        blend?: ViewportBlend;
    } = $props();

    const viewerContext = getContext<ViewerContext>("viewerContext");
    /** The viewport is selected or under the pointer. */
    const viewportInUse =
        getContext<(() => boolean) | undefined>("viewportInUse") ??
        (() => true);
    const { image } = viewerContext;
    const hasStretch = image.orientation === "axial";
    const colour = image.supportsColorRenderModes;
    // W/L is stored as 0–1; the slider steps through the image's own sample values.
    const levels = image.grayLevels ?? 255;
    const levelDigits = String(levels).length;
    const kind = `${hasStretch ? "bscan" : colour ? "colour" : "grey"}-${levelDigits}`;

    const modes = getAvailableRenderModes(colour);
    const items = modes.map((mode) => ({
        id: mode,
        text: mode,
        hint: Object.entries(RENDER_MODE_DIGITS)
            .find(([, m]) => m === mode)?.[0]
            .slice("Digit".length),
    }));
    const presets = STRETCH_PRESETS.map((p) => ({
        value: String(p),
        text: String(p),
        label: `Stretch ${p}×`,
    }));

    let widths = $state(measured.get(kind) ?? null);
    let available = $state(0);
    let barWidth = $state(0);
    let fullRow: HTMLElement | undefined = $state();
    let compactRow: HTMLElement | undefined = $state();
    let foldedRow: HTMLElement | undefined = $state();
    let barElement: HTMLElement | null = $state(null);
    let popoverContent: HTMLElement | null = $state(null);
    // An open popover keeps its button in sight, so focus can go back to it.
    const quiet = $derived(!viewportInUse() && popoverContent === null);
    const visibility = $derived(quiet ? "hidden" : undefined);

    // A blend's controls show only while it draws.
    const blendDraws = $derived(
        blend !== undefined && blend.active && !blend.hidden && !blend.cause,
    );

    const inSeries = $derived(blendDraws && blend?.mode === "series");
    let dateWidth = $state(0);

    const shown = $derived(
        widths &&
            (inSeries
                ? seriesBarState(widths, barWidth, dateWidth)
                : barState(widths, available)),
    );
    const low = $derived(Math.round(viewerContext.windowLevel.min * levels));
    const high = $derived(Math.round(viewerContext.windowLevel.max * levels));
    const stretchText = $derived(shortStretch(viewerContext.stretch));
    const foldedLabel = $derived(
        nonDefaultLabel({
            mode: viewerContext.renderMode,
            windowLevel: viewerContext.windowLevel,
            defaultWindowLevel: viewerContext.defaultWindowLevel,
            stretch: hasStretch ? viewerContext.stretch : undefined,
            defaultStretch: viewerContext.defaultStretch,
            levels,
        }),
    );

    $effect(() => {
        if (widths || !compactRow || !foldedRow || available === 0) return;
        widths = {
            full: fullRow ? fullRow.offsetWidth : null,
            compact: compactRow.offsetWidth,
            folded: foldedRow.offsetWidth,
        };
        measured.set(kind, widths);
    });

    // An unavailable mode falls back to Original.
    $effect(() => {
        if (!modes.includes(viewerContext.renderMode))
            viewerContext.renderMode = "Original";
    });

    // A press outside the menu closes it after the pressed element took focus, so only reclaim focus the menu or bar still holds.
    function returnFocusAfterMenu() {
        const active = document.activeElement;
        if (
            active === document.body ||
            barElement?.contains(active) ||
            active?.closest("[data-slot=select-content]")
        )
            viewerContext.returnFocus();
    }

    // The refit runs here, not in an effect: an effect would also refit on mount.
    function setStretch(stretch: number) {
        viewerContext.stretch = stretch;
        viewerContext.initTransform();
    }
</script>

{#snippet modeControl()}
    <div class={colour ? "w-56 flex-none" : "w-32 flex-none"}>
        <Dropdown
            {items}
            size="sm"
            hideLabel
            onclose={returnFocusAfterMenu}
            direction="top"
            labelText="Render mode"
            selectedId={viewerContext.renderMode}
            onselect={(mode) => (viewerContext.renderMode = mode as RenderMode)}
        />
    </div>
{/snippet}

{#snippet windowLevelControl()}
    <div role="group" aria-label="Window / level" class="control">
        <span class="name">W/L</span>
        <LevelField
            label="Window low"
            value={low}
            min={0}
            max={high}
            digits={levelDigits}
            onchange={(value) =>
                (viewerContext.windowLevel = {
                    ...viewerContext.windowLevel,
                    min: value / levels,
                })}
        />
        <Slider
            class="mx-2 w-20"
            oncommit={() => viewerContext.returnFocus()}
            min={0}
            max={levels}
            labels={["Window low", "Window high"]}
            values={[low, high]}
            onchange={([min, max]) => {
                viewerContext.windowLevel = {
                    min: min / levels,
                    max: max / levels,
                };
            }}
        />
        <LevelField
            label="Window high"
            value={high}
            min={low}
            max={levels}
            digits={levelDigits}
            onchange={(value) =>
                (viewerContext.windowLevel = {
                    ...viewerContext.windowLevel,
                    max: value / levels,
                })}
        />
    </div>
{/snippet}

{#snippet stretchControls()}
    <div role="group" aria-label="Stretch" class="control">
        <span class="name">Stretch</span>
        <ToggleGroup
            label="Stretch presets"
            items={presets}
            value={stretchPreset(viewerContext.stretch)}
            onchange={(p) => setStretch(Number(p))}
        />
        <Slider
            class="mx-2 w-20"
            oncommit={() => viewerContext.returnFocus()}
            min={0}
            max={STRETCH_NOTCHES}
            labels={["Stretch"]}
            valueTexts={[`${viewerContext.stretch.toFixed(1)}×`]}
            values={[stretchToNotch(viewerContext.stretch)]}
            onchange={([notch]) => setStretch(notchToStretch(notch))}
        />
        <span class="value">{viewerContext.stretch.toFixed(1)}×</span>
    </div>
{/snippet}

{#snippet popover(
    text: string,
    content: Snippet,
    folded = false,
    description?: string,
)}
    <Popover.Root>
        <Popover.Trigger>
            {#snippet child({ props })}
                {#if folded}
                    <IconButton
                        {...props}
                        size="icon-xs"
                        label={text}
                        {description}
                    >
                        <BrightnessContrast />
                    </IconButton>
                {:else}
                    <!-- Stretch has a fixed minimum, so its measured width holds for every value. -->
                    <Button
                        {...props}
                        variant="ghost"
                        size="sm"
                        class="min-w-33">{text} <ChevronDown /></Button
                    >
                {/if}
            {/snippet}
        </Popover.Trigger>
        <!-- The folded popover opens beside the viewport, so the image stays visible while it is adjusted. -->
        <Popover.Content
            bind:ref={popoverContent}
            data-slot="filter-popover"
            role="dialog"
            aria-label={text}
            customAnchor={folded ? barElement : null}
            side={folded ? "right" : "top"}
            align={folded ? "end" : "start"}
            class="flex w-auto flex-col items-start gap-3 shadow-popover"
        >
            {@render content()}
        </Popover.Content>
    </Popover.Root>
{/snippet}

{#snippet stretchPopover()}
    {#if hasStretch}
        {@render popover(`Stretch ${stretchText}`, stretchControls)}
    {/if}
{/snippet}

{#snippet everyControl()}
    {@render modeControl()}
    {@render windowLevelControl()}
    {#if hasStretch}
        {@render stretchControls()}
    {/if}
{/snippet}

<div
    role="group"
    aria-label="View controls"
    class="bar @container"
    bind:this={barElement}
    bind:clientWidth={barWidth}
>
    {#if viewerContext.renderControls}
        <div
            class="fit"
            style:flex={!inSeries
                ? undefined
                : shown === "icon"
                  ? "none"
                  : "1 0 auto"}
            style:visibility
            bind:clientWidth={available}
        >
            {#if !widths}
                <div class="measure" inert aria-hidden="true">
                    {#if hasStretch}
                        <div class="row" data-row="full" bind:this={fullRow}>
                            {@render everyControl()}
                        </div>
                    {/if}
                    <div class="row" data-row="compact" bind:this={compactRow}>
                        {@render modeControl()}
                        {@render windowLevelControl()}
                        {@render stretchPopover()}
                    </div>
                    <div class="row" data-row="folded" bind:this={foldedRow}>
                        {@render popover("View", everyControl, true)}
                        <!-- Room for the start of the settings' names. -->
                        <span class="w-14"></span>
                    </div>
                </div>
            {:else if shown === "full"}
                <div class="row">{@render everyControl()}</div>
            {:else if shown === "compact"}
                <div class="row">
                    {@render modeControl()}
                    {@render windowLevelControl()}
                    {@render stretchPopover()}
                </div>
            {:else if shown === "folded"}
                <div class="row folded">
                    {@render popover("View", everyControl, true)}
                    <span class="value truncate" title={foldedLabel}
                        >{foldedLabel}</span
                    >
                </div>
            {:else}
                <div class="row icon">
                    {@render popover(
                        "View",
                        everyControl,
                        true,
                        foldedLabel || undefined,
                    )}
                </div>
            {/if}
        </div>
        <Separator
            orientation="vertical"
            decorative
            style={visibility && `visibility: ${visibility}`}
            class="mx-1 bg-border-subtle-01 data-[orientation=vertical]:h-4 @max-[280px]:mx-0.5"
        />
    {/if}
    {#if blend && inSeries}
        <SeriesControls
            {blend}
            {quiet}
            {barWidth}
            grow={shown === "icon"}
            bind:dateWidth
        />
    {/if}
    <span
        class="ms-auto flex flex-none items-center gap-1 pe-2 @max-[280px]:gap-0 @max-[280px]:pe-0"
    >
        {#if viewerContext.hasSlices}
            <SliceControls {quiet} narrowest={barWidth > 0 && barWidth < 160} />
        {/if}
        {#if blend && blendDraws && blend.mode === "flicker"}
            <IconButton
                size="icon-xs"
                label="Swap"
                description={blend.playing
                    ? "Pause the flicker to swap"
                    : undefined}
                aria-disabled={blend.playing || undefined}
                style={visibility && `visibility: ${visibility}`}
                onkeydown={(e) => {
                    // A held Enter clicks again and again, which would flash the image.
                    if (e.key === "Enter" && e.repeat) e.preventDefault();
                }}
                onclick={() => {
                    blend.swap();
                    viewerContext.returnFocus();
                }}><ArrowsHorizontal /></IconButton
            >
            <IconButton
                size="icon-xs"
                label={blend.playing ? "Pause flicker" : "Play flicker"}
                style={visibility && !blend.playing
                    ? `visibility: ${visibility}`
                    : undefined}
                onclick={() => {
                    if (blend.playing) blend.pause();
                    else blend.play();
                    viewerContext.returnFocus();
                }}
                >{#if blend.playing}<Pause />{:else}<Play />{/if}</IconButton
            >
        {/if}
        <IconButton
            size="icon-xs"
            label="Hide overlays"
            shortcut="Hold H"
            aria-pressed={viewerContext.hideToggle.on}
            style={visibility && !viewerContext.hideToggle.on
                ? `visibility: ${visibility}`
                : undefined}
            class="aria-pressed:bg-layer-selected-01 aria-pressed:hover:bg-layer-selected-hover-01"
            onclick={() => {
                viewerContext.hideToggle.on = !viewerContext.hideToggle.on;
                viewerContext.returnFocus();
            }}
        >
            {#if viewerContext.hideToggle.on}<ViewOff />{:else}<View />{/if}
        </IconButton>
    </span>
</div>

<style>
    .bar {
        position: absolute;
        inset: auto 0 0 0;
        z-index: 1;
        display: flex;
        align-items: center;
        height: 2rem;
        /* Not vertically: the series slider's tooltip opens above the bar. */
        overflow-x: clip;
        background: var(--color-background);
    }
    .fit {
        flex: 1;
        min-width: 1.5rem; /* View's icon */
        overflow: hidden;
    }
    .row {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        width: max-content;
        height: 2rem;
        padding-inline: 0.5rem;
        white-space: nowrap;
    }
    .row.folded {
        width: 100%;
    }
    .row.icon {
        padding-inline: 0;
    }
    .measure {
        position: absolute;
        visibility: hidden;
    }
    .control {
        display: flex;
        align-items: center;
        gap: 0.5rem;
    }
    .name,
    .value {
        font-size: var(--text-label-01);
        color: var(--color-text-secondary);
    }
    .value {
        min-width: 0;
        font-variant-numeric: tabular-nums;
    }
</style>
