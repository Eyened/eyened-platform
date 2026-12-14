<script lang="ts">
    let { html, title }: { html: string; title: string } = $props();

    const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">`;
</script>

<!-- sandbox with no tokens: the fragment cannot run scripts or reach this page. -->
<iframe
    class="h-64 w-full border-0 bg-layer-01"
    {title}
    sandbox=""
    referrerpolicy="no-referrer"
    srcdoc={csp + html}
></iframe>
