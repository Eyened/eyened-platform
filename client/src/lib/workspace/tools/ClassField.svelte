<!--
@component
Segment's Class field: the class a stroke writes into a MultiClass segmentation, or the labels it writes into a MultiLabel one. A 24 px Carbon Dropdown or multiselect. The closed field names the class or the ticked labels, cut with … when the bar is short and whole in its tooltip. When the list closes, focus goes to the image.
-->
<script lang="ts">
    import { Label } from "$lib/components/ui/label/index.js";
    import { MultiSelectOption } from "$lib/components/ui/multi-select/index.js";
    import * as Select from "$lib/components/ui/select/index.js";
    import * as Tooltip from "$lib/components/ui/tooltip/index.js";
    import { isDrawableSubfeatureIndex } from "$lib/viewer-window/panelSegmentation/subfeatureBits";
    import { colors } from "$lib/viewer/overlays/colors";
    import { getContext } from "svelte";
    import type { LayersTarget, Workspace } from "../workspace.svelte";

    let { layers }: { layers: LayersTarget } = $props();
    const uid = $props.id();
    const workspace = getContext<Workspace>("workspace");

    const segmentationContext = $derived(
        layers.mainViewerContext.segmentationContext,
    );
    const segmentation = $derived(
        segmentationContext.segmentationItem?.segmentation,
    );
    const classes = $derived(
        (segmentation?.feature.subfeatures ?? []).filter(({ index }) =>
            isDrawableSubfeatureIndex(index),
        ),
    );
    const active = $derived([segmentationContext.activeIndices].flat());
    const chosen = $derived(
        classes.filter(({ index }) => active.includes(index)),
    );
    const text = $derived(chosen.map(({ name }) => name).join(", "));

    let open = $state(false);
    let tipOpen = $state(false);

    /** Runs once the list has gone, so Tab or a click elsewhere has already moved the focus and keeps it. */
    function openChangeDone(isOpen: boolean) {
        if (isOpen) return;
        const at = document.activeElement;
        if (
            at === document.body ||
            at?.id === uid ||
            // A pick by mouse leaves focus in the list, which is going.
            at?.closest('[role="listbox"]')
        )
            void workspace.focusImages(layers.viewerContext);
    }
</script>

{#snippet chip(index: number)}
    <span
        data-slot="class-chip"
        aria-hidden="true"
        class="me-2 inline-block size-3 border border-border-inverse align-middle"
        style:background-color="rgb({colors[index - 1]})"
    ></span>
{/snippet}

{#snippet field(isMulti: boolean)}
    <Tooltip.Provider delayDuration={100}>
        <!-- Not over an open list, where it would also take the first Esc. -->
        <Tooltip.Root
            bind:open={() => tipOpen && !open, (next) => (tipOpen = next)}
        >
            <Tooltip.Trigger>
                {#snippet child({ props })}
                    <!-- A combobox, as a plain button can't take the aria-activedescendant that bits-ui sets while the list is open. -->
                    <Select.Trigger
                        {...props}
                        id={uid}
                        data-slot="select-trigger"
                        role="combobox"
                        aria-labelledby="{uid}-label"
                        aria-controls={open ? `${uid}-list` : undefined}
                        class="h-6 min-w-0 ps-2 pe-9"
                    >
                        {#if text}
                            {#if !isMulti}{@render chip(
                                    chosen[0].index,
                                )}{/if}{text}
                        {:else}
                            <span class="text-text-helper">Choose a class</span>
                        {/if}
                    </Select.Trigger>
                {/snippet}
            </Tooltip.Trigger>
            <Tooltip.Content size="icon"
                >{text || "Choose a class"}</Tooltip.Content
            >
        </Tooltip.Root>
    </Tooltip.Provider>
{/snippet}

<Label id="{uid}-label" for={uid} class="sr-only">Class</Label>
<!-- No `items`, so a letter typed on the closed field doesn't change what a stroke writes. The list can be wider than the field, which may be cut short. -->
{#if segmentation?.data_representation === "MultiLabel"}
    <Select.Root
        type="multiple"
        bind:open
        onOpenChangeComplete={openChangeDone}
        bind:value={
            () => active.map(String),
            (ticked) =>
                (segmentationContext.activeIndices = ticked
                    .map(Number)
                    .sort((a, b) => a - b))
        }
    >
        {@render field(true)}
        <Select.Content
            id="{uid}-list"
            aria-label="Class"
            class="max-h-33 w-auto max-w-120 min-w-(--bits-select-anchor-width)"
        >
            {#each classes as { index, name } (index)}
                <MultiSelectOption
                    value={String(index)}
                    label={name}
                    class="h-6"
                />
            {/each}
        </Select.Content>
    </Select.Root>
{:else}
    <Select.Root
        type="single"
        bind:open
        onOpenChangeComplete={openChangeDone}
        bind:value={
            () => String(active[0] ?? ""),
            (picked) => (segmentationContext.activeIndices = Number(picked))
        }
    >
        {@render field(false)}
        <Select.Content
            id="{uid}-list"
            aria-label="Class"
            class="max-h-33 w-auto max-w-120 min-w-(--bits-select-anchor-width)"
        >
            {#each classes as { index, name } (index)}
                <Select.Item value={String(index)} label={name} class="h-6">
                    {@render chip(index)}{name}
                </Select.Item>
            {/each}
        </Select.Content>
    </Select.Root>
{/if}
