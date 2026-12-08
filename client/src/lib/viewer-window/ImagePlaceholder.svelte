<!--
@component
Stands in for an image that is loading or couldn't load, in a viewport or in a strip tile.
-->
<script lang="ts">
    import * as Empty from "$lib/components/ui/empty/index.js";
    import { InlineLoading } from "$lib/components/ui/inline-loading/index.js";
    import { skeleton } from "$lib/components/ui/table/skeleton.js";
    import { cn } from "$lib/utils.js";
    import ErrorFilled from "carbon-icons-svelte/lib/ErrorFilled.svelte";
    import { getContext } from "svelte";
    import type { ViewerWindowContext } from "./viewerWindowContext.svelte";

    let { imageId, tile = false }: { imageId: string; tile?: boolean } =
        $props();

    const viewerWindowContext = getContext<ViewerWindowContext>(
        "viewerWindowContext",
    );
    const failed = $derived(viewerWindowContext.failed.has(imageId));
    // An en face image loads with its OCT instance.
    const message = $derived(
        viewerWindowContext.imageLoads.get(imageId.replace(/_proj$/, ""))
            ?.message ?? "Loading…",
    );
</script>

{#if tile}
    {#if failed}
        <!-- The tile's name already says "(couldn't load)". -->
        <div class="flex size-full flex-col items-center justify-center gap-1">
            <ErrorFilled aria-hidden="true" class="text-status-red" />
            <span aria-hidden="true" class="text-label-01 text-text-secondary"
                >Couldn't load</span
            >
        </div>
    {:else}
        <span class={cn(skeleton, "size-full")}></span>
    {/if}
{:else}
    <!-- Focusable, so a page step onto this image keeps focus in the viewport; the viewer takes it when the image arrives. -->
    <!-- A polite live region, so a failed load is announced. -->
    <div
        data-image-placeholder
        tabindex="-1"
        aria-live="polite"
        class="flex size-full items-center justify-center outline-none"
        onfocus={() => (viewerWindowContext.focusOnArrival = imageId)}
    >
        {#if failed}
            <Empty.Root>
                <Empty.Header>
                    <Empty.Media variant="icon">
                        <ErrorFilled
                            size={20}
                            aria-hidden="true"
                            class="text-status-red"
                        />
                    </Empty.Media>
                    <Empty.Title>Couldn't load this image</Empty.Title>
                </Empty.Header>
            </Empty.Root>
        {:else}
            <InlineLoading
                status="active"
                description={message}
                live={false}
                class="w-auto"
            />
        {/if}
    </div>
{/if}
