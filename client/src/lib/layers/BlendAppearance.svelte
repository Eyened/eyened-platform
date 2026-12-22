<!--
@component
What an Appearance popover holds: a section per blended image, with a line between them. The caller owns the popover and its layout.
-->
<script lang="ts">
    import type { AbstractImage } from "$lib/webgl/abstractImage";
    import BlendStyleFields from "./BlendStyleFields.svelte";
    import type { BlendRole, BlendStyles } from "./blendStyles";
    import type { BlendMode } from "./viewportBlend.svelte";

    let {
        styles,
        mode,
        images,
        inPane = false,
    }: {
        styles: BlendStyles;
        mode: BlendMode;
        images: readonly {
            /** The section's heading and Reset's name, such as "Fixed". */
            label: string;
            /** The image, after the heading. */
            name: string;
            image: AbstractImage;
            role: BlendRole;
        }[];
        /** In the Selected pane the other image also has Render mode and W/L, as the viewport has this image's, and Opacity has a number field. */
        inPane?: boolean;
    } = $props();

    // Flicker shows each image whole, so it has no tint or opacity.
    const looks = $derived(
        mode === "flicker"
            ? (["reset"] as const)
            : ([
                  "tint",
                  "colour",
                  inPane ? "opacityField" : "opacity",
                  "reset",
              ] as const),
    );
</script>

{#each images as { label, name, image, role }, i (label)}
    {#if i > 0}<hr class="border-border-subtle-01" />{/if}
    <BlendStyleFields
        {image}
        {role}
        {styles}
        {label}
        device="{name} · in every blend with this image"
        resetName="Reset {label}"
        fields={inPane && role === "other" ? ["mode", "wl", ...looks] : looks}
    />
{/each}
