<!--
	The Files tab: the files that the version links to, with the kind and the size of each one that the archive has. The
	title of a stored file opens it, with `file=<id>` in the URL of the page: its SHA-256, and the preview of a PDF in a
	frame. Preview opens it too, and Download saves it under its name. Without a store of the bytes, nothing can be
	clicked, and the tab says why.
-->
<script lang="ts">
	import type { LinkedFile } from '../server/document.ts';
	import { canPreview, FILE_TEXT } from '../files.ts';
	import { fileKind, fileTitle } from '../labels.ts';
	import { fileHref } from '../links.ts';
	import { fileFacts, previewTitle, tooLargeToPreview } from '../wording.ts';

	type Props = {
		/** The files that the version links to, with their records */
		files: LinkedFile[];
		/** Whether the viewer has the bytes of the files: false without `ARCHIVE_BUCKET` */
		canOpenFiles: boolean;
		/** The id of the file that the URL has opened, if any */
		opened?: string | undefined;
		/** Returns the URL of the page with a file opened */
		hrefOf: (id: string) => string;
		/** The URL of the page with no file opened */
		closeHref: string;
	};
	let { files, canOpenFiles, opened, hrefOf, closeHref }: Props = $props();

	let list: HTMLUListElement | undefined = $state();
	// The file that was opened before the last change of `opened`
	let previous: string | undefined;

	// Close is removed with the file it closes, and the browser then puts the focus on <body>. The focus is put on the
	// title of the file instead, so that a user with a keyboard stays in the tab.
	$effect(() => {
		const closed = previous;
		previous = opened;
		if (closed === undefined || opened !== undefined || !list) return;
		if (document.activeElement !== null && document.activeElement !== document.body) return;
		for (const link of list.querySelectorAll<HTMLAnchorElement>('a[data-file]')) {
			if (link.dataset.file === closed) link.focus();
		}
	});
</script>

{#if files.length === 0}
	<p class="tab-intro">This version of the page linked to no files.</p>
{:else}
	<div class="tab-intro">
		<p>The files that this version of the page linked to, as they were then.</p>
		{#if !canOpenFiles}
			<p>{FILE_TEXT.notSetUp}</p>
		{/if}
	</div>
	<ul class="tab-rows" bind:this={list}>
		{#each files as file (file.url)}
			{@const title = fileTitle(file)}
			{@const stored = canOpenFiles ? file.stored : undefined}
			{@const isOpen = stored !== undefined && stored.id === opened}
			<li class="file-row" class:file-missing={!file.stored} class:file-open={isOpen}>
				{#if stored}
					<span class="file-title">
						<!-- The links keep the focus and the scroll position: see `data-sveltekit-reset` in History.svelte -->
						<a
							class="file-name"
							href={hrefOf(stored.id)}
							data-file={stored.id}
							data-sveltekit-reset="false"
							aria-current={isOpen ? 'true' : undefined}>{title}</a
						>
						{#if isOpen}
							<a href={closeHref} data-sveltekit-reset="false">Close</a>
						{/if}
					</span>
					<span class="file-line">
						<span class="muted">{fileFacts({ name: file.name, size: stored.size })}</span>
						<span class="file-links">
							{#if canPreview(stored)}
								<a href={hrefOf(stored.id)} data-sveltekit-reset="false">Preview</a>
							{/if}
							<!-- `download` makes the browser save the answer, and keeps the router of SvelteKit away from it -->
							<a href={fileHref(stored.id, stored.name, { download: true })} download>Download</a>
						</span>
					</span>
					{#if isOpen}
						<dl class="file-checksum">
							<dt>SHA-256</dt>
							<dd class="mono">{stored.sha256}</dd>
						</dl>
						{#if canPreview(stored)}
							<!-- The answer has the policy `sandbox` itself, so the frame has no `sandbox` attribute -->
							<iframe class="file-preview" src={fileHref(stored.id, stored.name)} title={previewTitle(title)}
							></iframe>
						{:else if fileKind(stored.name) === 'PDF'}
							<p class="muted">{tooLargeToPreview(stored.size)}</p>
						{/if}
					{/if}
				{:else}
					<span class="file-name">{title}</span>
					{#if file.stored}
						<span class="muted">{fileFacts({ name: file.name, size: file.stored.size })}</span>
					{:else}
						<span class="muted">Not in the archive. The page linked to it, and the archive has only the link.</span>
					{/if}
				{/if}
			</li>
		{/each}
	</ul>
{/if}
