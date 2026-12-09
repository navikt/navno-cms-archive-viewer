<!--
	The button "Copy reference" and the box with the reference under it.

	It is a `<details>`, so the button opens the box also before the script has loaded, and the user can select the text.
	With the script, the click that opens the box also copies the text, and the line above the text says whether it was
	copied. Escape closes the box and puts the focus on the button.

	The component is made anew for each entry that is shown, so the box of one entry is never open with the status of
	another.
-->
<script lang="ts">
	import { referenceNote } from '../wording.ts';
	import Icon from './Icon.svelte';

	type Props = {
		/** The reference, as plain text */
		text: string;
		/** True when the entry is a version, and not a removal or a redirect */
		isVersion: boolean;
	};
	let { text, isVersion }: Props = $props();

	// Set by the `toggle` event of the `<details>`, through `bind:open`, and by Escape
	let open = $state(false);
	// Whether the text was copied the last time the box was opened. Undefined until the script has tried.
	let copied: boolean | undefined = $state();
	let summary: HTMLElement | undefined = $state();

	const copy = async () => {
		copied = undefined;
		try {
			await navigator.clipboard.writeText(text);
			copied = true;
		} catch {
			// A browser that doesn't let the page write to the clipboard, or a page that is not served over https
			copied = false;
		}
	};

	// A page may write to the clipboard in the handler of the user's own action. That is the click on the summary,
	// which Enter and Space on the summary make too. The `toggle` event comes later, in a task of its own. The box opens
	// after the click, so at the click the box is still closed when the click opens it.
	const copyWhenOpening = (event: MouseEvent & { currentTarget: HTMLElement }) => {
		const details = event.currentTarget.parentElement;
		if (details instanceof HTMLDetailsElement && !details.open) void copy();
	};

	const closeOnEscape = (event: KeyboardEvent) => {
		if (event.key !== 'Escape' || !open) return;
		open = false;
		summary?.focus();
	};
</script>

<svelte:window onkeydown={closeOnEscape} />

<details class="reference" bind:open>
	<summary class="button" bind:this={summary} onclick={copyWhenOpening}><Icon name="copy" />Copy reference</summary>
	<div class="reference-box">
		<div role="status">
			{#if copied === true}
				<p class="reference-copied"><Icon name="check" stroke={2.4} />The reference is copied</p>
			{:else if copied === false}
				<p class="reference-failed">The reference could not be copied. Select the text and copy it.</p>
			{/if}
		</div>
		<p class="reference-text">{text}</p>
		<p class="reference-note">{referenceNote(isVersion)}</p>
	</div>
</details>
