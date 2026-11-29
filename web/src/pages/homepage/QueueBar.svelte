<script lang="ts">
  // How far a download is, as the large bar of PHP Organizr's queues: a filled bar with
  // the percent written on it.
  let {
    percent,
    name,
  }: {
    /** A whole number from 0 to 100. */
    percent: number;
    /** What downloads, for assistive tools. */
    name: string;
  } = $props();
</script>

<div
  class="org-queue-bar"
  role="progressbar"
  aria-valuemin="0"
  aria-valuemax="100"
  aria-valuenow={percent}
  aria-label="{percent} percent of {name}"
>
  <div class="org-queue-bar-fill" style:width="{percent}%"></div>
  <span>{percent}%</span>
</div>
