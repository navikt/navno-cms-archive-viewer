<!--
	The form of the search on screens 1 and 2: a label, the search field with its icon in one frame, and the dark button
	"Search". It sends `q` with GET to `/search`, so it works before the script has loaded. The frame shows the focus,
	and the field itself has no outline.
-->
<script lang="ts">
	import { valueAs } from './fieldSync.ts';
	import Icon from './Icon.svelte';

	type Props = {
		/** The id of the form, which the filters of screen 2 name with `form` */
		formId?: string | undefined;
		label: string;
		/** False on screen 2, where the label is for a screen reader only */
		showLabel?: boolean;
		/** The search text that the field has */
		value?: string;
		/**
		 * True on screen 2: a navigation from this form keeps the focus and the scroll position. SvelteKit reads the
		 * option from the form, and from every element around a link, so the form has only the search row.
		 */
		keepFocus?: boolean;
	};
	let { formId, label, showLabel = true, value = '', keepFocus = false }: Props = $props();
</script>

<form
	class="search-form"
	id={formId}
	method="get"
	action="/search"
	role="search"
	data-sveltekit-reset={keepFocus ? 'false' : undefined}
>
	<label class={showLabel ? 'search-label' : 'visually-hidden'} for="q">{label}</label>
	<div class="search-row">
		<div class="search-frame">
			<Icon name="search" size={20} />
			<input id="q" name="q" type="search" autocomplete="off" {value} {@attach valueAs(value)} />
		</div>
		<button class="dark-button" type="submit">Search</button>
	</div>
</form>
