<script lang="ts">
    let { html, title }: { html: string; title: string } = $props();
</script>

<!-- sandbox with no tokens: the fragment cannot run scripts or reach this page. -->
<iframe
    class="h-64 w-full border-0 bg-layer-01"
    {title}
    sandbox=""
    referrerpolicy="no-referrer"
    srcdoc={html}
></iframe>
