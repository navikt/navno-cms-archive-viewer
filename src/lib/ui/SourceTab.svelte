<!-- The Source tab: where the entry that is shown comes from. -->
<script lang="ts">
	import type { Entry } from '@navikt/navno-archive-client';
	import type { Details } from '../history.ts';
	import { contentIdOf } from '../links.ts';
	import {
		lastCheckedFact,
		NO_VERSION,
		periodFact,
		periodLabel,
		savedFact,
		sourceNote,
		whyOf,
	} from '../wording.ts';

	type Props = {
		entry: Entry;
		/** What the archive has about the version. A removal or a redirect has none. */
		details?: Details | undefined;
		/** When the page was last compared with the site */
		checkedAt: string;
	};
	let { entry, details, checkedAt }: Props = $props();

	const isVersion = $derived(entry.status === 'page');
	const lastChecked = $derived(lastCheckedFact(entry, checkedAt));
	const saved = $derived(savedFact(details));
	// A removal has no snapshot to read the content id from, so it is read from the key
	const contentId = $derived(contentIdOf(entry.key));
	const note = $derived(sourceNote(entry));
</script>

<h2>{isVersion ? 'Where this version comes from' : 'Where this entry comes from'}</h2>
<dl class="facts">
	<div>
		<dt>{periodLabel(entry)}</dt>
		<dd>{periodFact(entry)}</dd>
	</div>
	{#if lastChecked}
		<div>
			<dt>Last checked</dt>
			<dd>{lastChecked}</dd>
		</div>
	{/if}
	<div>
		<dt>Why it was stored</dt>
		<dd>{whyOf(entry)}</dd>
	</div>
	<div>
		<dt>URL at the time</dt>
		<dd class="mono">{entry.url}</dd>
	</div>
	{#if isVersion}
		<div>
			<dt>Version in the CMS</dt>
			{#if entry.version}
				<dd class="mono">{entry.version.id}</dd>
				{#if saved}
					<dd class="muted">{saved}</dd>
				{/if}
			{:else}
				<dd class="subtle">{NO_VERSION}</dd>
			{/if}
		</div>
	{/if}
	{#if contentId}
		<div>
			<dt>Content id</dt>
			<dd class="mono">{contentId}</dd>
		</div>
	{/if}
	{#if isVersion && details?.hash}
		<div>
			<dt>Checksum of the content</dt>
			<dd class="mono">{details.hash}</dd>
		</div>
	{/if}
</dl>
{#if note}
	<p class="source-note" class:source-note-line={isVersion}>{note}</p>
{/if}
