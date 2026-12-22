<script lang="ts">
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import { Tag } from "$lib/components/ui/tag/index.js";
    import { getThumbUrl } from "$lib/data-loading/utils";
    import { cn } from "$lib/utils.js";
    import { copyToClipboard } from "$lib/utils/copyToClipboard";
    import Checkbox from "carbon-icons-svelte/lib/Checkbox.svelte";
    import CheckboxCheckedFilled from "carbon-icons-svelte/lib/CheckboxCheckedFilled.svelte";
    import Copy from "carbon-icons-svelte/lib/Copy.svelte";
    import Information from "carbon-icons-svelte/lib/Information.svelte";
    import { getContext } from "svelte";
    import type { ImageGET } from "../../types/openapi_types";
    import type { BrowserContext } from "./browserContext.svelte";
    import { instanceLabel } from "./images";
    import InstanceInfoDialog from "./InstanceInfoDialog.svelte";

    // A selectable image item: the whole item toggles the selection, the checkbox sits over the
    // image's top-left corner, and the image-info button is its own click target.
    const browserContext = getContext<BrowserContext>("browserContext");

    interface Props {
        instance: ImageGET;
        // false: no checkbox and no toggle (task page thumbnails).
        selectable?: boolean;
    }
    let { instance, selectable = true }: Props = $props();

    let infoOpen = $state(false);
    let copied = $state(false);
    const label = $derived(instanceLabel(instance));
    const size = $derived(browserContext.thumbnailSize);
    const open = $derived(
        selectable && browserContext.openIds.includes(instance.id),
    );
    const selected = $derived(
        selectable &&
            (open || browserContext.selectedIds.includes(instance.id)),
    );

    function onkeydown(e: KeyboardEvent) {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        browserContext.toggleInstance(instance);
    }

    // Carbon CopyButton feedback: "Copied!" for 2 s.
    async function copy() {
        copied = await copyToClipboard(instance.id);
        setTimeout(() => (copied = false), 2000);
    }
</script>

<div
    class={cn(
        "relative flex flex-col border border-transparent bg-layer-01 in-dialog:bg-layer-02 in-study:bg-layer-02 in-dialog:in-study:bg-layer-03",
        selectable &&
            !open &&
            "hover:bg-layer-hover-01 in-dialog:hover:bg-layer-hover-02 in-study:hover:bg-layer-hover-02 in-dialog:in-study:hover:bg-layer-hover-03",
        selected && "border-layer-selected-inverse",
    )}
>
    {#if selectable}
        <div
            role="checkbox"
            aria-checked={selected}
            aria-label="{label} {instance.id}{open ? ', Open' : ''}"
            aria-disabled={open || undefined}
            tabindex="0"
            class="absolute inset-0 cursor-pointer aria-disabled:cursor-not-allowed"
            onclick={() => browserContext.toggleInstance(instance)}
            {onkeydown}
        ></div>
    {/if}
    <!-- Empty item area until the image loads. -->
    <img
        src={getThumbUrl(instance)}
        alt=""
        loading="lazy"
        draggable="false"
        class="pointer-events-none object-contain"
        style="width: {size}; height: {size};"
    />
    {#if selectable}
        <!-- A backing keeps the checkbox readable on bright images. -->
        <span
            class="pointer-events-none absolute top-2 left-2 flex bg-layer-01 p-0.5 in-dialog:bg-layer-02 in-study:bg-layer-02 in-dialog:in-study:bg-layer-03"
        >
            {#if selected}
                <CheckboxCheckedFilled
                    aria-hidden="true"
                    class={open ? "text-icon-disabled" : "text-icon-primary"}
                />
            {:else}
                <Checkbox aria-hidden="true" class="text-icon-secondary" />
            {/if}
        </span>
    {/if}
    {#if open}
        <Tag class="pointer-events-none absolute top-2 right-2">Open</Tag>
    {/if}
    <div
        class="flex items-center justify-between gap-2 py-1 ps-2 pe-1"
        style="width: {size};"
    >
        <span
            class="pointer-events-none truncate text-label-01 text-text-secondary"
        >
            {label}
        </span>
        <IconButton
            label="Image information"
            size="icon-xs"
            onclick={() => (infoOpen = true)}
        >
            <Information />
        </IconButton>
    </div>
    <div
        class="flex items-center justify-between gap-2 ps-2 pe-1 pb-1"
        style="width: {size};"
    >
        <span
            class="pointer-events-none truncate text-label-01 text-text-helper"
            title={instance.id}
        >
            {instance.id}
        </span>
        <IconButton
            label={copied ? "Copied!" : "Copy public ID"}
            size="icon-xs"
            closeOnClick={false}
            onclick={copy}
        >
            <Copy />
        </IconButton>
    </div>
</div>

<InstanceInfoDialog instanceId={instance.id} bind:open={infoOpen} />
