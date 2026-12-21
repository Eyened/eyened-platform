<!--
@component
The registration view's bar, across the top of the view: its name, the pair, the blend modes (with Play and Swap while Flicker is on), Appearance, and Back to grid at the end. What acts or opens more is an icon; a thin line sits between kinds.
When the bar is full, the pair text folds first, then the name's word, then the bar wraps; Back to grid never folds. Its controls are Tab stops in reading order.
-->
<script lang="ts">
    import { Button } from "$lib/components/ui/button/index.js";
    import { ToggleGroup } from "$lib/components/ui/toggle-group/index.js";
    import * as Tooltip from "$lib/components/ui/tooltip/index.js";
    import BlendStyleFields from "$lib/layers/BlendStyleFields.svelte";
    import type { BlendRole } from "$lib/layers/blendStyles";
    import type { ViewerWindowContext } from "$lib/viewer-window/viewerWindowContext.svelte";
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import ArrowsHorizontal from "carbon-icons-svelte/lib/ArrowsHorizontal.svelte";
    import ColorSwitch from "carbon-icons-svelte/lib/ColorSwitch.svelte";
    import Flash from "carbon-icons-svelte/lib/Flash.svelte";
    import HeatMap_03 from "carbon-icons-svelte/lib/HeatMap_03.svelte";
    import JoinInner from "carbon-icons-svelte/lib/JoinInner.svelte";
    import Pause from "carbon-icons-svelte/lib/Pause.svelte";
    import Play from "carbon-icons-svelte/lib/Play.svelte";
    import Return from "carbon-icons-svelte/lib/Return.svelte";
    import ShapeJoin from "carbon-icons-svelte/lib/ShapeJoin.svelte";
    import { getContext, tick, untrack } from "svelte";
    import type { ViewportTitle } from "./imageMeta";
    import BarGroup, { markLineStarts } from "./tools/BarGroup.svelte";
    import BarPopover from "./tools/BarPopover.svelte";
    import {
        VIEW_POSITIONS,
        type RegistrationView,
        type Workspace,
    } from "./workspace.svelte";

    let { titleFor }: { titleFor: (imageId: string) => ViewportTitle | null } =
        $props();

    const workspace = getContext<Workspace>("workspace");
    // Read only inside the Appearance popover.
    const win = getContext<ViewerWindowContext | undefined>(
        "viewerWindowContext",
    );
    // RegistrationView mounts this only while the view is open.
    const view = $derived(workspace.registrationView!);
    const blend = $derived(
        workspace.handleAt(VIEW_POSITIONS.blend)?.layers?.blend ?? null,
    );

    const fixedTitle = $derived(titleFor(view.fixed));
    /** "CF F2 · 2024-03-12": the cells share patient and eye, so they are said once. */
    function shortName(imageId: string | null): string {
        const title = imageId ? titleFor(imageId) : null;
        if (!title) return "";
        return [
            [title.modality, title.twin].filter(Boolean).join(" "),
            title.date,
        ]
            .filter(Boolean)
            .join(" · ");
    }
    const lead = $derived(
        [fixedTitle?.patient, fixedTitle?.eye].filter(Boolean).join(" · "),
    );
    // ASSUMPTION: an empty Moving reads "empty", as its cell is named "Moving, empty".
    const names = $derived([
        { role: "Fixed", name: shortName(view.fixed) },
        { role: "Moving", name: shortName(view.moving) || "empty" },
    ]);

    const MODES = [
        { value: "overlay", label: "Overlay", icon: JoinInner },
        { value: "checker", label: "Checker", icon: HeatMap_03 },
        { value: "flicker", label: "Flicker", icon: Flash },
    ];

    // Flicker shows each image whole, so only Overlay and Checker tint.
    const tinted = $derived(view.mode !== "flicker");
    const sections = $derived(
        (
            [
                ["Fixed", view.fixed, "this"],
                ["Moving", view.moving, "other"],
            ] as const
        ).flatMap(([label, imageId, role]) => {
            const image = imageId ? win?.images.get(imageId) : undefined;
            return image
                ? [
                      {
                          label,
                          image,
                          role: role as BlendRole,
                          name: shortName(imageId),
                      },
                  ]
                : [];
        }),
    );

    /** Why the flicker can't play or swap; null when it can. */
    const cantFlicker = $derived(
        blend?.aligned
            ? null
            : view.moving
              ? "Flicker needs 3 pairs"
              : "Flicker needs a Moving image",
    );
    const cantSwap = $derived(
        cantFlicker ?? (blend?.playing ? "Pause the flicker to swap" : null),
    );

    const back = () => void workspace.leaveRegistrationView();

    let bar: HTMLElement | undefined = $state();
    /** 0: nothing folded; 1: the pair text; 2: also the name's word; 3: the bar wraps as well. */
    let folds = $state(0);
    const wraps = $derived(folds === 3);
    let fitting = 0;
    /** Starts with nothing folded, then folds one step at a time until the bar fits. */
    async function fit() {
        const el = bar;
        if (!el) return;
        const run = ++fitting;
        folds = 0;
        await tick();
        while (
            run === fitting &&
            folds < 3 &&
            el.scrollWidth > el.clientWidth
        ) {
            folds += 1;
            await tick();
        }
        if (run === fitting) markLineStarts(el);
    }
    // Fits again when the bar's width or what it shows changes.
    $effect(() => {
        void names;
        void view.mode;
        if (!bar) return;
        untrack(() => void fit());
        const el = bar;
        let width = el.clientWidth;
        const observer = new ResizeObserver(() => {
            if (el.clientWidth === width) return;
            width = el.clientWidth;
            void fit();
        });
        observer.observe(el);
        return () => observer.disconnect();
    });
</script>

<div
    bind:this={bar}
    data-slot="view-bar"
    role="group"
    aria-label="Registration view"
    style:flex-wrap={wraps ? "wrap" : undefined}
    class="flex {wraps
        ? 'min-h-10 py-2'
        : 'h-10'} shrink-0 items-center gap-x-4.25 gap-y-2 overflow-hidden border-b border-border-subtle-01 bg-layer-01 px-3 whitespace-nowrap"
>
    <span
        data-slot="view-name"
        class="flex shrink-0 items-center gap-2 text-heading-compact-01 text-text-primary"
    >
        <ShapeJoin aria-hidden="true" />
        {#if folds < 2}<span data-slot="view-name-word">Registration view</span
            >{/if}
    </span>
    {#if folds < 1}
        <BarGroup class="shrink-0">
            <!-- Each name cuts with …; the tooltip shows the pair whole. The text itself is whole, so it is read whole. -->
            <Tooltip.Provider delayDuration={100}>
                <Tooltip.Root>
                    <Tooltip.Trigger>
                        {#snippet child({ props })}
                            <span
                                {...props}
                                tabindex="-1"
                                class="flex shrink-0 items-center gap-3 text-label-01 text-text-primary"
                            >
                                <b class="font-semibold">{lead}</b>
                                <span
                                    class="grid grid-cols-[auto_auto] gap-x-2 text-text-secondary"
                                >
                                    {#each names as { role, name } (role)}
                                        <span>{role}</span>
                                        <span
                                            class="max-w-60 truncate text-text-primary"
                                            >{name}</span
                                        >
                                    {/each}
                                </span>
                            </span>
                        {/snippet}
                    </Tooltip.Trigger>
                    <Tooltip.Content>
                        {lead}
                        {#each names as { role, name } (role)}
                            <span class="block">{role} · {name}</span>
                        {/each}
                    </Tooltip.Content>
                </Tooltip.Root>
            </Tooltip.Provider>
        </BarGroup>
    {/if}
    <BarGroup class="shrink-0 gap-2">
        <span aria-hidden="true" class="text-label-01 text-text-secondary"
            >Blend</span
        >
        <ToggleGroup
            label="Blend"
            value={view.mode}
            onchange={(mode) =>
                workspace.setViewMode(mode as RegistrationView["mode"])}
            items={MODES}
        />
    </BarGroup>
    {#if view.mode === "flicker"}
        <!-- aria-disabled with its reason, so an icon that can't be used still says its name and why. -->
        <BarGroup class="shrink-0 gap-1">
            <IconButton
                size="icon-xs"
                label={blend?.playing ? "Pause flicker" : "Play flicker"}
                description={cantFlicker ?? undefined}
                aria-disabled={cantFlicker !== null || undefined}
                onclick={() => {
                    if (cantFlicker !== null) return;
                    if (blend?.playing) blend.pause();
                    else blend?.play();
                }}
                >{#if blend?.playing}<Pause />{:else}<Play />{/if}</IconButton
            >
            <IconButton
                size="icon-xs"
                label="Swap"
                description={cantSwap ?? undefined}
                aria-disabled={cantSwap !== null || undefined}
                onclick={() => {
                    if (cantSwap === null) blend?.swap();
                }}><ArrowsHorizontal /></IconButton
            >
        </BarGroup>
    {/if}
    <BarGroup class="shrink-0">
        <BarPopover
            label="Appearance"
            moveFocus
            class="flex w-72 flex-col gap-4"
        >
            {#snippet trigger(props)}
                <IconButton {...props} size="icon-xs" label="Appearance"
                    ><ColorSwitch /></IconButton
                >
            {/snippet}
            {#each sections as section, i (section.label)}
                {#if i > 0}<hr class="border-border-subtle-01" />{/if}
                <BlendStyleFields
                    image={section.image}
                    role={section.role}
                    styles={win!.blendStyles}
                    label={section.label}
                    device="{section.name} · in every blend with this image"
                    resetName="Reset {section.label}"
                    fields={tinted
                        ? ["tint", "colour", "opacity", "reset"]
                        : ["reset"]}
                />
            {/each}
        </BarPopover>
    </BarGroup>
    <span class="ms-auto flex shrink-0">
        <Button
            variant="outline"
            size="xs"
            data-registration-back
            onclick={back}>Back to grid<Return /></Button
        >
    </span>
</div>
