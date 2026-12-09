<!--
	The tag that says what a page is on the site now, with its icon: a tick for a page on the site, a circle with a line
	for a removed page, and an arrow for a page that redirects. The text is `statusTag()`.
-->
<script lang="ts">
	import type { PageSummary } from '@navikt/navno-archive-client';
	import { statusTag } from '../wording.ts';
	import Icon from './Icon.svelte';

	type Props = {
		/** The page, or the `today` of a hit: what the page is now, and since when */
		page: Pick<PageSummary, 'status' | 'capturedAt'>;
	};
	let { page }: Props = $props();
</script>

{#if page.status === 'page'}
	<span class="tag tag-on-site"><Icon name="check" size={14} stroke={2.4} />{statusTag(page)}</span>
{:else if page.status === 'gone'}
	<span class="tag"><Icon name="removed" size={14} stroke={2.2} />{statusTag(page)}</span>
{:else}
	<span class="tag tag-redirect"><Icon name="arrow" size={14} stroke={2.2} />{statusTag(page)}</span>
{/if}
