<!--
@component
The open "Paint into" list under its field: the Feature box, then New and the grader's own segmentations on this image. Typing puts the matching features in New. A pick is an action: it closes the list and the keys go back to the image.
-->
<script lang="ts">
    import { Label } from "$lib/components/ui/label/index.js";
    import * as Select from "$lib/components/ui/select/index.js";
    import { features } from "$lib/data";
    import * as Tooltip from "$lib/components/ui/tooltip/index.js";
    import type { GlobalContext } from "$lib/data/globalContext.svelte";
    import type { TaskContext } from "$lib/tasks/TaskContext.svelte";
    import { toHex } from "$lib/utils";
    import { createQuestionableSegmentation } from "$lib/viewer-window/panelSegmentation/createSegmentationHelpers";
    import {
        getSegmentationKey,
        type Segmentation,
    } from "$lib/viewer-window/panelSegmentation/segmentationContext.svelte";
    import { representationName } from "$lib/viewer-window/panelSegmentation/segmentationUtils";
    import { Combobox } from "bits-ui";
    import { flushSync, getContext, tick } from "svelte";
    import type { FeatureGET } from "../../../types/openapi_types";
    import type { LayersTarget, Workspace } from "../workspace.svelte";

    let {
        id,
        layers,
        list,
        field,
    }: {
        /** The listbox's id, which the field names too. */
        id: string;
        /** The selected viewport's. */
        layers: LayersTarget;
        list: NonNullable<Workspace["paintInto"]>;
        /** The field the list hangs under. */
        field: HTMLElement;
    } = $props();
    const workspace = getContext<Workspace>("workspace");
    const globalContext = getContext<GlobalContext>("globalContext");
    const taskContext = getContext<TaskContext | undefined>("taskContext");
    const { mainViewerContext } = $derived(layers);
    const { segmentationContext } = $derived(mainViewerContext);
    let panel: HTMLElement | undefined = $state();
    let news: HTMLElement | null = $state(null);
    let input: HTMLElement | undefined = $state();
    $effect(() => input?.focus({ preventScroll: true }));

    const yours = $derived(
        segmentationContext.graderSegmentations.filter(
            ({ creator }) => creator.id === globalContext.user.id,
        ),
    );
    // One not listed or drawn yet has no colour.
    $effect(() => {
        for (const s of yours) mainViewerContext.getFeatureColor(s);
    });
    /** A one-class segmentation's colour; a class mask has none of its own. */
    function colorOf(s: Segmentation) {
        const kind = s.data_representation;
        if (kind === "MultiClass" || kind === "MultiLabel") return null;
        const color = mainViewerContext.assignedFeatureColor(s);
        return color ? toHex(color) : null;
    }

    const current = $derived.by(() => {
        const item = segmentationContext.segmentationItem;
        return item ? getSegmentationKey(item.segmentation) : "";
    });
    const typed = $derived(list.typed.trim().toLowerCase());
    const matches = $derived(
        features.filter((f) => f.name.toLowerCase().includes(typed)),
    );

    /** bits-ui always highlights an entry. It counts, and gets its outline, only once a match is typed or an arrow key is pressed, so Enter right after S picks nothing. */
    const quiet = $derived(
        !list.choosing &&
            "data-highlighted:outline-0 not-hover:not-data-selected:data-highlighted:text-text-secondary",
    );
    /** Whether a key was pressed in the box itself; until then a repeat comes from the key that opened the list. */
    let pressed = false;

    /** The entry under the pointer, or the highlighted one, while its name is cut. */
    let cut: { entry: HTMLElement; name: string } | null = $state.raw(null);
    let cutShown = $state(false);
    function showWhole(entry: HTMLElement | null) {
        // The innermost: a two-line entry cuts its first line.
        const name = [...(entry?.querySelectorAll(".truncate") ?? [])].at(-1);
        cutShown = !!name && name.scrollWidth > name.clientWidth;
        if (entry && name && cutShown)
            cut = { entry, name: name.textContent!.trim() };
    }
    async function showHighlighted() {
        await tick();
        showWhole(
            list.choosing
                ? (panel?.querySelector<HTMLElement>("[data-highlighted]") ??
                      null)
                : null,
        );
    }
    const pointed = {
        onpointerenter: (e: PointerEvent) =>
            showWhole(e.currentTarget as HTMLElement),
        onpointerleave: () => (cutShown = false),
    };

    function close() {
        workspace.paintInto = null;
    }

    /** Every entry is an action, so nothing is kept but the target, which the pick or the create sets. */
    function pick(value: string) {
        close();
        layers.viewerContext.focus();
        segmentationContext.createFailed = null;
        // Any other pick takes the place of a waiting box.
        segmentationContext.regionToolActive = value === "region";
        if (value === "options") segmentationContext.createDialog = {};
        else if (value.startsWith("feature:"))
            void create(features.get(Number(value.slice("feature:".length)))!);
        else if (value !== "region")
            paintInto(yours.find((s) => getSegmentationKey(s) === value)!);
    }

    /** Makes one of the grader's own the target and opens its eye; the current target keeps its class and settings. */
    function paintInto(s: Segmentation) {
        if (segmentationContext.isActiveSegmentation(s))
            segmentationContext.shownSegmentations.add(getSegmentationKey(s));
        else
            segmentationContext.activateSegmentationItem(
                segmentationContext.getSegmentationItem(s),
            );
    }

    async function create(feature: FeatureGET) {
        // The viewport the pick was made in; another may be selected by the time it is done.
        const { image, axis } = layers.viewerContext;
        const into = segmentationContext;
        into.creating = feature.name;
        try {
            await createQuestionableSegmentation(
                globalContext,
                into,
                image,
                axis,
                feature,
                taskContext?.subTask.id,
            );
        } catch {
            into.createFailed = feature.name;
        } finally {
            into.creating = null;
        }
    }

    /** `move` is bits-ui's own handler: it moves the highlight, picks the highlighted entry and closes on Tab. Every other key is the text's. */
    function onkeydown(e: KeyboardEvent, move: (e: KeyboardEvent) => void) {
        if (!e.repeat) pressed = true;
        else if (!pressed) {
            e.preventDefault();
            return;
        }
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            // The first arrow shows the entry bits-ui already highlights.
            if (list.choosing) move(e);
            list.choosing = true;
            void showHighlighted();
        } else if (e.key === "Tab" || (e.key === "Enter" && list.choosing))
            move(e);
    }
</script>

{#snippet heading(text: string)}
    <Combobox.GroupHeading
        class="flex h-6 items-center px-4 text-label-01 text-text-secondary"
        >{text}</Combobox.GroupHeading
    >
{/snippet}

{#snippet nothing(text: string)}
    <Select.Item value="none" disabled aria-disabled="true" class="h-6"
        >{text}</Select.Item
    >
{/snippet}

<Combobox.Root
    type="single"
    bind:open={
        () => true,
        (on) => {
            if (!on) close();
        }
    }
    bind:value={
        () => current,
        // Picking the current target again unsets it in bits-ui.
        (value) => pick(value || current)
    }
>
    <Combobox.Content
        data-slot="select-content"
        aria-label="Paint into"
        customAnchor={field}
        align="start"
        onEscapeKeydown={() => layers.viewerContext.focus()}
        onInteractOutside={(e) => {
            // The field's own click closes the list, and the Feature box is part of it.
            const at = e.target as Node;
            if (field.contains(at) || panel?.contains(at)) e.preventDefault();
        }}
    >
        {#snippet child({ props, wrapperProps })}
            <div {...wrapperProps}>
                <!-- A press beside the entries leaves focus in the Feature box. -->
                <div
                    bind:this={panel}
                    role="presentation"
                    onmousedown={(e) => {
                        if (e.target !== input) e.preventDefault();
                    }}
                    class="w-80 bg-layer-01 text-body-compact-01 shadow-popover"
                >
                    <div class="flex flex-col gap-1 px-4 py-2">
                        <Label for="{id}-feature">Feature</Label>
                        <Combobox.Input>
                            {#snippet child({ props })}
                                <input
                                    bind:this={input}
                                    {...props}
                                    id="{id}-feature"
                                    type="text"
                                    autocomplete="off"
                                    aria-haspopup="listbox"
                                    aria-controls={id}
                                    aria-activedescendant={list.choosing
                                        ? (props[
                                              "aria-activedescendant"
                                          ] as string)
                                        : undefined}
                                    value={list.typed}
                                    oninput={(e) => {
                                        list.typed = e.currentTarget.value;
                                        list.choosing =
                                            typed !== "" && matches.length > 0;
                                        flushSync(); // render the matches before bits-ui highlights the first one
                                        (props.oninput as (e: Event) => void)(
                                            e,
                                        );
                                        if (news) news.scrollTop = 0;
                                        void showHighlighted();
                                    }}
                                    onkeydown={(e) =>
                                        onkeydown(
                                            e,
                                            props.onkeydown as (
                                                e: KeyboardEvent,
                                            ) => void,
                                        )}
                                    class="h-8 w-full border-0 border-b border-border-strong-02 bg-field-02 px-2 text-body-compact-01 text-text-primary hover:bg-field-hover-02"
                                />
                            {/snippet}
                        </Combobox.Input>
                    </div>
                    <div {...props} {id} class="z-50 max-h-88">
                        <Combobox.Group
                            bind:ref={news}
                            class="max-h-44 shrink-0 overflow-y-auto"
                        >
                            {@render heading("New")}
                            {#if typed}
                                {#each matches as { id, name } (id)}
                                    <Select.Item
                                        value="feature:{id}"
                                        class={["h-6", quiet]}
                                        aria-label={name}
                                        {...pointed}>{name}</Select.Item
                                    >
                                {:else}
                                    {@render nothing("No matching features")}
                                {/each}
                            {:else}
                                <Select.Item
                                    value="region"
                                    class={["h-6", quiet]}
                                    >In a region box…</Select.Item
                                >
                                <Select.Item
                                    value="options"
                                    class={["h-6", quiet]}
                                    >With options…</Select.Item
                                >
                            {/if}
                        </Combobox.Group>
                        <Combobox.Group
                            class="min-h-0 overflow-y-auto border-t border-border-subtle-01"
                        >
                            {@render heading("Yours on this image")}
                            {#each yours as s (s.id)}
                                {@const color = colorOf(s)}
                                <Select.Item
                                    value={getSegmentationKey(s)}
                                    aria-label={s.feature.name}
                                    aria-describedby="{id}-{s.id}-kind"
                                    class={["h-10", quiet]}
                                    {...pointed}
                                >
                                    <span class="flex items-center gap-2">
                                        <span
                                            class={[
                                                "size-3 shrink-0",
                                                color &&
                                                    "rounded-full border border-border-inverse",
                                            ]}
                                            style:background-color={color}
                                        ></span>
                                        <span class="min-w-0">
                                            <span class="block truncate"
                                                >{s.feature.name}</span
                                            >
                                            <span
                                                id="{id}-{s.id}-kind"
                                                class="block text-label-01 text-text-secondary"
                                                >{representationName(
                                                    s.data_representation,
                                                )}</span
                                            >
                                        </span>
                                    </span>
                                </Select.Item>
                            {:else}
                                {@render nothing("None yet")}
                            {/each}
                        </Combobox.Group>
                    </div>
                </div>
            </div>
        {/snippet}
    </Combobox.Content>
</Combobox.Root>

<!-- Only for the eyes: an entry's accessible name is whole already. Esc goes to the list, not to the tooltip. -->
<Tooltip.Provider>
    <Tooltip.Root open={cutShown}>
        <Tooltip.Content
            customAnchor={cut?.entry}
            side="right"
            aria-hidden="true"
            escapeKeydownBehavior="defer-otherwise-close"
            >{cut?.name}</Tooltip.Content
        >
    </Tooltip.Root>
</Tooltip.Provider>
