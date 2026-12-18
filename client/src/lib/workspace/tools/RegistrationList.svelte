<!--
@component
R's list in row 1: a Carbon Dropdown of this eye's registrations, then New registration. Each option's second line names the images it links, with their pairs with this image. A pick opens the registration view, or in the view shows that registration with the same Fixed, and focus goes to Fixed. Arming R in the grid opens it with focus in it; on an OCT volume it is greyed.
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
                name: `Registration [${row.id}]`,
                // ASSUMPTION: a registration with no other image yet says so.
                line: [owner, links || "No other image yet"]
                    .filter(Boolean)
                    .join(" · "),
                readOnly: owner !== null,
            };
        }),
    );
    const current = $derived(
        options.find((o) => view && o.id === String(view.id)),
    );

    $effect(() => {
        if (workspace.registrationList) field?.focus();
    });

    async function pick(value: string) {
        if (value === NEW) return;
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
        focusFixed();
    }

    /** Fixed's viewer, or the cell itself while its image loads. */
    function focusFixed() {
        const viewer = workspace.handleAt(VIEW_POSITIONS.fixed)?.layers
            ?.viewerContext;
        if (viewer) viewer.focus();
        else
            document
                .querySelector<HTMLElement>('[data-view-cell="fixed"]')
                ?.focus();
    }
</script>

<span id="{uid}-label" class="sr-only">Registration</span>
<Select.Root
    type="single"
    bind:open={
        () => workspace.registrationList,
        (on) => (workspace.registrationList = on)
    }
    value={view ? String(view.id) : ""}
    onValueChange={(value) => void pick(value)}
    items={[
        ...options.map((o) => ({ value: o.id, label: o.name })),
        { value: NEW, label: "New registration", disabled: true },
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
        <!-- New registration keeps its place last; it can't be picked yet. -->
        <Select.Item value={NEW} label="New registration" disabled />
    </Select.Content>
</Select.Root>
