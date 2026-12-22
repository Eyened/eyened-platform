<!--
@component
Segment's target in row 1: a field with the colour and name of the segmentation it paints into, which opens the "Paint into" list. A read-only segmentation also shows its owner and a lock. While a create runs it names that.
-->
<script lang="ts">
    import { InlineLoading } from "$lib/components/ui/inline-loading/index.js";
    import Locked from "carbon-icons-svelte/lib/Locked.svelte";
    import Field from "$lib/components/ui/select/select-field.svelte";
    import * as Tooltip from "$lib/components/ui/tooltip/index.js";
    import type { DrawTarget } from "$lib/layers/drawBinding";
    import { cn } from "$lib/utils.js";
    import { mergeProps } from "bits-ui";
    import { getContext } from "svelte";
    import type { LayersTarget, Workspace } from "../workspace.svelte";
    import PaintIntoList from "./PaintIntoList.svelte";

    let {
        layers,
        target,
        minWidth,
        shrink,
        field = $bindable(),
        class: className,
    }: {
        /** The selected viewport's. */
        layers: LayersTarget;
        target: DrawTarget;
        /** The width in px the field may cut to; null while it stays whole. */
        minWidth: number | null;
        /** A large flex-shrink makes the field reach that width before Class gives way. */
        shrink?: number;
        field?: HTMLElement;
        class?: string;
    } = $props();
    const uid = $props.id();
    const workspace = getContext<Workspace>("workspace");
    const open = $derived(workspace.paintInto !== null);
    const { creating } = $derived(layers.mainViewerContext.segmentationContext);

    function setOpen(on: boolean) {
        // One create at a time in a viewport: its segmentation becomes the target.
        if (creating) return;
        workspace.paintInto = on ? { typed: "", choosing: false } : null;
        if (!on) void workspace.focusImages(layers.viewerContext);
    }
    function onkeydown(e: KeyboardEvent) {
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
        e.preventDefault();
        setOpen(true);
    }
</script>

<span id="{uid}-label" class="sr-only">Paint into</span>
<Tooltip.Provider delayDuration={100}>
    <Tooltip.Root disabled={open}>
        <Tooltip.Trigger>
            {#snippet child({ props })}
                <!-- A 24 px Carbon dropdown field with the Class field's padding. -->
                <Field
                    {...mergeProps(props, {
                        onclick: () => setOpen(!open),
                        onkeydown,
                    })}
                    bind:ref={
                        () => (field as HTMLButtonElement) ?? null,
                        (el) => (field = el ?? undefined)
                    }
                    id="{uid}-field"
                    data-slot="target"
                    aria-labelledby="{uid}-label {uid}-field"
                    aria-haspopup="listbox"
                    aria-disabled={creating ? "true" : undefined}
                    aria-expanded={open}
                    aria-controls={open ? `${uid}-list` : undefined}
                    class={cn(
                        "h-6 w-auto max-w-80 ps-2 pe-9",
                        creating &&
                            "cursor-not-allowed text-text-secondary hover:bg-field-01 [&>svg]:text-icon-disabled",
                        className,
                    )}
                    style={[
                        minWidth !== null && `min-width: ${minWidth}px`,
                        shrink && `flex-shrink: ${shrink}`,
                    ]
                        .filter(Boolean)
                        .join("; ")}
                >
                    {#if creating}
                        <!-- Only for the eyes: row 2 announces the create. -->
                        <span aria-hidden="true">
                            <InlineLoading
                                class="me-1.5 inline-flex min-h-0 w-auto align-middle"
                                status="active"
                                live={false}
                            />
                        </span>Creating {creating}…
                    {:else if target.name}
                        <!-- The name cuts with …, so the lock after it stays in sight. -->
                        <span class="flex items-center gap-1.5">
                            {#if target.color}
                                <span
                                    aria-hidden="true"
                                    class="size-3 shrink-0 border border-border-inverse"
                                    style:background-color={target.color}
                                ></span>
                            {/if}
                            <span class="truncate"
                                >{target.name}{#if target.readOnly}<span
                                        class="sr-only">, read only</span
                                    >{/if}</span
                            >
                            {#if target.readOnly}
                                <Locked
                                    data-slot="lock"
                                    aria-hidden="true"
                                    class="shrink-0"
                                />
                            {/if}
                        </span>
                    {:else}
                        <!-- text-helper, as text-placeholder is below 4.5:1 here. -->
                        <span class="text-text-helper"
                            >Choose a segmentation</span
                        >
                    {/if}
                </Field>
            {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Content side="bottom">
            {#if creating}
                <p>Creating {creating}…</p>
            {:else}
                {#if target.name}<p>{target.name}</p>{/if}
                <p>Paint into · I picks the segmentation under the pointer</p>
            {/if}
        </Tooltip.Content>
    </Tooltip.Root>
</Tooltip.Provider>
{#if workspace.paintInto && field}
    <PaintIntoList
        id="{uid}-list"
        {layers}
        list={workspace.paintInto}
        {field}
    />
{/if}
