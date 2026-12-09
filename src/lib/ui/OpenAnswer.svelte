<!--
	The box of an answer of "Open a historical page" that is not a page to open, under the form of screen 3: its heading,
	its text, and its links. `answerText()` and `notADate()` write them. The box is grey, and blue for `info`.
-->
<script lang="ts">
	import type { Action, Run } from '../findWording.ts';

	type Props = {
		tone: 'plain' | 'info';
		heading: string;
		/** The text, in runs: a URL is a run of its own, in the monospaced font */
		body: Run[];
		actions: Action[];
		/** The id of the heading, which a field names with `aria-describedby` */
		headingId?: string | undefined;
		/** The id of the text, which a field names with `aria-describedby` */
		bodyId?: string | undefined;
	};
	let { tone, heading, body, actions, headingId, bodyId }: Props = $props();
</script>

<div class="answer" class:answer-info={tone === 'info'}>
	<h2 id={headingId}>{heading}</h2>
	<!-- The runs are written with no white space between them: a run ends where the next one starts -->
	<p id={bodyId}>
		{#each body as run, index (index)}
			{#if run.mono}<span class="mono">{run.text}</span>{:else}{run.text}{/if}
		{/each}
	</p>
	{#if actions.length > 0}
		<div class="answer-actions">
			{#each actions as action (action.href)}
				<a
					class={action.dark ? 'dark-link' : 'button'}
					href={action.href}
					rel={action.external ? 'external' : undefined}>{action.label}</a
				>
			{/each}
		</div>
	{/if}
</div>
