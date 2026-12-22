<script lang="ts">
    import { Button } from "$lib/components/ui/button/index.js";
    import * as Dialog from "$lib/components/ui/dialog/index.js";
    import { InlineLoading } from "$lib/components/ui/inline-loading/index.js";
    import { InlineNotification } from "$lib/components/ui/inline-notification/index.js";
    import { cn } from "$lib/utils.js";
    import type { Snippet } from "svelte";
    import { modalSizeClasses } from "./sizes.js";

    // Carbon transactional Modal over ui/dialog; prop names from carbon-components-svelte.
    // Values from @carbon/styles 1.117.0 modal/_modal.scss; loading flow from Carbon React Modal.tsx.
    type Props = {
        open?: boolean;
        modalHeading: string;
        modalLabel?: string;
        primaryButtonText: string;
        secondaryButtonText?: string;
        /** A second secondary button between Cancel and the primary, as Carbon's three-button modal; it doesn't close the modal itself. */
        otherButton?: { text: string; onclick: () => void };
        primaryButtonLoadingDescription: string;
        successDescription: string;
        errorTitle: string;
        danger?: boolean;
        /** Focus starts on the secondary button, as in a danger modal, where a double Enter must not confirm. */
        focusSecondary?: boolean;
        /** The primary stays disabled (aria-disabled), for example until a row is picked. */
        primaryButtonDisabled?: boolean;
        size?: "xs" | "sm" | "lg";
        /** Carbon React hasScrollingContent: the body scrolls with a fade and is a focusable
         *  region; a server error sits above the footer, outside the scrolling body. */
        hasScrollingContent?: boolean;
        /** Return false to stay idle (invalid input, nothing to save); reject to show the error. */
        onsubmit: () => false | Promise<unknown>;
        onCloseAutoFocus?: (event: Event) => void;
        children: Snippet;
    };

    let {
        open = $bindable(false),
        modalHeading,
        modalLabel,
        primaryButtonText,
        secondaryButtonText = "Cancel",
        otherButton,
        primaryButtonLoadingDescription,
        successDescription,
        errorTitle,
        danger = false,
        focusSecondary = false,
        primaryButtonDisabled = false,
        size = "sm",
        hasScrollingContent = false,
        onsubmit,
        onCloseAutoFocus,
        children,
    }: Props = $props();

    const uid = $props.id();
    const headingId = `${uid}-heading`;

    const SUCCESS_MS = 1500; // Carbon InlineLoading: the finished state shows for 1.5 s
    const footerButton = $derived(
        cn(
            "h-16 max-w-none items-start pt-3.5 pb-8",
            otherButton ? "basis-1/3" : "basis-1/2",
        ),
    );

    let status = $state<"inactive" | "active" | "finished">("inactive");
    let error = $state<string | null>(null);
    let primary = $state<HTMLElement | null>(null);
    let cancel = $state<HTMLElement | null>(null);
    let form = $state<HTMLFormElement | null>(null);
    // bits-ui reads the global document.activeElement, which is the wrong document in a popup window.
    let opener: HTMLElement | null = null;
    const busy = $derived(status !== "inactive");

    // Every close path (Esc, the X, Cancel) comes through here, so none closes a busy modal.
    function setOpen(value: boolean) {
        if (busy) return;
        open = value;
    }

    // However it closed (the dialog or the parent's bound prop), a reopen starts without the old error.
    $effect(() => {
        if (!open) error = null;
    });

    // The success close outlives a submit; an unmount mid-wait must not fire it.
    let closeTimer: ReturnType<typeof setTimeout> | undefined;
    $effect(() => () => clearTimeout(closeTimer));

    async function submit(event: SubmitEvent) {
        event.preventDefault();
        // Only this form's own primary button (or Enter in a field, whose submitter is the primary) saves.
        if (event.target !== event.currentTarget) return;
        if (event.submitter && event.submitter !== primary) return;
        if (busy || primaryButtonDisabled) return;
        const pending = onsubmit();
        if (pending === false) return;
        // A focused field that becomes disabled drops focus out of the modal; park it first.
        primary?.focus();
        error = null;
        status = "active";
        try {
            await pending;
        } catch (e) {
            status = "inactive";
            error = e instanceof Error ? e.message : String(e);
            return;
        }
        status = "finished";
        closeTimer = setTimeout(() => {
            status = "inactive";
            setOpen(false);
        }, SUCCESS_MS);
    }
</script>

<Dialog.Root bind:open={() => open, setOpen}>
    <Dialog.Content
        class={cn("gap-0 p-0", modalSizeClasses[size])}
        interactOutsideBehavior="ignore"
        onOpenAutoFocus={(e) => {
            const active = form?.ownerDocument.activeElement;
            opener = active instanceof HTMLElement ? active : null;
            // Carbon: a danger modal focuses Cancel; others the element marked data-modal-primary-focus, else their first field.
            // focusSecondary (ours) focuses the secondary button, as a danger modal does.
            const first =
                danger || focusSecondary
                    ? cancel
                    : form?.querySelector<HTMLElement>(
                          "[data-modal-primary-focus]",
                      );
            if (first) {
                e.preventDefault();
                first.focus();
            }
        }}
        onCloseAutoFocus={(e) => {
            onCloseAutoFocus?.(e);
            if (e.defaultPrevented || !opener?.isConnected) return;
            e.preventDefault();
            opener.focus();
        }}
    >
        <form
            class="flex min-h-0 flex-1 flex-col"
            novalidate
            bind:this={form}
            onsubmit={submit}
        >
            <Dialog.Header class="mb-2 pt-4 pr-12 pl-4">
                {#if modalLabel}
                    <p class="text-label-01 text-text-secondary">
                        {modalLabel}
                    </p>
                {/if}
                <Dialog.Title id={headingId}>{modalHeading}</Dialog.Title>
            </Dialog.Header>
            <!-- contents: Chrome lays out fieldset children in an anonymous box that does not pass the
                 form's flex height down, so a scrolling body would grow to its content. -->
            <fieldset disabled={busy} class="contents">
                <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
                <div
                    role={hasScrollingContent ? "region" : undefined}
                    aria-labelledby={hasScrollingContent
                        ? headingId
                        : undefined}
                    tabindex={hasScrollingContent ? 0 : undefined}
                    class={cn(
                        "min-h-0 flex-1 overflow-y-auto px-4 pt-2 pb-12 text-body-01 text-text-primary",
                        hasScrollingContent && "modal-scroll-fade *:last:mb-6",
                    )}
                >
                    {@render children()}
                    {#if error && !hasScrollingContent}
                        <InlineNotification
                            class="mt-6"
                            title={errorTitle}
                            subtitle={error}
                        />
                    {/if}
                </div>
                {#if error && hasScrollingContent}
                    <div class="px-4 pb-4">
                        <InlineNotification
                            title={errorTitle}
                            subtitle={error}
                        />
                    </div>
                {/if}
            </fieldset>
            <div class="flex h-16">
                <Button
                    variant="secondary"
                    class={footerButton}
                    bind:ref={cancel}
                    aria-disabled={busy || undefined}
                    onclick={() => setOpen(false)}
                >
                    {secondaryButtonText}
                </Button>
                {#if otherButton}
                    <Button
                        variant="secondary"
                        class={footerButton}
                        aria-disabled={busy || undefined}
                        onclick={() => {
                            if (!busy) otherButton.onclick();
                        }}
                    >
                        {otherButton.text}
                    </Button>
                {/if}
                <Button
                    type="submit"
                    variant={danger ? "destructive" : "default"}
                    class={footerButton}
                    bind:ref={primary}
                    aria-disabled={busy || primaryButtonDisabled || undefined}
                >
                    {#if status === "inactive"}
                        {primaryButtonText}
                    {:else}
                        <InlineLoading
                            class="text-inherit"
                            {status}
                            description={status === "active"
                                ? primaryButtonLoadingDescription
                                : successDescription}
                        />
                    {/if}
                </Button>
            </div>
        </form>
    </Dialog.Content>
</Dialog.Root>
