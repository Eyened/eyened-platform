<!--
@component
A volume's slice on the view bar: "B-scan [26 ▾] / 49" and Lock. The field takes any number and lists the slices with
segmentation; without any it is a plain number field. Numbers are shown 1-based; the stored index stays 0-based.
-->
<script lang="ts">
    import { Button } from "$lib/components/ui/button/index.js";
    import * as Select from "$lib/components/ui/select/index.js";
    import * as Tooltip from "$lib/components/ui/tooltip/index.js";
    import { cn } from "$lib/utils.js";
    import { Combobox, mergeProps } from "bits-ui";
    import ChevronDown from "carbon-icons-svelte/lib/ChevronDown.svelte";
    import Locked from "carbon-icons-svelte/lib/Locked.svelte";
    import Unlocked from "carbon-icons-svelte/lib/Unlocked.svelte";
    import { flushSync, getContext } from "svelte";
    import type { HTMLInputAttributes } from "svelte/elements";
    import type { MainViewerContext } from "./overlays/MainViewerContext.svelte";
    import type { ViewerContext } from "./viewerContext.svelte";

    const uid = $props.id();
    /** `quiet`: the bar is out of use, so Lock shows only while it is on. `narrowest`: no room for the total and the list's button. */
    let {
        quiet = false,
        narrowest = false,
    }: { quiet?: boolean; narrowest?: boolean } = $props();
    const viewerContext = getContext<ViewerContext>("viewerContext");
    const mainViewerContext =
        getContext<MainViewerContext>("mainViewerContext");
    const { depth } = viewerContext.image;
    const word =
        viewerContext.image.orientation === "axial" ? "B-scan" : "Slice";

    /** The field without the list's button. */
    const NUMBER_ONLY = "w-[calc(var(--digits)+0.625rem)] pe-1";

    const scans = $derived(mainViewerContext.segmentationContext.scan_indices);
    // The pointer from another viewer can land between slices or past the ends.
    const index = $derived(
        Math.max(0, Math.min(depth - 1, Math.round(viewerContext.index))),
    );
    const locked = $derived(viewerContext.sliceLocked);

    /** The text being typed; null while the field shows the current number. */
    let typed = $state<string | null>(null);
    let open = $state(false);
    // Only ↑ and ↓ choose an option, so Enter after typing goes to the typed number and not to a longer match.
    let choosing = $state(false);
    const shown = $derived(
        scans.filter((s) => String(s + 1).startsWith(typed?.trim() ?? "")),
    );
    // No match shows no list, not an empty panel.
    const listOpen = $derived(open && shown.length > 0);

    // bits-ui gives the list no id, which aria-controls needs.
    let list = $state<HTMLElement | null>(null);
    $effect(() => {
        if (list) list.id = `${uid}-list`;
    });

    function setOpen(on: boolean) {
        open = on;
        if (!on) choosing = false;
    }

    /** Goes to the typed number, snapped to the ends; anything else puts the current number back. */
    function commit() {
        const text = typed?.trim() ?? "";
        typed = null;
        setOpen(false);
        if (/^\d+$/.test(text))
            viewerContext.setIndex(
                Math.max(1, Math.min(depth, Number(text))) - 1,
            );
    }

    function pick(slice: string) {
        typed = null;
        viewerContext.setIndex(Number(slice));
        viewerContext.returnFocus();
    }

    /** Selects the number just gone to, so the next one typed replaces it. */
    function selectNumber(input: HTMLInputElement) {
        flushSync(); // writing the new number drops a selection made before it
        input.select();
    }

    type Field = KeyboardEvent & { currentTarget: HTMLInputElement };

    function onkeydown(e: Field) {
        if (e.key === "Enter") {
            commit();
            selectNumber(e.currentTarget);
        } else if (e.key === "Escape") {
            typed = null;
            viewerContext.canvas2D.parentElement?.focus();
        }
    }

    function onplainkeydown(e: Field) {
        if (e.key !== "ArrowUp" && e.key !== "ArrowDown") {
            onkeydown(e);
            return;
        }
        e.preventDefault();
        typed = null;
        const step = e.key === "ArrowUp" ? -1 : 1;
        viewerContext.setIndex(Math.max(0, Math.min(depth - 1, index + step)));
    }

    /** `move` is bits-ui's own handler: it moves the highlight and picks the highlighted option. */
    function oncombokeydown(e: Field, move: (e: KeyboardEvent) => void) {
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            // The first arrow shows the option bits-ui already highlights: the current one, or the first match.
            if (listOpen && choosing) move(e);
            open = true;
            choosing = true;
        } else if (e.key === "Enter" && listOpen && choosing) {
            move(e);
            typed = null;
            selectNumber(e.currentTarget);
        } else if (e.key === "Escape" && listOpen) {
            setOpen(false);
        } else {
            onkeydown(e);
        }
    }
</script>

{#snippet field(props: HTMLInputAttributes, className: string)}
    <input
        {...props}
        type="text"
        inputmode="numeric"
        autocomplete="off"
        aria-label="Go to {word}, 1 to {depth}"
        title={narrowest ? `Go to ${word}, 1 to ${depth}` : undefined}
        value={typed ?? String(index + 1)}
        onfocus={(e) => e.currentTarget.select()}
        onclick={(e) => e.currentTarget.select()}
        onblur={commit}
        class={cn(
            "h-6 border-0 border-b border-border-strong-01 bg-field-01 ps-1 text-end text-text-primary hover:bg-field-hover-01",
            className,
        )}
    />
{/snippet}

<!-- The field is as wide as the largest number. -->
<div
    class="flex flex-none items-center gap-1 pe-2 text-label-01 whitespace-nowrap text-text-secondary tabular-nums @max-[280px]:gap-0.5 @max-[280px]:pe-0"
    style:--digits="{String(depth).length}ch"
>
    <span class="@max-[460px]:hidden">{word}</span>
    {#if scans.length > 0}
        <Combobox.Root
            type="single"
            allowDeselect={false}
            bind:open={() => listOpen, setOpen}
            bind:value={() => String(index), pick}
        >
            <div class="relative flex">
                <Combobox.Input>
                    {#snippet child({ props })}
                        {@render field(
                            {
                                ...props,
                                "aria-controls": listOpen
                                    ? `${uid}-list`
                                    : undefined,
                                "aria-activedescendant": choosing
                                    ? (props["aria-activedescendant"] as string)
                                    : undefined,
                                oninput: (e) => {
                                    typed = e.currentTarget.value;
                                    open = true;
                                    choosing = false;
                                    flushSync(); // render the filtered list before bits-ui highlights its first option
                                    (props.oninput as (e: Event) => void)(e);
                                },
                                onkeydown: (e) =>
                                    oncombokeydown(
                                        e,
                                        props.onkeydown as (
                                            e: KeyboardEvent,
                                        ) => void,
                                    ),
                            },
                            narrowest
                                ? NUMBER_ONLY
                                : "w-[calc(var(--digits)+1.875rem)] pe-6 @max-[280px]:w-[calc(var(--digits)+1.5rem)] @max-[280px]:ps-0",
                        )}
                    {/snippet}
                </Combobox.Input>
                {#if !narrowest}
                    <Combobox.Trigger
                        tabindex={-1}
                        aria-label={listOpen ? "Close" : "Open"}
                        title={listOpen ? "Close" : "Open"}
                        class="absolute end-0 top-0 flex size-6 cursor-pointer items-center justify-center text-icon-primary"
                    >
                        <ChevronDown
                            aria-hidden="true"
                            class={cn(
                                "transition-transform",
                                listOpen && "rotate-180",
                            )}
                        />
                    </Combobox.Trigger>
                {/if}
            </div>
            <Select.Content
                bind:ref={list}
                aria-label="{word}s with segmentation"
                side="top"
                align="start"
                class="max-h-57 w-48"
            >
                <Combobox.Group>
                    <Combobox.GroupHeading
                        class="flex h-6 items-center px-4 text-label-01 text-text-secondary"
                    >
                        With segmentation · {scans.length} of {depth}
                    </Combobox.GroupHeading>
                    {#each shown as slice (slice)}
                        <Select.Item
                            value={String(slice)}
                            label={String(slice + 1)}
                            class={cn(
                                "h-6",
                                !choosing && "data-highlighted:outline-0",
                            )}
                        />
                    {/each}
                </Combobox.Group>
            </Select.Content>
        </Combobox.Root>
    {:else}
        {@render field(
            {
                oninput: (e) => (typed = e.currentTarget.value),
                onkeydown: onplainkeydown,
            },
            NUMBER_ONLY,
        )}
    {/if}
    {#if !narrowest}/ {depth}{/if}
    <Tooltip.Provider delayDuration={100}>
        <Tooltip.Root>
            <Tooltip.Trigger>
                {#snippet child({ props })}
                    <Button
                        {...mergeProps(props, {
                            onclick: () =>
                                viewerContext.viewerWindowContext.viewState?.setLocked(
                                    viewerContext.image.image_id,
                                    !locked,
                                ),
                        })}
                        variant="ghost"
                        size="xs"
                        aria-label="Lock"
                        aria-pressed={locked}
                        style={quiet && !locked
                            ? "visibility: hidden"
                            : undefined}
                        aria-describedby="{uid}-lock"
                        class="ms-1 px-2 aria-pressed:bg-layer-selected-01 aria-pressed:hover:bg-layer-selected-hover-01 @max-[280px]:ms-0 @max-[280px]:px-0.5"
                    >
                        {#if locked}<Locked />{:else}<Unlocked />{/if}
                        <span class="@max-[460px]:hidden">Lock</span>
                    </Button>
                {/snippet}
            </Tooltip.Trigger>
            <Tooltip.Content>{@render lockReach()}</Tooltip.Content>
        </Tooltip.Root>
    </Tooltip.Provider>
    <!-- The description on focus, before the tooltip opens; hidden elements still describe. -->
    <span id="{uid}-lock" hidden>{@render lockReach()}</span>
</div>

{#snippet lockReach()}Lock this {word} in every viewport showing this image (the
    wheel, ↑ ↓ and the crosshair stop moving it){/snippet}
