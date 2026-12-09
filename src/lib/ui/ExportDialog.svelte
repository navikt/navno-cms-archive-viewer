<!--
	Screen 7: the dialog "Export as PDF", over the version that is shown. It is open when the URL has `export=pdf`.

	The server writes it with `open`, so it is shown also before the script has loaded, and the form then asks for the PDF
	as a page: the browser saves the file, or shows the sentence of an error. With the script, the dialog is made modal,
	the form fetches the PDF and says in a status line what happens, and a click on Close, Cancel or Escape opens the URL
	without `export`. When the dialog is removed, the focus is put on "Export as PDF" in the title row.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import type { Entry } from '@navikt/navno-archive-client';
	import { exportHref, withoutScheme } from '../links.ts';
	import { pageNameOf } from '../pageName.ts';
	import { pdfNameOf } from '../pdfName.ts';
	import { entryProblemTitle, EXPORT_TEXT, exportMade, exportNote } from '../wording.ts';
	import Icon from './Icon.svelte';

	type Props = {
		/** The key of the page */
		key: string;
		/** The version that is shown, which is exported */
		entry: Entry;
		/** The title of the version. The name of the site at its end is left out. */
		title: string;
		/** The URL of the entry without the dialog: the link of Close and Cancel */
		closeHref: string;
	};
	let { key, entry, title, closeHref }: Props = $props();

	const name = $derived(pageNameOf(title));
	const fileName = $derived(pdfNameOf(entry.url, entry.capturedAt));
	const action = $derived(exportHref(key, entry.number));

	// What the status line says: nothing yet, the PDF is being made, it is made, or the sentence of a failure
	let status: { state: 'none' } | { state: 'making' } | { state: 'made' } | { state: 'failed'; text: string } =
		$state({ state: 'none' });
	let pdfa = $state(false);
	let dialog: HTMLDialogElement | undefined = $state();
	let cancel: HTMLAnchorElement | undefined = $state();
	// Aborts the request for the PDF when the dialog is removed: the user closed it, and gets no file
	const request = new AbortController();

	onMount(() => {
		// The server wrote the dialog with `open`, and a dialog that is open can't be made modal. Modal, it keeps the
		// focus inside it, and the rest of the page can't be clicked.
		dialog?.close();
		dialog?.showModal();
		return () => {
			request.abort();
			document.getElementById('export-pdf')?.focus();
		};
	});

	// Escape closes a modal dialog by itself, and the URL would still have `export=pdf`. The link opens the URL without
	// it, and the dialog is then removed.
	const closeOnEscape = (event: Event) => {
		event.preventDefault();
		cancel?.click();
	};

	// Saves the bytes of the PDF as a file with the name of the dialog, as a link with `download` does
	const save = (pdf: Blob) => {
		const url = URL.createObjectURL(pdf);
		const link = document.createElement('a');
		link.href = url;
		link.download = fileName;
		link.click();
		// The browser has started to save the file when the click has been handled
		setTimeout(() => URL.revokeObjectURL(url), 0);
	};

	// Fetches the PDF in place of the navigation that the form makes without the script, so the dialog can say how it
	// goes. The route answers an error with one sentence as plain text. Any other answer that is not a PDF is an error
	// that the route didn't expect, such as OpenSearch failing, and gets the title of an error of the page view.
	const exportPdf = async (event: SubmitEvent) => {
		event.preventDefault();
		if (status.state === 'making') return;
		status = { state: 'making' };
		try {
			const response = await fetch(pdfa ? `${action}?pdfa=on` : action, { signal: request.signal });
			if (response.ok) {
				save(await response.blob());
				status = { state: 'made' };
			} else if (response.headers.get('content-type')?.startsWith('text/plain')) {
				status = { state: 'failed', text: await response.text() };
			} else {
				status = { state: 'failed', text: entryProblemTitle(response.status) };
			}
		} catch {
			if (request.signal.aborted) return;
			// `fetch` rejects when the viewer could not be reached, or the connection broke while the PDF was sent
			status = { state: 'failed', text: EXPORT_TEXT.unreachable };
		}
	};
</script>

<!-- The form reloads without the script, as a link to a file does. SvelteKit reads that option from every element
	above a link too, so Close and Cancel say that they don't, and SvelteKit opens their URL in the page. -->
<dialog class="export-dialog" open aria-labelledby="export-heading" bind:this={dialog} oncancel={closeOnEscape}>
	<form method="get" {action} data-sveltekit-reload onsubmit={exportPdf}>
		<div class="export-head">
			<h2 id="export-heading">{EXPORT_TEXT.button}</h2>
			<a class="export-close" href={closeHref} data-sveltekit-reset="false"
				data-sveltekit-reload="false" aria-label={EXPORT_TEXT.close}>
				<Icon name="close" size={20} />
			</a>
		</div>
		<div class="export-body">
			<p class="export-page"><span class="export-name">{name}</span> <span class="mono">{withoutScheme(entry.url)}</span></p>
			<div class="export-version">
				<span class="export-version-heading">{EXPORT_TEXT.thisVersion}</span>
				<span class="export-version-note">{exportNote(entry)}</span>
			</div>
			<div class="export-has">
				<h3>{EXPORT_TEXT.listHeading}</h3>
				<ul>
					{#each EXPORT_TEXT.list as item (item)}
						<li>{item}</li>
					{/each}
				</ul>
			</div>
			<label class="export-pdfa">
				<input type="checkbox" name="pdfa" bind:checked={pdfa} />
				<span>{EXPORT_TEXT.pdfa}</span>
			</label>
			<p class="export-file">{EXPORT_TEXT.fileName} <span class="mono">{fileName}</span></p>
			<div class="export-status" role="status">
				{#if status.state === 'making'}
					<p>{EXPORT_TEXT.making}</p>
				{:else if status.state === 'made'}
					<p class="export-made">{exportMade(fileName)}</p>
				{:else if status.state === 'failed'}
					<p class="export-failed">{status.text}</p>
				{/if}
			</div>
		</div>
		<div class="export-foot">
			<a class="button" href={closeHref} data-sveltekit-reset="false"
				data-sveltekit-reload="false" bind:this={cancel}>{EXPORT_TEXT.cancel}</a>
			<button class="dark-button export-submit" type="submit" disabled={status.state === 'making'}>
				<Icon name="download" />{EXPORT_TEXT.submit}
			</button>
		</div>
	</form>
</dialog>
