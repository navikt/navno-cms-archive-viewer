<!-- A message in place of content that could not be shown. -->
<script lang="ts">
	type Props = {
		title: string;
		message: string;
		/** `panel` puts the message in the place of the two panels to the right of the history */
		as?: 'main' | 'panel';
		/** The id of the message, which a field names with `aria-describedby` */
		messageId?: string | undefined;
	};
	let { title, message, as = 'main', messageId }: Props = $props();
</script>

{#if as === 'panel'}
	<section class="panel panel-page" aria-label="The archived page">
		<div class="notice" role="alert">
			<h2>{title}</h2>
			<p id={messageId}>{message}</p>
		</div>
	</section>
{:else}
	<main class="start">
		<div class="notice" role="alert">
			<h2>{title}</h2>
			<p id={messageId}>{message}</p>
		</div>
	</main>
{/if}
