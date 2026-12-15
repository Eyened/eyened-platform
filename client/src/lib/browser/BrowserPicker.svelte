<script lang="ts">
    import { untrack, type Snippet } from "svelte";
    import { Modal } from "$lib/components/ui/modal/index.js";
    import Browser from "./Browser.svelte";
    import { BrowserContext, type Condition } from "./browserContext.svelte";

    // The image picker: the browser in a Carbon Modal lg. Focus trap, Escape and layering come with
    // the modal (B3, B14); a failed save keeps it open with the error and the selection (R1).
    interface Props {
        open?: boolean;
        // Conditions to seed the search with (e.g. Patient Identifier IN [...]).
        initialConditions?: Condition[];
        // Images that should already be selected when the picker opens.
        initialSelectedIds?: string[];
        /** Set when the picker only adds: these are already open, so they are ticked and disabled, and the button waits for another image. */
        openIds?: readonly string[];
        /** Saves the selection; reject to keep the picker open with the error. */
        onConfirm: (ids: string[]) => Promise<void>;
        modalLabel?: string;
        errorTitle: string;
        modalHeading?: string;
        /** A function gets the number of selected images. */
        primaryButtonText?: string | ((count: number) => string);
        primaryButtonLoadingDescription?: string;
        successDescription?: string;
        /** Above the browser, e.g. the viewer's "Save to the set's images". */
        top?: Snippet;
    }
    let {
        open = $bindable(false),
        initialConditions,
        initialSelectedIds,
        openIds,
        onConfirm,
        modalLabel,
        errorTitle,
        modalHeading = "Browse images",
        primaryButtonText = "Save images",
        primaryButtonLoadingDescription = "Saving images…",
        successDescription = "Images saved",
        top,
    }: Props = $props();

    // The picker owns the context so it can read the selection back out.
    const context = new BrowserContext();
    context.urlSync = false;
    context.openIds = untrack(() => openIds ?? []);
</script>

<Modal
    bind:open
    size="lg"
    hasScrollingContent
    {modalHeading}
    {modalLabel}
    primaryButtonText={typeof primaryButtonText === "string"
        ? primaryButtonText
        : primaryButtonText(context.selectedIds.length)}
    primaryButtonDisabled={openIds !== undefined &&
        context.selectedIds.length === 0}
    {primaryButtonLoadingDescription}
    {successDescription}
    {errorTitle}
    onsubmit={() => onConfirm([...context.selectedIds])}
>
    {@render top?.()}
    <Browser
        {context}
        mode="overlay"
        syncUrl={false}
        {initialConditions}
        {initialSelectedIds}
    />
</Modal>
