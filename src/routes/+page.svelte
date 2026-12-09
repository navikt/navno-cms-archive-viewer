<!--
	Screen 1, the start page: the search, the form "Open a historical page", and what the archive covers. Each form sends
	its fields with GET, so it works before the script has loaded.
-->
<script lang="ts">
	import Coverage from '#lib/ui/Coverage.svelte';
	import OpenForm from '#lib/ui/OpenForm.svelte';
	import SearchBox from '#lib/ui/SearchBox.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>CMS archive</title></svelte:head>

<main class="find">
	<div class="find-column">
		<div class="find-intro">
			<p class="overline">The historical record of nav.no</p>
			<h1>nav.no archive search</h1>
		</div>
		<div class="cards">
			<section class="card">
				<SearchBox label="Search all pages by text" />
				<p class="hint">
					Finds the other forms of a word too: <strong>dagpenger</strong> also finds <strong>dagpengene</strong>. Put an
					exact phrase in "quotes".
				</p>
			</section>
			<section class="card">
				<OpenForm heading="h2" />
			</section>
		</div>
		<Coverage coverage={data.coverage} />
	</div>
</main>
