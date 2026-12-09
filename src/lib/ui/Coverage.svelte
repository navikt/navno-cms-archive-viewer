<!--
	The two lines under the cards of the start page: what the archive covers, with the time the whole site was last
	checked, and the link to the old CMS archive.
-->
<script lang="ts">
	import { coverageLine } from '../findWording.ts';
	import { OLD_ARCHIVE_URL } from '../links.ts';
	import type { Coverage } from '@navikt/navno-archive-client';

	type Props = { coverage: Coverage };
	let { coverage }: Props = $props();
</script>

<div class="coverage">
	<p>{coverageLine(coverage)}</p>
	<p>Looking for a page from 2006 to 2019? <a href={OLD_ARCHIVE_URL} rel="external">Open the old CMS archive</a></p>
</div>
