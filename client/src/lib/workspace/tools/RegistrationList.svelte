<!--
@component
R's list in row 1: a Carbon Dropdown of this eye's registrations, then New registration. Each option's second line names the images it links, with their pairs with this image. A pick opens the registration view, or in the view shows that registration with the same Fixed, and focus goes to Fixed. New registration opens the view on this image with Moving empty, and focus goes to Moving. Arming R in the grid opens it with focus in it; on an OCT volume it is greyed.
-->
<script lang="ts">
    import { Select as SelectPrimitive } from "bits-ui";
    import * as Select from "$lib/components/ui/select/index.js";
    import { formAnnotations, instances } from "$lib/data";
    import type { GlobalContext } from "$lib/data/globalContext.svelte";
    import {
        defaultMoving,
        eyeKey,
        eyeRegistrations,
        linkedImagesLine,
        LONE_IMAGE,
        openingPair,
    } from "$lib/layers/pointsets";
    import type { AbstractImage } from "$lib/webgl/abstractImage";
    import { authorName } from "$lib/viewer-window/panelSegmentation/segmentationUtils";
    import type { ViewerWindowContext } from "$lib/viewer-window/viewerWindowContext.svelte";
    import { getContext, tick } from "svelte";
    import { eyeLabel, modalityField } from "../imageMeta";
    import { VIEW_POSITIONS, type Workspace } from "../workspace.svelte";

    let {
        here,
        win,
        describedBy,
    }: {
        /** The image the list is for: the selected viewport's, or the view's Fixed. */
        here: AbstractImage;
        win: ViewerWindowContext;
        /** Row 2's text, which says what a pick does. */
        describedBy: string;
    } = $props();
    const uid = $props.id();
    const globalContext = getContext<GlobalContext>("globalContext");
    const workspace = getContext<Workspace>("workspace");
    const NEW = "new";

    const instance = $derived(here.instance);
    const eye = $derived(eyeLabel(instance.laterality));
    const rows = $derived(eyeRegistrations(instance));
    const view = $derived(workspace.registrationView);
    // R works on a fundus or en-face image; row 2 says why not.
    const disabled = $derived(!here.is2D);
    let field: HTMLButtonElement | null = $state(null);

    /** This eye's open 2D images, in strip order. */
    const open = $derived(
        workspace.catalogue.flatMap((imageId) => {
            const image = win.images.get(imageId);
            return image?.is2D && eyeKey(image.instance) === eyeKey(instance)
                ? [{ imageId, instanceId: image.instance.id }]
                : [];
        }),
    );

    function nameOf(instanceId: string) {
        const meta =
            [...win.images.values()].find((i) => i.instance.id === instanceId)
                ?.instance ?? instances.get(instanceId);
        return meta
            ? { modality: modalityField(meta) ?? "", date: meta.study.date }
            : null;
    }

    const options = $derived(
        rows.map((row) => {
            const links = linkedImagesLine(row.form_data, instance.id, nameOf);
            const owner = globalContext.canEdit(row)
                ? null
                : `${authorName(row, globalContext.user.id)} · read only`;
            return {
                id: String(row.id),
                name: `Registration ${row.id}${eye ? ` · ${eye}` : ""}`,
                // ASSUMPTION: a registration with no other image yet says so.
                line: [owner, links || "No other image yet"]
                    .filter(Boolean)
                    .join(" · "),
                readOnly: owner !== null,
            };
        }),
    );
    // A registration pairs this image with another of the eye.
    const lone = $derived(!open.some((o) => o.instanceId !== instance.id));
    const current = $derived(
        view?.id === null
            ? { name: "New registration", readOnly: false }
            : options.find((o) => view && o.id === String(view.id)),
    );

    $effect(() => {
        if (workspace.registrationList) field?.focus();
    });

    async function pick(value: string) {
        if (value === NEW) {
            workspace.openRegistrationView(
                null,
                view ? view.fixed : here.image_id,
                null,
            );
            await tick();
            focusCell("moving");
            return;
        }
        const id = Number(value);
        const formData = formAnnotations.get(id)?.form_data;
        if (view)
            workspace.openRegistrationView(
                id,
                view.fixed,
                defaultMoving(formData, instance.id, open),
            );
        else {
            const pair = openingPair(
                formData,
                { imageId: here.image_id, instanceId: instance.id },
                open,
            );
            workspace.openRegistrationView(id, pair.fixed, pair.moving);
        }
        await tick();
        focusCell("fixed");
    }

    /** The cell's viewer, or the cell itself while it is empty or its image loads. */
    function focusCell(role: "fixed" | "moving") {
        const viewer = workspace.handleAt(VIEW_POSITIONS[role])?.layers
            ?.viewerContext;
        void workspace.focusImages(
            viewer ??
                document.querySelector<HTMLElement>(
                    `[data-view-cell="${role}"]`,
                ),
        );
    }
</script>

<span id="{uid}-label" class="sr-only">Registration</span>
<Select.Root
    type="single"
    bind:open={
        () => workspace.registrationList,
        (on) => (workspace.registrationList = on)
    }
    value={view ? String(view.id ?? NEW) : ""}
    onValueChange={(value) => void pick(value)}
    items={[
        ...options.map((o) => ({ value: o.id, label: o.name })),
        { value: NEW, label: "New registration", disabled: lone },
    ]}
>
    <!-- A 24 px Carbon dropdown field, as Paint into's. -->
    <Select.Trigger
        bind:ref={field}
        id="{uid}-field"
        role="combobox"
        data-slot="target"
        aria-labelledby="{uid}-label {uid}-field"
        aria-describedby={describedBy}
        aria-controls={workspace.registrationList ? `${uid}-list` : undefined}
        {disabled}
        class="h-6 w-auto max-w-80 ps-2 pe-9"
    >
        {#if current}
            {current.name}{current.readOnly ? " · read only" : ""}
        {:else}
            <!-- text-helper, as text-placeholder is below 4.5:1 here. -->
            <span class="text-text-helper">Choose a registration</span>
        {/if}
    </Select.Trigger>
    <Select.Content id="{uid}-list" variant="inline">
        <SelectPrimitive.Group>
            <SelectPrimitive.GroupHeading
                class="px-4 pt-2 pb-1 text-label-01 text-text-secondary"
                >This eye{eye ? ` · ${eye}` : ""}</SelectPrimitive.GroupHeading
            >
            {#each options as option (option.id)}
                <Select.Item
                    value={option.id}
                    label={option.name}
                    aria-label={option.name}
                    aria-describedby="{uid}-{option.id}-line"
                    class="h-auto min-h-12 py-2"
                >
                    <span class="block truncate">{option.name}</span>
                    <!-- Cut with …; whole on hover and in the option's description. -->
                    <span
                        id="{uid}-{option.id}-line"
                        title={option.line}
                        class="block truncate text-label-01 text-text-secondary"
                        >{option.line}</span
                    >
                </Select.Item>
            {/each}
        </SelectPrimitive.Group>
        <!-- New registration keeps its place last; off, it says why. -->
        <Select.Item
            value={NEW}
            label="New registration"
            aria-label="New registration"
            aria-describedby={lone ? `${uid}-new-line` : undefined}
            disabled={lone}
            aria-disabled={lone ? "true" : undefined}
            class={lone ? "h-auto min-h-12 py-2" : undefined}
        >
            <span class="block truncate">New registration</span>
            {#if lone}
                <span
                    id="{uid}-new-line"
                    class="block truncate text-label-01 text-text-secondary"
                    >{LONE_IMAGE}</span
                >
            {/if}
        </Select.Item>
    </Select.Content>
</Select.Root>
