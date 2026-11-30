<script lang="ts">
  // The report of an import of PHP Organizr in plain sections: what comes along, the
  // breaking changes, the repairs, and what is left out.
  import { COUNT_NAMES, type ImportReport } from '../../lib/wizard';

  let { report }: { report: ImportReport } = $props();

  const counted = $derived(COUNT_NAMES.filter(([key]) => (report.counts[key] ?? 0) > 0));
  const leftOut = $derived([
    ...report.skipped,
    ...report.tablesNotImported
      .filter(({ rows }) => rows > 0)
      .map(({ table, rows }) => `The table ${table} (${rows} rows) is not imported yet.`),
    ...report.phpFiles.map((file) => `${file} is a PHP file, and never runs here.`),
  ]);
</script>

<div class="org-wizard-panel space-y-4" translate="no">
  <section aria-labelledby="report-counts">
    <h3 id="report-counts" class="font-semibold">
      {report.dryRun ? 'What comes along' : 'What came along'}
    </h3>
    <ul class="mt-1">
      {#each counted as [key, name] (key)}
        <li><strong>{report.counts[key]}</strong> {name}</li>
      {/each}
    </ul>
    {#if report.sessions > 0}
      <p class="mt-1 opacity-80">
        Sessions are not moved ({report.sessions} found): every user logs in again, with the same password.
      </p>
    {/if}
  </section>

  {#if report.breaking.length > 0}
    <section aria-labelledby="report-breaking" class="alert alert-warning block">
      <h3 id="report-breaking" class="font-semibold">Breaking changes for this install</h3>
      <p>These worked in PHP Organizr and work differently now:</p>
      <ul class="list-disc pl-6">
        {#each report.breaking as change, index (index)}
          <li>{change}</li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if report.repairs.length > 0}
    <section aria-labelledby="report-repairs">
      <h3 id="report-repairs" class="font-semibold">Repairs</h3>
      <ul class="list-disc pl-6">
        {#each report.repairs as repair, index (index)}
          <li>{repair}</li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if leftOut.length > 0}
    <section aria-labelledby="report-left-out">
      <h3 id="report-left-out" class="font-semibold">Left out</h3>
      <ul class="list-disc pl-6">
        {#each leftOut as line, index (index)}
          <li>{line}</li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if report.notes.length > 0}
    <section aria-labelledby="report-notes">
      <h3 id="report-notes" class="font-semibold">To look at</h3>
      <ul class="list-disc pl-6">
        {#each report.notes as note, index (index)}
          <li>{note}</li>
        {/each}
      </ul>
    </section>
  {/if}

  <details>
    <summary class="cursor-pointer">The whole report as text</summary>
    <pre class="mt-2 overflow-x-auto text-xs whitespace-pre-wrap">{report.text}</pre>
  </details>
</div>
