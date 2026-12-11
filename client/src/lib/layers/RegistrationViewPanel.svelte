<!--
@component
Display while the registration view is open: ‹ back, Fixed and Moving as radio rows (the checked one takes the next strip pick), the blend mode with Flicker's Pause / Play and Swap, and each image's blend look as in the Blend section. Each viewport keeps its own W/L bar.
-->
<script lang="ts">
    import { Button } from "$lib/components/ui/button/index.js";
    import { IconButton } from "$lib/components/ui/icon-button/index.js";
    import { InlineNotification } from "$lib/components/ui/inline-notification/index.js";
    import { RadioButton } from "$lib/components/ui/radio-button/index.js";
    import { Tag } from "$lib/components/ui/tag/index.js";
    import { ToggleGroup } from "$lib/components/ui/toggle-group/index.js";
    import { getThumbUrl } from "$lib/data-loading/utils";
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
    const uid = $props.id();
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
    const rows = $derived(
        (["fixed", "moving"] as const).map((role) => {
            const id = view[role];
            const image = id ? win.images.get(id) : undefined;
            return {
                role,
                label: role === "fixed" ? "Fixed" : "Moving",
                image,
                name: image
                    ? imageName(
                          image.instance,
                          win.twins.get(image.image_id) ?? "",
                          octPart(image.image_id, (x) => win.images.has(x)),
                      ).name
                    : "Pick an image in the strip",
            };
        }),
    );
    const moving = $derived(rows[1].image);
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
    <fieldset class="flex min-w-0 flex-col">
        <legend class="mb-2 text-label-01 text-text-secondary"
            >Strip picks load into</legend
        >
        {#each rows as row (row.role)}
            <RadioButton
                name="{uid}-target"
                value={row.role}
                checked={view.target === row.role}
                onchange={() => workspace.setViewTarget(row.role)}
                labelledBy="{uid}-{row.role}"
                class="flex py-1"
            >
                <span id="{uid}-{row.role}" class="flex items-start gap-2">
                    {#if row.image}
                        <img
                            src={getThumbUrl(row.image.instance)}
                            alt=""
                            class="size-6 shrink-0 object-cover"
                        />
                    {/if}
                    <span class="min-w-0 flex-1 [overflow-wrap:anywhere]">
                        <span class="block">{row.label}</span>
                        <span class="block text-label-01 text-text-secondary"
                            >{row.name}</span
                        >
                    </span>
                </span>
            </RadioButton>
        {/each}
    </fieldset>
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
            label={rows[1].name}
            fields={tinted ? ["tint", "colour", "opacity", "reset"] : ["reset"]}
        />
    {/if}
</div>
