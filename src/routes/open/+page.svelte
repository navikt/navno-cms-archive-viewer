<!--
	Screen 3: the form "Open a historical page" with what was typed, and the answer under it, when the archive has no
	page to open for the URL on the date. A date that is not a date is the answer too.
-->
<script lang="ts">
	import { answerText, notADate } from '#lib/findWording.ts';
	import { tabTitle } from '#lib/wording.ts';
	import OpenAnswer from '#lib/ui/OpenAnswer.svelte';
	import OpenForm from '#lib/ui/OpenForm.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// The ids of the heading and of the text of the message for what is not a date, which the field names
	const MESSAGE = 'not-a-date';
	const MESSAGE_TEXT = 'date-hint';

	const on = $derived(data.typed.on === '' ? undefined : data.typed.on);
</script>

<svelte:head><title>{tabTitle('Open a historical page')}</title></svelte:head>

<main class="find find-answer">
	<div class="find-column">
		<section class="card">
			{#if 'notADate' in data}
				{@const message = notADate(data.typed.on)}
				<OpenForm heading="h1" url={data.typed.url} {on} invalid describedBy={`${MESSAGE} ${MESSAGE_TEXT}`} />
				<OpenAnswer
					tone="plain"
					heading={message.heading}
					body={[{ text: message.body }]}
					actions={[]}
					headingId={MESSAGE}
					bodyId={MESSAGE_TEXT}
				/>
			{:else}
				<OpenForm heading="h1" url={data.typed.url} {on} />
				<OpenAnswer {...answerText(data.answer, data.coverage ?? {})} />
			{/if}
		</section>
	</div>
</main>
