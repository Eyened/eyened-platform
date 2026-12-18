<!--
@component
Display while the registration view is open: ‹ back, the blend mode with Flicker's Pause / Play and Swap, and each image's blend look as in the Blend section. Each viewport keeps its own W/L bar.
-->
<script lang="ts">
    import { Button } from "$lib/components/ui/button/index.js";
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import { InlineNotification } from "$lib/components/ui/inline-notification/index.js";
    import { Tag } from "$lib/components/ui/tag/index.js";
    import { ToggleGroup } from "$lib/components/ui/toggle-group/index.js";
    import type { ViewerWindowContext } from "$lib/viewer-window/viewerWindowContext.svelte";
    import { imageName, octPart } from "$lib/workspace/imageMeta";
    import {
        VIEW_POSITIONS,
        type RegistrationView,
        type Workspace,
    } from "$lib/workspace/workspace.svelte";
    import ChevronLeft from "carbon-icons-svelte/lib/ChevronLeft.svelte";
    import { getContext, tick } from "svelte";
    import BlendStyleFields from "./BlendStyleFields.svelte";
    import { eyeKey } from "./pointsets";

    let { titleId }: { titleId: string } = $props();
    const workspace = getContext<Workspace>("workspace");
    const win = getContext<ViewerWindowContext>("viewerWindowContext");
    // LayersPanel mounts this only while the view is open.
    const view = $derived(workspace.registrationView!);
    const blend = $derived(
        workspace.handleAt(VIEW_POSITIONS.blend)?.layers?.blend ?? null,
    );
    const fixedImage = $derived(win.images.get(view.fixed));
    const inUse = $derived(
        fixedImage !== undefined &&
            win.pointsets.currentId(eyeKey(fixedImage.instance)) === view.id,
    );
    const moving = $derived(
        view.moving ? win.images.get(view.moving) : undefined,
    );
    const movingName = $derived(
        moving
            ? imageName(
                  moving.instance,
                  win.twins.get(moving.image_id) ?? "",
                  octPart(moving.image_id, (x) => win.images.has(x)),
              ).name
            : "",
    );
    // Flicker shows each image whole, so only Overlay and Checker tint.
    const tinted = $derived(view.mode !== "flicker");
    const MODES = [
        {
            value: "overlay",
            text: "Overlay",
            label: "Colour overlay",
            tooltip: "Colour overlay",
        },
        {
            value: "checker",
            text: "Checker",
            label: "Checkerboard",
            tooltip: "Checkerboard",
        },
        { value: "flicker", text: "Flicker", label: "Flicker" },
    ];

    /** ‹ back: the grid comes back as it was, the armed tool stays, and focus returns to this registration's ›. */
    async function back() {
        const id = view.id;
        workspace.closeRegistrationView();
        await tick();
        document
            .querySelector<HTMLElement>(`[data-open-registration="${id}"]`)
            ?.focus();
    }
</script>

<div class="flex items-center gap-1 px-2 pt-2 pb-2">
    <IconButton
        size="icon-xs"
        label="Back to the grid"
        data-registration-back
        onclick={back}><ChevronLeft /></IconButton
    >
    <h2
        id={titleId}
        tabindex="-1"
        class="min-w-0 truncate text-heading-compact-01 text-text-primary"
    >
        Registration [{view.id}]
    </h2>
    {#if inUse}<Tag>In use</Tag>{/if}
</div>
<div class="flex flex-col gap-3 px-4 py-2">
    <ToggleGroup
        label="Blend"
        value={view.mode}
        onchange={(mode) =>
            workspace.setViewMode(mode as RegistrationView["mode"])}
        items={MODES}
        class="max-w-full self-start"
    />
    {#if blend?.error}
        <InlineNotification title="Couldn't blend these images" role="status" />
    {/if}
    {#if view.mode === "flicker" && blend}
        <div class="flex gap-2">
            <Button
                variant="ghost"
                size="sm"
                disabled={!blend.aligned}
                onclick={() => (blend.playing ? blend.pause() : blend.play())}
                >{blend.playing ? "Pause flicker" : "Play flicker"}</Button
            >
            <Button
                variant="ghost"
                size="sm"
                disabled={blend.playing || !blend.aligned}
                onclick={() => blend.swap()}>Swap</Button
            >
        </div>
    {/if}
    <!-- As the Blend section: Invert always, tint only where it shows; W/L stays on each viewport's bar. -->
    {#if fixedImage}
        <BlendStyleFields
            image={fixedImage}
            role="this"
            styles={win.blendStyles}
            label="Fixed"
            fields={tinted ? ["tint", "opacity"] : []}
        />
    {/if}
    {#if moving}
        <BlendStyleFields
            image={moving}
            role="other"
            styles={win.blendStyles}
            label={movingName}
            fields={tinted ? ["tint", "colour", "opacity", "reset"] : ["reset"]}
        />
    {/if}
</div>
