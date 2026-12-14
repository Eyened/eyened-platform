<script lang="ts">
    import {
        DataSourceError,
        isHtmlContribution,
        isTablesContribution,
        loadDataSource,
    } from "$lib/browser/dataSources";
    import {
        readOpenExtensionNames,
        writeOpenExtensionNames,
    } from "$lib/browser/openExtensionPrefs";
    import * as Accordion from "$lib/components/ui/accordion/index.js";
    import { InlineLoading } from "$lib/components/ui/inline-loading/index.js";
    import { InlineNotification } from "$lib/components/ui/inline-notification/index.js";
    import type { DataSourceGET } from "../../types/openapi_types";
    import ExternalData from "./ExternalData.svelte";
    import HtmlFrame from "./HtmlFrame.svelte";

    let {
        studyId,
        sources,
        /** The source titles' heading level: 5 inside a visit in Info. */
        headingLevel = 3,
    }: {
        studyId: number;
        sources: DataSourceGET[];
        headingLevel?: 3 | 5;
    } = $props();

    let open = $state<string[]>([]);
    // Re-read storage when the name list changes. A new array of the same
    // names, as when the study object is replaced, leaves the open set.
    let namesKey = "";

    $effect(() => {
        const names = sources.map((source) => source.name);
        const key = names.join("\0");
        if (key !== namesKey) {
            namesKey = key;
            open = readOpenExtensionNames(names);
        }
        if (names.length > 0) writeOpenExtensionNames(names, open);
    });
</script>

{#if sources.length > 0}
    <!-- -mx-4 cancels the tile padding (Carbon Accordion, Flush alignment). -->
    <Accordion.Root bind:value={open} class="-mx-4 mt-4">
        {#each sources as source (source.name)}
            <Accordion.Item value={source.name}>
                <Accordion.Trigger level={headingLevel}
                    >{source.name}</Accordion.Trigger
                >
                <Accordion.Content>
                    {#if open.includes(source.name)}
                        {#await loadDataSource(studyId, source.name)}
                            <InlineLoading
                                status="active"
                                description="Loading…"
                            />
                        {:then data}
                            {#if isTablesContribution(data)}
                                <ExternalData groups={data.groups} />
                            {:else if isHtmlContribution(data)}
                                <HtmlFrame
                                    html={data.html}
                                    title={source.name}
                                />
                            {:else}
                                <InlineNotification
                                    title="{source.name} could not be loaded"
                                    subtitle="Try again later."
                                />
                            {/if}
                        {:catch error}
                            {#if error instanceof DataSourceError && error.status === 404}
                                <p
                                    class="px-4 text-label-01 text-text-secondary"
                                >
                                    No data for this study.
                                </p>
                            {:else}
                                <InlineNotification
                                    title="{source.name} could not be loaded"
                                    subtitle="Try again later."
                                />
                            {/if}
                        {/await}
                    {/if}
                </Accordion.Content>
            </Accordion.Item>
        {/each}
    </Accordion.Root>
{/if}
