<!-- One icon of the mockups, by its name. It is drawn in the colour of the text around it, and a reader skips it. -->
<script lang="ts">
	type Props = {
		name: 'check' | 'arrow' | 'removed' | 'copy' | 'external' | 'older' | 'newer' | 'search' | 'download' | 'close';
		/** The width and the height, in pixels */
		size?: number;
		/** The width of the lines, in units of the 24 × 24 box */
		stroke?: number;
	};
	let { name, size = 18, stroke = 2 }: Props = $props();
</script>

<svg
	class="icon"
	width={size}
	height={size}
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width={stroke}
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
>
	{#if name === 'check'}
		<path d="M5 12.5l4.5 4.5L19 7.5"></path>
	{:else if name === 'arrow'}
		<path d="M5 12h14"></path><path d="M13 6l6 6-6 6"></path>
	{:else if name === 'removed'}
		<circle cx="12" cy="12" r="9"></circle><path d="M8 12h8"></path>
	{:else if name === 'copy'}
		<rect x="9" y="9" width="11" height="11" rx="2"></rect><path d="M5 15V6a2 2 0 0 1 2-2h9"></path>
	{:else if name === 'external'}
		<path d="M14 5h5v5"></path><path d="M19 5l-8 8"></path><path
			d="M11 7H7a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-4"
		></path>
	{:else if name === 'search'}
		<circle cx="11" cy="11" r="7"></circle><path d="M20 20l-3.5-3.5"></path>
	{:else if name === 'download'}
		<path d="M12 4v11"></path><path d="M7 11l5 5 5-5"></path><path d="M5 20h14"></path>
	{:else if name === 'close'}
		<path d="M6 6l12 12"></path><path d="M18 6L6 18"></path>
	{:else if name === 'older'}
		<path d="M15 6l-6 6 6 6"></path>
	{:else}
		<path d="M9 6l6 6-6 6"></path>
	{/if}
</svg>
