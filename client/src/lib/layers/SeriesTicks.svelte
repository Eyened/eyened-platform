<!--
@component
A series' images, this eye's oldest first, each with a tick that puts it in the series and, while ticked, its own Appearance.
-->
<script lang="ts">
    import { Checkbox } from "$lib/components/ui/checkbox/index.js";
    import { getThumbUrl } from "$lib/data-loading/utils";
    import BlendStyleFields from "./BlendStyleFields.svelte";
    import type { BlendStyles } from "./blendStyles";
    import AppearancePopover from "./pane/AppearancePopover.svelte";
    import type { ViewportBlend } from "./viewportBlend.svelte";

    let {
        blend,
        styles,
        thisId,
    }: { blend: ViewportBlend; styles: BlendStyles; thisId: string } = $props();

    const uid = $props.id();
    const ticked = $derived(new Set(blend.ticked));
    const full = $derived(ticked.size >= blend.cap);
    const showingId = $derived(
        blend.shown.length > 1 ? blend.showing?.image_id : undefined,
    );
</script>

<fieldset
    class="flex min-w-0 flex-col"
    aria-describedby={full ? `${uid}-cap` : undefined}
>
    <legend class="mb-1 text-label-01 text-text-secondary">Images</legend>
    {#if full}
        <p id="{uid}-cap" class="mb-1 text-helper-text-01 text-text-helper">
            At most {blend.cap} images at once on this device
        </p>
    {/if}
    <ul>
        {#each blend.seriesItems as { image } (image.image_id)}
            {@const isThis = image.image_id === thisId}
            {@const on = ticked.has(image.image_id)}
            {@const label = blend.nameOf(image)}
            {@const fullName = blend.fullNameOf(image)}
            <li
                class="flex items-start gap-2 border-s-3 py-1 ps-2 {image.image_id ===
                showingId
                    ? 'border-border-interactive'
                    : 'border-transparent'}"
            >
                <Checkbox
                    id="{uid}-{image.image_id}"
                    class="mt-1"
                    checked={on}
                    disabled={isThis || (!on && full)}
                    onCheckedChange={() => blend.toggleTick(image.image_id)}
                />
                <!-- The frame shows the image's Series tint at a glance; changed in its Appearance popover. -->
                <img
                    src={getThumbUrl(image.instance)}
                    alt=""
                    class="size-6 shrink-0 object-cover outline-2 -outline-offset-2"
                    style:outline-color={styles.get(image.image_id, "series")
                        .colour}
                />
                <label for="{uid}-{image.image_id}" class="min-w-0 flex-1">
                    <span
                        class="block text-body-compact-01 [overflow-wrap:anywhere] text-text-primary"
                        >{label.name}{isThis ? " · this image" : ""}</span
                    >
                    {#if label.device || image.image_id === showingId}
                        <span
                            class="block text-helper-text-01 text-text-secondary"
                            >{[
                                label.device,
                                image.image_id === showingId ? "showing" : "",
                            ]
                                .filter(Boolean)
                                .join(" · ")}</span
                        >
                    {/if}
                </label>
                {#if on}
                    <AppearancePopover label="Appearance, {fullName}">
                        <BlendStyleFields
                            {image}
                            role="series"
                            {styles}
                            label={fullName}
                            fields={isThis
                                ? ["tint", "opacityField"]
                                : [
                                      "mode",
                                      "wl",
                                      "tint",
                                      "colour",
                                      "opacityField",
                                      "reset",
                                  ]}
                        />
                    </AppearancePopover>
                {/if}
            </li>
        {/each}
    </ul>
</fieldset>
