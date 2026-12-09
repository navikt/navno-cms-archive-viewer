# AGENTS.md

This file has the rules for changing navno-cms-archive-viewer, and the reason for each rule. [README.md](README.md)
shows how the app is run on a developer's machine.

The app shows the pages in the CMS archive of nav.no as they were. It reads the archive that
navno-cms-archive-ingestion stores in OpenSearch: for each page, one snapshot for each time the content of the page
changed. It shows a page with its history, and the page as it was at each change. It stores nothing.

The first version is built in seven steps. Step 1 was built on 2026-12-06: this repository, one screen, and an
OpenSearch on the developer's machine that the ingester's own code fills. Step 2 was built on 2026-12-07 and
2026-12-08: the functions that the search and "Open a historical page" read the archive with, their tests, and a
script that measures them. It built no screen. Step 3 was built on 2026-12-08: screens 4, 5 and 6, which show a page
with its history, a version, a removal or a redirect, and where an entry comes from, the files it links to and the
pages that linked to it. Step 4 was built on 2026-12-08: screens 1, 2 and 3, which find a page by a search or by its
URL and a date, the top bar, and on a page the breadcrumb back to the search. Steps 5, 6 and 7 were built on
2026-12-08 too: the export of one version as a PDF (screen 7), the preview and the download of a file in the Files tab,
and the files that run the app on Nais in dev, which nobody has deployed. The plan and the decisions are not in this
repository. They are in the folder `~/Nav/navno-cms-archive-supplemental` on the developer's machine:

- `PLAN-viewer-buildout.md` has the seven steps, what each one ends in, and what each one found.
- `PLAN-viewer-step-2.md` has each request of the search as JSON, with what a real OpenSearch returned for it.
- `PLAN-viewer-step-3.md` has each text of screens 4, 5 and 6, each request of Linked from as JSON, and where the step
  chose between two ways (its section 13).
- `PLAN-viewer-step-4.md` has each text of screens 1, 2 and 3, the functions of the URL of a search, and where the step
  chose between two ways (its section 12).
- `PLAN-viewer-step-5.md`, `PLAN-viewer-step-6.md` and `PLAN-viewer-step-7.md` have the export, the files and Nais:
  each has where it chose, what it leaves out, and what was not tried. Section 4 of the plan of step 7 lists what waits
  for the user before the app runs on Nais.
- `FEATURES-viewer.md` has the decisions that the plan builds on, D1 to D16, in its section 8.
- The mockups are the design canvas "Archive viewer mockups" on claude.ai
  (https://claude.ai/artifact/WeLG1W3XGobGDKqDfhTWAN), which is private to its owner. They have eleven screens. The
  first version has screens 1 to 7.

A step reads those before it starts.

## Commands

| Command                    | What it does                                                                                                                                                                                                                                                                                    |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                 | Runs the app with Vite on http://localhost:5173. Vite reads `.env.development`, which names the OpenSearch on this machine.                                                                                                                                                                     |
| `pnpm test`                | Runs `node --test` on every `test/*.test.ts`, with `--conditions=development`, which selects the development build of `@itsy/html`: only that build lets `check()` find anything. It makes no requests: OpenSearch, the PDF app and the bucket are fakes in memory.                             |
| `pnpm fake:pdf`            | Serves the fake of the PDF app on http://127.0.0.1:3001, which `.env.development` names as `PDF_GENERATOR_URL`, for a check of the export by hand. `FAKE_PDF_ANSWER=slow` answers after 10 seconds, and `500` with status 500. Its PDF opens in no PDF reader.                                  |
| `pnpm test:app`            | Builds the app with `vite build`, and then runs every `test/app/*.test.ts`: tests of the HTML that the built app sends. It builds first, so that the tests never run against a build from before a change. It makes no request to another machine: OpenSearch is a fake on a port of its own.   |
| `pnpm test:app:opensearch` | Builds the app with `vite build`, and then runs every `test/app/opensearch/*.test.ts`: tests of the HTML of screens 1, 2 and 3, from the built app against the OpenSearch that `.env.development` names. `pnpm seed` has to have run first.                                                     |
| `pnpm lint`                | Runs `oxfmt --check`, oxlint, `svelte-kit sync` and svelte-check. Run it before you call a change done.                                                                                                                                                                                         |
| `pnpm lint:scripts`        | Runs `tsc --noEmit` on `scripts/`. It needs the folder of the ingester next to this one.                                                                                                                                                                                                        |
| `pnpm format`              | Formats the files with oxfmt, including Markdown and CSS. oxfmt formats no `.svelte` file.                                                                                                                                                                                                      |
| `pnpm build`               | Builds the app into `build/`, which `node build` runs.                                                                                                                                                                                                                                          |
| `pnpm start`               | Runs the built app with `.env.development`, on port 3000. `.env.development` sets `ORIGIN` for it: see "Reading a page".                                                                                                                                                                        |
| `pnpm seed`                | Deletes the archive in the OpenSearch on this machine and fills it again. It needs the folder of the ingester next to this one. The section "The archive on the developer's machine" has the rest.                                                                                              |
| `pnpm measure`             | Calls each function of the search against the OpenSearch on this machine, and prints the time of each request. It only reads. With `--scale` it stores a made-up archive of 17 000 pages in two indices of its own, measures on it, and deletes it. The section "The measurement" has the rest. |

## Requirements

The first version has to meet these requirements. Each one is a decision in `FEATURES-viewer.md`:

- The app reads the new archive only: the OpenSearch indices and the bucket of navno-cms-archive-ingestion. It reads
  nothing from XP, and nothing from the archive of the old CMS (D1).
- A page is found by a search in the full text of every version, or by its nav.no URL and a date. The app has no tree
  of the content (D4).
- Only pages are shown. A fragment is seen in the pages that show it, and a file is reached from the pages that link to
  it (D5).
- A page is shown with the look of the archive: its stored HTML, with the stylesheet of the archive. The page as nav.no
  served it is not shown (D3).
- The app shows what a page was on a date, the period each version was on the site, and where a version comes from. A
  removal and a redirect are entries in the history of the page (D11).
- A version can be exported as a PDF, which the PDF app makes: navno-cms-archive-pdf-generator (D6).
- A file that a page links to can be previewed and downloaded (D7).
- The labels are in English until someone writes the Norwegian. The look follows the new Nais Console (D12).
- The export of many PDFs at once, screens 8 to 11, is not in the first version. Section 2 of the plan lists what the
  first version has so that it can be added later (D13).

The users are people at Nav who have to show what a page was, and editors who look up earlier versions (D2).

On 2026-12-08 the code has six screens. Screen 1 is the start page, with the search field and the form "Open a
historical page". Screen 2 is the hits of a search, with its filters, its sorting and its pages of hits. Screen 3 is
the answer of "Open a historical page" when the archive has no page to open. Screen 4 is a page with its history, and
the page as it was on a date. Screen 5 is what is shown in the place of the page for a removal or a redirect. Screen 6
is the side panel, with the tabs Source, Files and Linked from, and the box of Copy reference; the Files tab opens a
file, with a preview of a PDF. Screen 7 is the dialog "Export as PDF" over a version. The `Dockerfile`, `.nais/` and the
workflows are written, and nothing is deployed. The section "Not implemented" lists the rest.

## Structure

The archive is read by the package `@navikt/navno-archive-client`, which is not in this repository. Its main entry
has the reader of OpenSearch, `createArchive()`: a page and its history, the search, the page that a URL belongs to,
the pages that linked to a page, and what the archive covers. It also has the functions without a request that the
reader uses: `entriesOf()` and `shownEntry()` of the history, the times in a URL, the search text, the excerpt, the
nav.no URLs and the answer of "Open a historical page". Its entry `…/files` reads the bytes of a file from the bucket,
and its entry `…/pdf` asks the PDF app for a PDF. `src/hooks.server.ts` makes the reader and the client of the PDF app
with it, and `src/lib/server/fileStore.ts` the store of the bucket. The load functions, the shared functions, the
server code, `scripts/measure.ts` and the tests import its functions and its types, and the components import only its
types. Its `AGENTS.md`, in the repository of the package, has its structure and its rules.

The code of the viewer has four parts. Each part imports only the parts above it in this list, and any part can import
the package.

- The shared functions (`src/lib/*.ts`) make the history of a page from what the package returns, write times, write
  the URLs of the app, and write the sentences of the screens. They also read what a user types as a date, read and
  write the URL of a search, and choose which boxes a filter has. They make no request and read nothing from the page
  in the browser, so the server and the browser both run them.
- The server code (`src/lib/server/`) makes the HTML document of a version, makes the PDF of a version with the PDF app,
  answers with the bytes of a file, and reads the bytes of a file from a directory. It runs on the server only.
- The components (`src/lib/ui/`) get everything they show as props. They import nothing from SvelteKit.
- The routes (`src/routes/`, with `src/hooks.server.ts` and `src/env.ts`) connect the three to SvelteKit: a load
  function reads from the archive for a URL, and a route component passes the result to the components.

The shared functions are in `src/lib/`:

- `history.ts`: `noEntryMessage()` writes why `shownEntry()` of the package found no entry. `neighboursOf()` and
  `yearsOf()` are for the buttons and the list, and `pagesAround()` finds the nearest version before and after a
  removal or a redirect. `shownDate()` gives the date that a screen shows the page on. `redirectsToItself()` tells a
  redirect to the URL of the page itself. `isYearOpen()`, `yearChoicesAfterToggle()` and `yearChoicesAfterShown()`
  decide which years of the history are open. `detailsOf()` picks what the side panel shows from a snapshot.
- `format.ts`: `dateTime()`, `longDateTime()`, `longDate()`, `shortDate()`, `monthAndYear()`, `dayAndMonth()`,
  `yearOf()`, `duration()` and `dateInNorway()`. They write times in Norwegian time. `dateOf()` reads a date as a user
  types it, and `fieldDate()` writes a date of a URL as a field has it. `sizeOf()` writes the size of a file, and
  `fileTime()` the time in the name of a PDF.
- `links.ts`: `pageHref()`, `documentHref()`, `segmentOf()`, `tabOf()`, `withoutScheme()` and `contentIdOf()`, and
  `OLD_ARCHIVE_URL`, the URL of the old CMS archive. `exportHref()`, `withExport()`, `withoutExport()` and
  `isExportOpen()` are for the export, and `fileHref()`, `withFile()`, `withoutFile()` and `openedFileOf()` for a
  file. The file starts with a list of the URLs of the app.
- `pdfName.ts`: `pdfNameOf()`, the name of the file of a PDF, from the path of the URL and the time of the version.
- `files.ts`: `canPreview()`, `MAX_PREVIEW_BYTES` and `FILE_TEXT`, the sentences of `/file/` when it has no bytes.
- `searchUrl.ts`: `searchOf()` reads a search from the query string of `/search`, `queryStringOf()` and `searchHref()`
  write it back, and `endsBeforeStart()` tells a period that ends before it starts. `pastedUrlOf()` tells a search
  text that is a URL on nav.no or on the origin of the archive, and `openHref()` writes the URL of `/open`. The types
  `FullQuery` and `NotDates`.
- `findWording.ts`: a function for each sentence of screens 1, 2 and 3 that is put together from what the archive has,
  such as `resultsHeading()`, `hitSource()`, `matchCount()`, `periodMessage()` and `answerText()`, and `searchLabel()`,
  the name of a search in the breadcrumb and the browser tab. `hitHref()` writes the link of a hit.
- `filterChoices.ts`: `statusChoices()`, `typeChoices()` and `languageChoices()`: which boxes each filter of screen 2
  has, in which order, with which text, and which are ticked.
- `periodFilter.ts`: `PERIOD_FILTER`, the way of the filter "On the site between", and `PERIOD_HEADINGS`.
- `wording.ts`: a function for each sentence of screens 4, 5 and 6 that is put together from what the archive has,
  such as `headingOf()`, `periodOf()`, `historyLabel()`, `whyOf()`, `linkedSince()` and `referenceOf()`, and the titles
  of the browser tab, `tabTitle()`, `entryTabTitle()` and `entryProblemTitle()`. The texts of screen 7 and of the
  export are here too: `EXPORT_TEXT`, `exportNote()`, `exportLine()`, `exportMade()` and `exportFailed()`, and so are
  `tooLargeToPreview()` and `previewTitle()` of the Files tab.
- `labels.ts`: `typeLabel()`, `languageLabel()`, `fileKind()` and `fileTitle()`. They write the type of content, the
  language and the kind of a file in words, and choose the title of a file.
- `pageName.ts`: `pageNameOf()`, which leaves the name of the site out of the title of a page.
- `viewer.css`: the stylesheet of the viewer itself.

The server code is in `src/lib/server/`:

- `document.ts`: `documentOf()`, which makes the HTML document of a version. `DOCUMENT_HEADERS`, the headers it is
  sent with. `pdfDocumentOf()`, which makes the document that is sent to the PDF app, with `EXPORT_CSS`.
  `linkedFilesOf()`, which lists the files of a snapshot with the record of each file that the archive has.
- `renderDocument.ts`: `renderDocument()`. A copy of the function that the ingester has.
- `exportPdf.ts`: `exportPdf()`, which makes the PDF of one version with the name of its file. The route calls it, and
  an export of many can call it for each version.
- `fileStore.ts`: `createDirectoryFileStore()`, and `fileStoreFor()`, which makes the store that `ARCHIVE_BUCKET` names:
  the store of the bucket of the package, or a store in a directory.
- `fileAnswer.ts`: `fileAnswer()`, the answer of `/file/`, and `contentDispositionOf()`.

The components are in `src/lib/ui/`:

- `TopBar.svelte`: the bar at the top of every screen: a text after "CMS archive", the link to the start page, or the
  search field, as the screen has it.
- `SearchBox.svelte`: the form of the search on screens 1 and 2: the field `q` and the dark button "Search".
- `OpenForm.svelte`: the form "Open a historical page", on screens 1 and 3. `OpenAnswer.svelte`: the box of an answer
  of screen 3.
- `DateField.svelte`: a label and a text field for a date, on every screen that has one.
- `Coverage.svelte`: the two lines under the cards of screen 1.
- `Filters.svelte`: the filters of screen 2, each on one line: `PeriodFilter.svelte`, `StatusFilter.svelte`,
  `TypeFilter.svelte`, `LanguageFilter.svelte` and `UrlFilter.svelte`. `SortSelect.svelte`: "Sort by".
- `HitList.svelte`: the hits of a search, each one `<article class="hit">`. `Paging.svelte`: the pages of hits.
- `StatusTag.svelte`: the tag of what a page is on the site now, with its icon, on a hit and in the title of a page.
- `fieldSync.ts`: the attachments `valueAs()` and `checkedAs()`, which write the values of the URL into the controls of
  screen 2 after each navigation (see "Finding a page").
- `PageTitle.svelte`: the breadcrumb, the name of a page, what it is on the site now, Copy reference, "Export as PDF",
  the link to the page on nav.no, and a line with its URL, its type, its language and the size of its history.
- `ExportDialog.svelte`: screen 7, the dialog "Export as PDF".
- `CopyReference.svelte`: the button Copy reference and the box with the reference.
- `History.svelte`: the entries of a page by year, the field for a date with Show and Today, and the two check boxes
  that hide a kind of change.
- `ArchivedPage.svelte`: the bar with the date that the page is shown on, the period of the entry and the buttons Older
  and Newer, and under it the archived page in a frame, or `NotOnSite.svelte`.
- `NotOnSite.svelte`: screen 5, in the place of the archived page for a removal or a redirect.
- `SidePanel.svelte`: the tabs of screen 6, and one of `SourceTab.svelte`, `FilesTab.svelte` and `LinkedTab.svelte`.
- `Icon.svelte`: one icon of the mockups, by its name.
- `Problem.svelte`: what the two `+error.svelte` show.

The routes are in `src/routes/`:

- `+layout.svelte`: the top bar and the stylesheet, around every screen.
- `+page.server.ts` and `+page.svelte`: screen 1, the start page.
- `search/+page.server.ts` and `+page.svelte`: screen 2, the hits of a search.
- `open/+page.server.ts` and `+page.svelte`: "Open a historical page": a redirect to the page, or screen 3.
- `page/[key]/+layout.server.ts`: loads a page and its history. `+layout.svelte` shows the title and the history
  around the entry, and writes the reference of the entry that is shown.
- `page/[key]/[[time]]/+page.server.ts`: loads the entry that the URL asks for, with what the side panel shows of it.
  `+page.svelte` shows it.
- `document/[key]/[number]/+server.ts`: answers with the HTML document of a version, for the frame.
- `export/[key]/[number]/+server.ts`: answers with the PDF of a version, or one sentence that says why it can't.
- `file/[id]/[name]/+server.ts`: answers with the bytes of a file, or one sentence that says why it can't.
- `internal/[check]/+server.ts`: answers `/internal/alive` and `/internal/ready`.
- `+error.svelte` and `page/[key]/+error.svelte`: what is shown for an error.

Next to the routes:

- `src/hooks.server.ts`: makes the reader of the archive from the environment and `PERIOD_FILTER`, the client of the
  PDF app when `PDF_GENERATOR_URL` is set, and the store of the bytes of files when `ARCHIVE_BUCKET` is set, and gives
  them to every request as `locals.archive`, `locals.pdf` and `locals.files`.
- `src/env.ts`: the environment variables, which SvelteKit checks when the app starts. Four are not required.
  `ARCHIVE_INDEX_PREFIX` is written before the name of each index, as the `indexPrefix` of the sink in the ingester,
  and is empty when it is not set: the tests of screens 1 to 3 set it, to read an archive of their own, and on Nais in
  dev it is `replay-test-`. `ARCHIVE_SITE_ORIGIN` is the origin of the URLs in the archive, the `siteOrigin` of
  `createArchive()`: without it, or empty, the package's default, `https://www.nav.no`, and on Nais in dev
  `https://www.ekstern.dev.nav.no`. `createArchive()` throws a `RangeError` with the value for a value that is not an
  origin, so the app stops when it starts: the built app threw `Not an origin, such as https://www.nav.no:
  "www.ekstern.dev.nav.no"` when `build/handler.js` was imported, on 2026-12-09. `PDF_GENERATOR_URL` is the URL of the PDF app: without it the viewer exports nothing, and
  a value that is not a URL stops the app. `ARCHIVE_BUCKET` is where the bytes of files are: `gs://<bucket>` is a
  bucket, any other value is a directory, and without it the viewer opens no file. `fileStoreFor()` throws for `gs://`
  with something that is not the name of a bucket.
- `Dockerfile`, `.dockerignore`, `.nais/` and `.github/workflows/`: the app on Nais. See "Nais".
- `src/app.html` and `src/app.d.ts`: the page that SvelteKit puts every screen in, and the types it reads.
- `vite.config.ts`: the settings of SvelteKit.
- `scripts/seed.ts`: what `pnpm seed` runs.
- `scripts/fakePdfApp.ts`: what `pnpm fake:pdf` runs. It serves `test/fakePdfApp.ts` on a port.
- `scripts/measure.ts`: what `pnpm measure` runs. `scripts/scaleArchive.ts` has the made-up archive that it measures
  on with `--scale`, and the functions that compute the true answer of a search in that archive.

Other things to know about the structure:

- **Only the server reads the archive.** OpenSearch takes the username and the password of the app, and they must not
  be sent to a browser. `src/hooks.server.ts` makes the reader with them, and reads them from `$app/env/private`.
  SvelteKit lets only the server import that module and a file in `src/lib/server/` or a file whose name ends in
  `.server.ts`: with a component that imported `createArchive()` from `src/lib/server/archive.ts`, `pnpm build` failed
  with the error `server_only_import` (tried on 2026-12-06). The package is not such a file, so a component can import
  the functions without a request from it. The components import only types from it, and an `import type` is removed
  when the file is compiled.
- **A load function or an endpoint gets the reader from `locals.archive`, the PDF app from `locals.pdf` and the store
  of files from `locals.files`.** `src/hooks.server.ts` sets them for every request, the last two only when their
  setting is there. None of them imports the reader or reads the environment, so a test calls a load function with an
  event of its own, and an archive, a PDF app and a store that are fakes.
- **The rules of the reader are in the `AGENTS.md` of the package.** That is what it takes from outside as options, the
  schemas of the documents, the list of versions that is read from the index, and the id of a document of more than
  512 bytes.
- **The document of a page has no title when the page is removed or redirects now.** The sink writes that document from
  the newest snapshot, and the snapshot of a removal or a redirect has no title. `title()` reads the title of the
  newest snapshot that is a page. The layout asks for it only when the document has none: a page that is on the site
  takes two requests to OpenSearch, and a page that is removed takes three.
- **The archived page is shown in a frame, as a document of its own.** The stored HTML has no classes, and the
  stylesheet of the archive styles it by tag name. In a document of its own, that stylesheet doesn't style the viewer,
  and the stylesheet of the viewer doesn't style the page. The document is content from the archive, so it runs no
  script, sends no form and loads nothing but the font: `DOCUMENT_HEADERS` has that as a content security policy, which
  also applies when the URL of the document is opened on its own, and the frame has `sandbox`.
- **A new frame is made for each version.** When the `src` of a frame that is on the page changes, the browser adds
  the change to the history of the tab. Back then goes back in the frame, and not on the page. `{#key src}` in
  `ArchivedPage.svelte` makes the frame anew.
- **A `<details>` is stored open, and shown closed.** The accordion items of a page are `<details>` elements, and
  nav.no shows them closed. `renderDocument()` closes them in the document it makes, and leaves them open when it is
  called with `details: 'open'`, as the document of a PDF is made.
- **`renderDocument()` is a copy.** It is `src/parser/document.ts` of the ingester as it was at `62cd20c`. Nothing in
  the ingester is published as a package. The viewer makes the document for the screen and the document for a PDF
  with this function, so the two are the same. If the function changes in the ingester, change it
  here.
- **The stylesheet of archived pages is in the archive, and not in this repository.** It is the document `stylesheet`
  in `ingestion-state-v1`, and the ingester stores it again each time it starts. The document of a version can
  therefore change, and it is sent with `cache-control: no-cache`.
- **Every time is written in Norwegian time, and `format.ts` puts each string together itself.** The server makes the
  HTML of a screen, and the browser makes it again when its script has loaded. The two have to write a time with the
  same characters. The server on Nais runs in UTC and the user is in Norway, and what `Intl` writes for a date can
  differ between Node and a browser. `format.ts` asks `Intl` only for the numbers of a time in `Europe/Oslo`, and
  writes the month names and the punctuation itself.
- **A date means the version that was on the site when that date ended in Norway.** `?on=2023-06-01` shows the newest
  version from before 2023-06-01T22:00:00.000Z. A page can change during a day, and the date then shows the last
  version of that day. A snapshot from midnight is of the day that starts then.
- **What is shown is in the URL.** The path has the time of the entry, `on` has the date, and `tab` has the open tab
  of the side panel. A reload, Back and a link then show the same thing. SvelteKit runs a load function again only
  when something that it read of the URL changes. The load function of a page reads the key only, so a click on another
  entry of the same page fetches two things from the app, each once: the data of the entry
  (`…/__data.json?x-sveltekit-invalidated=001`) and the document for the frame (`/document/<key>/<number>`). That was
  seen in the browser on 2026-12-06, and again on 2026-12-08 at 1440 and 768 pixels. On 2026-12-06 the two took about
  30 ms and 11 ms in `pnpm dev`. The browser doesn't fetch the history again. The server runs the load function of the
  layout again at each click, because the load function of the entry calls `parent()`, so the document of the page and
  the list of its versions are read from OpenSearch again. What that costs was not measured.
- **The document of a version is answered by its number.** `/document/<key>/<number>` is the `src` of the frame,
  which the page writes anew each time it is shown, and nobody keeps it. One read by id gets the snapshot.
  `/document/<key>/014` is answered with 404.
- **A key is one segment of a path.** A key has a colon, which is written as it is: `/page/baf59cae-…:no`. A key that
  is made from a path has slashes, which are written as `%2F`: `/page/path:%2Faap`.
- **What a load function returns is sent to the browser, so it has no HTML of the archived page.** `detailsOf()` picks
  the fields that the side panel shows. The frame fetches the page. An entry has no checksum, language or type either:
  the entries are sent to the browser with every page, a checksum is 66 characters, and /aap in dev has 465 entries.
  The line under the title reads the type and the language of the newest version in the load function of the layout,
  and the Source tab reads the checksum of the shown version from its snapshot.
- **The files of a version are looked up only when the Files tab is open.** A snapshot lists its files whether the
  archive has them or not, so each one takes a request.
- **`/internal/alive` and `/internal/ready` answer without asking OpenSearch.** With OpenSearch stopped, on
  2026-12-06, both answered 200, and each page answered 500 with the error page of the app. If the checks asked
  OpenSearch, Nais would send no requests to the app while OpenSearch is down, and the user would not get that page.
  The paths are the ones that `internal()` in `@navikt/navno-server` has, so the Nais files stay the same if the app is
  later started inside the Hono server of the team (D14). The app has no `/internal/metrics`.
- **Every package is in `devDependencies`.** adapter-node puts the packages in `devDependencies` into `build/`, and
  leaves the packages in `dependencies` to be installed next to it. With all of them in `devDependencies`, `build/` is
  everything the app needs: on 2026-12-06 it ran from a folder that had only `build/`, and on 2026-12-08, after step
  7, it did again and answered `/internal/alive` and `/internal/ready` with 200. The `Dockerfile` therefore copies only
  `build/`.
- **The package is in `devDependencies`, as every other package,** so that adapter-node puts it into `build/`. It is
  installed from the registry.
- **Nothing in a component is written as markup from a string.** Svelte escapes the text that a component writes, and
  no component has `{@html}`. The HTML of the archive is only in the frame.
- **What a component computes is a function in `src/lib/`, when it can be.** The components have no tests. A function
  has, and the server and the browser then compute the same thing. `pageNameOf()` was in three components before it
  was a function. The sentences are the same: see "Reading a page".
- **The code follows the style of the ingester.** That means arrow functions, factory functions, no classes, `type`
  instead of `interface`, the `.ts` extension in imports, and a comment where the code doesn't show the reason for
  something. `src/app.d.ts` has two interfaces, because SvelteKit reads them as interfaces.
- **Two rules of oxlint are off.** `unicorn/no-array-sort` and `unicorn/no-array-reverse` ask for `toSorted()` and
  `toReversed()`, which need Chrome 110. Nav's supported browsers go back to Chrome 108
  (`@navikt/browserslist-config`), and `src/lib` runs in the browser. `no-console` is an error: the app has no
  logger. The routes of the export and of a file write the reason of a failure to stderr with `console.error`, each line with a
  comment that turns the rule off for it.
- **Every version in `package.json` is exact.** pnpm installs only releases that are at least three days old
  (`minimumReleaseAge` in `pnpm-workspace.yaml`).

## Reading a page

Step 3 built screens 4, 5 and 6. `PLAN-viewer-step-3.md` in the folder of the plans has each text, and section 13 of it
has where the step chose between two ways. An _entry_ is a snapshot in the history of a page. It is a _version_ when it
is a page, a _removal_ when the page was not on the site, and a _redirect_ when the URL redirected.

- **The URL of an entry has its time, in UTC and in whole seconds.** `/page/baf59cae-…:no/2026-11-03T15:07:37Z` is the
  version of /aap that the archive has with the time `2026-11-03T15:07:37.045Z`. `entriesOf()` gives each entry the
  time of its URL, as `entry.time`. A URL with the number of a snapshot would open another version if the archive is
  made again from the start, because a snapshot can then get another number. The time is the lasting link.
- **A time in whole seconds means the whole second.** The archive has its times in milliseconds. A time in whole
  seconds finds the newest entry from that second or earlier, and a time with three decimals is taken exactly. A link
  whose decimals were cut off by hand therefore opens the same version, and not the one before it.
- **Two entries of a page in the same second have their decimals in their URLs.** Otherwise the older of the two could
  not be opened. Entries from `10:00:00.100Z` and `10:00:00.900Z` have the URLs `…/2026-01-01T10:00:00.100Z` and
  `…/2026-01-01T10:00:00.900Z`, and `…/2026-01-01T10:00:00Z` opens the newer one.
- **An entry has one URL, so another time that finds it is answered with 307 and the URL of the entry.** For /aap in
  the sample archive, `…/2026-11-03T15:07:37.045Z?tab=files` is sent to `…/2026-11-03T15:07:37Z?tab=files`, and
  `…/2026-10-01T12:00:00Z`, a time between two entries, to `…/2026-08-15T05:00:00Z`, the entry that was in force then.
  For a click in the browser, the data of such a URL is `{"type":"redirect","status":307,"location":…}`, which
  SvelteKit follows. 307 and not 308, because the same time can find another entry if the archive is made again.
- **A time before the first entry, a number and what is not a time are answered with 404.** `…/2021-01-01T00:00:00Z`
  has "The archive has nothing of this page from 1 January 2021 at 01:00 or earlier." `…/14`, which was the URL of
  version 14 until 2026-12-08, `…/2026-02-30T00:00:00Z`, a time without `Z` and a time with `+01:00` have "The link does
  not end with a time. A link to a version ends with a time such as 2026-11-03T15:07:37Z." The app has never been
  deployed, so no link with a number exists outside the developer's machine. `lastMillisecondOf()` reads a time only
  when `Date` writes it back as it was written: `Date.parse()` takes `24:00:00` to be the next day, and gives no number
  for 30 February.
- **A time in the path wins over `on`.** `…/2026-11-03T15:07:37Z?on=2023-06-01` shows the version from 3 November 2026.
  `?on=2023-06-01` without a time shows the entry that was in force when 1 June 2023 ended in Norway. `?tab=files` and
  `?tab=linked` open a tab of the side panel, and any other value of `tab` is the Source tab. A link to a tab keeps the
  time when the path has one, and otherwise the date.
- **A date in `on` has one form, `yyyy-mm-dd`, and is read as a date that is typed.** The field for a date in the
  history is the text field of `DateField.svelte`, and its form sends what was typed. `?on=27.11.2026` is answered
  with 307 to `?on=2026-11-27`, with the tab and the search kept, and an empty `on` with 307 to the URL without it.
  What is not a date is answered with 404, with the two sentences of `notADate()`: "“31.02.2026” is not a date. Write a
  date as dd.mm.yyyy, such as 27.11.2026." The field then has what was typed, with `aria-invalid`, and
  `aria-describedby` names the message of `page/[key]/+error.svelte` (`entry-problem`), so that a screen reader reads
  both sentences with the field. Until step 4 the field was the date field of the browser.
- **A version that the history lists and the archive returns no snapshot for is answered with 404.** The text is
  `NO_SNAPSHOT` in `wording.ts`. It happens only when the snapshot was deleted between the two requests.
- **Every screen shows the page on one date, which `shownDate()` gives.** It is the date in `on`, and today for a date
  after today, because the archive doesn't say what a page will be. Without `on`, it is the date the page was last
  checked for the newest entry, and the date of the entry for an older one. The heading then has the time of day too:
  "The page as it was on 15 August 2026 at 07:00". A page can change twice in a day, and `?on=` shows the last version
  of that day, so the first one can't be "the page as it was" on that date without its time. Linked from and the page
  that a redirect goes to are for this date: the requests ask for what was stored before the date ended in Norway.
- **"Last checked" is written only when the check is later than the entry.** The document of a page has the time of
  its newest snapshot as `checkedAt` until the ingester compares the page with the site again. For a page that only
  the replay has stored, the two are the same, and "last checked" would name a check that nobody made.
- **A sentence that is put together from what the archive has is a function of `wording.ts`, and a component only
  places it.** The functions have tests, `test/wording.test.ts`, and a text is changed in one place. The titles of the
  browser tab are functions there too: `tabTitle()`, `entryTabTitle()` and `entryProblemTitle()`. A fixed text, such as
  a label, a heading or a sentence without a value in it, is written in the component: "There is no page to show for
  this date". The mockups draw one case of most sentences. The other cases were written after them, and nobody has read
  them yet: section 4 of the plan of step 3 marks them as "not drawn".
- **The type of content and the language are written in words by `labels.ts`.** Three types have the label of the
  mockups, such as `no.nav.navno:content-page-with-sidemenus` as "Product page". Any other type has the name it has in
  the CMS, with spaces for hyphens: `no.nav.navno:form-intermediate-step` is "Form intermediate step". The line under
  the title has the type and the language of the newest entry that is a page. The filters of screen 2 have the same
  labels.
- **The history labels an entry by what happened at it, as `Change` in `history.ts` lists.** The oldest entry is "The
  first version in the archive", and not "The page was published": for a page from before December 2019, the oldest
  version in the CMS is from the evening the content was moved there (the `AGENTS.md` of the ingester). A page that is
  on the site again after a removal or a redirect is "Published again, without changes" when it has the checksum of
  the last version before it, and "Published again, with changes" otherwise.
- **Screen 5 links a removal to the nearest version on each side, and not to the nearest entry.** The entry before a
  removal can be a redirect. `pagesAround()` finds the two, and a link to a version that doesn't exist is left out.
- **A redirect links to the page that had the URL it goes to, on the date.** `pageWithUrl()` sends one request: the
  newest snapshot with the URL from before the date ended. The URL of a redirect is stored with its fragment, and the
  URL of a snapshot has none, so the fragment is left out. A URL with a query string is looked for as it is, and then
  without the query string when no snapshot has it: `https://www.nav.no/hjelpemidler/nn?x=1#sok` finds the page at
  `https://www.nav.no/hjelpemidler/nn`. A slash at the end is not handled: `https://www.nav.no/aap/` doesn't find the
  page at `https://www.nav.no/aap`. A page that moved to the URL without a change to its content has no snapshot with
  the URL, and is not found: the screen then says that the archive has no page with that URL on the date. `openByUrl()`
  of step 2 finds such a page, with four requests. Step 3 was not built on the functions of step 2.
- **A redirect to its own URL has sentences of its own, and no request is sent for it.** The ingester stores a redirect
  without a `location` header as a redirect to the URL itself. `redirectsToItself()` tells it, and no sentence writes a
  URL for it. Its row of the history is always "Redirects, but not to another URL", as the row of a redirect to another
  URL is always "Redirects to …". The heading of the bar is "On 1 May 2024 this URL answered with a redirect, but not to
  another URL", screen 5 has "Redirects, but not to another URL", or "Redirected, …" for an older entry, "Why it was
  stored" ends "… and the URL answered with a redirect that had no other URL.", and the reference has "Has redirected,
  but not to another URL, since …". Before 2026-12-08 the screen offered to open the page that the URL redirected to,
  which was the page itself.
- **Linked from lists the pages whose version on the date had a link to the page.** `linkedFrom()` sends two searches,
  the second after the first, and the second is not sent when the first found no page. The first finds the pages whose
  snapshots from before the end of the date have a link to the URL that the page had then (`entry.url`), or to a URL
  that starts with it and `#` or `?`, as the `AGENTS.md` of the ingester says. For each page it returns how many
  snapshots have the link, the lowest and the highest of their numbers, and the time of the oldest. The page itself is
  left out: every snapshot of /aap in the sample archive has a link to `https://www.nav.no/aap#`. The second finds the
  newest snapshot of each of those pages before the end of the date. A page is in the list only when that snapshot is
  its newest one with the link: a page that was edited and lost the link, or that was removed, has a newer snapshot. A
  link to `https://www.nav.no/aap/kalkulator` is not a link to /aap.
- **"Has linked here since" is the time of the oldest snapshot with the link, and "with breaks" says that a snapshot
  between had none.** A page is `unbroken` when as many of its snapshots have the link as there are numbers from the
  lowest to the highest: the snapshots of a page are numbered without a gap. The start of the last unbroken run would
  need two more requests, for a line of small print. The pages are sorted by that time, the oldest first, and then by
  key. Each row is a link to that page on the same date, `/page/<its key>?on=<date>`.
- **The number in "Linked from (n)" is asked for on every version, and the list only when the tab is open.** The tab
  has the number on every tab of screen 6, as drawn. A version therefore sends three requests to OpenSearch at the same
  time as its snapshot: the snapshot and the two of Linked from. With `tab=linked`, `snapshotTitles()` then reads the
  URL and the title of the first 100 pages, `MOST_LINKED_PAGES` in the load function of the entry, and the tab says how
  many of how many are shown. A title is a text field, which OpenSearch reads from the document, and the document of a
  snapshot has the whole page in it. On 2026-12-08, in a made-up archive of 58 578 snapshots where 1 999 pages link to
  one page, `linkedFrom()` returned the true 1 999 pages, and the whole call took 50 to 53 ms the first time and 32 to
  33 ms as the median, in two runs ("The measurement"). A removal sends no request, and a redirect one.
- **Linked from doesn't find a link that writes the URL another way**, with `http://` or with a slash at the end. On
  2026-12-07, 2 of the 667 URLs on nav.no that the pages of the local archive linked to started with `http://`, and 1
  ended with a slash. A link from before a page moved is found on a date when the page had that URL, because the search
  is for the URL at the time.
- **A link or a form that changes what the page view shows, and stays where it is, has `data-sveltekit-reset="false"`
  on the element itself.** That is each row of the history, Today, the form with the date, Older, Newer and the three
  tabs. SvelteKit puts the focus on `<body>` and scrolls to the top after a navigation, so a user with a keyboard had to
  press Tab about 25 times for each step through the versions. SvelteKit 3.4.1 has this one option in place of
  `data-sveltekit-keepfocus` and `data-sveltekit-noscroll`, and reads it from the link and from every element above it
  (`node_modules/@sveltejs/kit/src/runtime/client/utils.js`). It is therefore on each element and not on a panel: the
  links of screen 5, which open another entry or another page, are in the same panel as Older and Newer, and keep the
  default. Seen in the browser on 2026-12-08: Enter twice on Older opened two older versions, and `scrollY` stayed as it
  was. `test/app/pages.test.ts` counts the 46 elements with the option for /aap.
- **Every link of a page to the same page keeps `search`, and a link to another page doesn't.** `search` is the query
  string of the search that the page was opened from: `/page/<key>/<time>?search=q%3Daap%26page%3D2`. The breadcrumb
  of the page is "Search: “aap”", a link back to that search with its filters and its page of hits. Without `search`
  it is "Search", to `/`, and a `search` that is not a search is read as the search without words. The rows of the
  history, Today, Older, Newer, the tabs, the two links to a version on screen 5, the hidden fields of the form with the
  date, and the 307 of the load function for another time or another form of a date keep it. A row of Linked from,
  "Open that page as it was on …" and the link in the reference don't. The search is in the URL, and not kept by a
  script in the browser, so it works without the script and after a reload. Seen in the browser on 2026-12-08: the
  breadcrumb "Search: “eksempel”" stayed through an entry, a tab and Older, and went back to the same page of hits.
- **Every screen has exactly one `<main>`.** The layout of a page has `<main class="page-view">` around the title, the
  history and the panels. A message for an entry that could not be loaded is a panel inside it, from
  `page/[key]/+error.svelte`, with no `<main>` of its own. Screens 1, 2 and 3 have one each, and the screen of
  `+error.svelte` has `<main class="start">`. `test/app/pages.test.ts` counts them on five screens of a page, and the
  tests in `test/app/opensearch/` on screens 1, 2 and 3.
- **A year of the history is open when the user left it open, or else when it is the year of the entry that is
  shown.** `isYearOpen()` decides it, and `yearChoicesAfterToggle()` and `yearChoicesAfterShown()` keep the choices of
  the user. The `toggle` event of a `<details>` also comes when the component itself opens or closes a year, so only a
  change that differs from what `isYearOpen()` gives is recorded as the user's choice. Until 2026-12-08 every `toggle`
  was recorded: after Older into 2025 and Newer back, the year of the entry that was shown was closed. When another
  entry is shown, its year is opened, also when the user closed it.
- **Copy reference is a `<details>`, so the box opens without the script.** Its `<summary>` is the button. Without the
  script, the user selects the text in the box. With it, the click on the button copies the text with
  `navigator.clipboard.writeText()`, and a line in an element with `role="status"` says whether it was copied. It
  copies in the click, and not in the `toggle` event: a page may write to the clipboard in the handler of the user's own
  action, and `toggle` comes later, in a task of its own. Escape closes the box and puts the focus on the button. The
  component is made anew for each entry (`{#key reference.number}` in `PageTitle.svelte`), so the box of one entry is
  never open with the status of another. The box is placed by the title row, and not by the button: at 768 pixels the
  box was 264 pixels to the left of the window when it was placed by the button. A successful copy has not been seen:
  the browser pane that the screens were checked in refuses the clipboard to a page.
- **The link in the reference has the origin that the server works out, so the built app needs `ORIGIN`.** The built
  app takes the protocol to be `https` unless `ORIGIN` is set: asked at `http://127.0.0.1:53391` on 2026-12-07, it wrote
  `https://127.0.0.1:53391`. The browser then writes another link than the server did. `.env.development` therefore has
  `ORIGIN=http://localhost:3000`, which `pnpm start` reads. `pnpm dev` doesn't use it. On Nais, `.nais/config.yml`
  sets it to the host of the ingress. The link there is not checked: nothing is deployed.

## Finding a page

Step 4 built screens 1, 2 and 3 on the functions of step 2, and sends no request to OpenSearch of its own: every
screen reads through `search()`, `filterValues()`, `openByUrl()` and `coverage()`. `PLAN-viewer-step-4.md` in the folder
of the plans has each text, and section 12 of it has where the step chose between two ways.

| URL                                        | What it is                                                                                                    |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `/`                                        | Screen 1: the search field, the form "Open a historical page", and what the archive covers                    |
| `/search?q=aap&from=2025-01-01&page=2`     | Screen 2: the hits of a search. Each parameter can be left out, and `/search` lists every page                |
| `/open?url=www.nav.no%2Faap&on=2026-11-27` | 307 to the page when the archive has it on the date, and screen 3 otherwise                                   |
| `/page/<key>/<time>?search=q%3Daap`        | A page that was opened from a hit, with the query string of the search, for the breadcrumb ("Reading a page") |

- **A search is a URL, and `searchOf()` reads it into one value.** The form of the search is sent with GET, so the URL
  has the search, and the form works before the script has loaded. `search()` of step 2 runs the value. The export of
  many (D13) can run the same value without its page.

  | Parameter                     | `searchOf()` reads it as                                                                      | `queryStringOf()` writes it |
  | ----------------------------- | --------------------------------------------------------------------------------------------- | --------------------------- |
  | `q`                           | `text`, without the spaces around it                                                          | When it has a character     |
  | `sort`                        | `best`, `newest` or `oldest`. Anything else is `best`                                         | When it is not `best`       |
  | `from`, `to`                  | A date, with `dateOf()`. What is not a date is in `notDates`, and not in the search           | As `yyyy-mm-dd`             |
  | `status`, repeated            | `page`, `gone` and `redirect`, in that order. All three are none                              | When there are one or two   |
  | `type`, `lang`, each repeated | Each value once, sorted                                                                       | The same                    |
  | `prefix`                      | `urlPrefix`, without the spaces around it. Left out when `urlPrefixOf()` has no filter for it | The same                    |
  | `page`                        | A whole number from 1. Anything else is 1                                                     | When it is more than 1      |

  The parameters are written in the order of the table, and any other parameter is left out.
  `searchOf(new URLSearchParams('q=aap&from=31.02.2025&to=i+dag&sort=eldst&page=0&status=borte'))` gives
  `{ text: 'aap', sort: 'best', page: 1, statuses: [], types: [], languages: [] }`, with `31.02.2025` and `i dag` in
  `notDates`.

- **A search has one URL, and any other URL that means the same search is answered with 307 to it.** A form sends every
  field it has, also the empty ones. The load function writes the search back with `searchHref()`, and redirects when
  that is another URL than the one that was asked for. The paging and Back then go between the same URLs with and
  without the script. A search that `queryStringOf()` wrote is the same when it is read and written again, so the
  redirect never follows itself. A page of hits after the last one is answered with 307 to the last one. A search that a
  form sends therefore costs two fetches: seen in the browser on 2026-12-08, the URL as the form sends it, and then the
  one URL of the search after the 307.
- **A search text that is a URL on nav.no opens the page, from every search field.** As words, a URL finds nothing (step
  2). `/search` answers such a text with 307 to `/open`. `pastedUrlOf()` has the rule: a text without white space, with
  a `/` in it, that `navUrlsOf()` reads. `www.nav.no/aap` and `/aap` are URLs. `nav.no`, `aap` and `ja/nei` are
  searched for as words.
- **The origin of the URLs in the archive is read from `locals.archive.siteOrigin`, by the load function of `/search`
  only.** It passes it to `searchOf()` and `pastedUrlOf()`. In dev, where the URLs start with
  `https://www.ekstern.dev.nav.no`, a pasted `https://www.ekstern.dev.nav.no/aap` then opens the page, and
  `prefix=www.ekstern.dev.nav.no`, the whole site, is no filter and is left out of the URL of the search. The package
  reads `www.nav.no/no/` as `https://www.ekstern.dev.nav.no/no/` there ("Opening a page by its URL" in its
  `AGENTS.md`), so the texts of the screens, "The URL of the page on nav.no" and `www.nav.no/` in the filter, are right
  for that archive too.
- **The functions that also run in the browser take no origin.** That is `filtersVersions()` in `findWording.ts`, which
  `resultsHeading()` and `matchCount()` call, `queryStringOf()` and `searchHref()`, and `searchOf()` where
  `page/[key]/+layout.svelte` reads the search of the breadcrumb. Each search that they get was read by the load
  function of `/search` with the origin, which left out a start of the URL that is no filter on it: the screen gets
  `data.query` from that load function, and the `search` of a page is `queryStringOf()` of it. A start of the URL that
  is a filter on the origin in dev is a filter on nav.no too: it is not empty and not the whole of nav.no. The whole
  site on the origin in dev, such as `www.ekstern.dev.nav.no`, is the only text that they read otherwise, as a filter.
  It reaches them only from a URL that someone wrote by hand: a page with `search=prefix%3Dwww.ekstern.dev.nav.no` gets
  a breadcrumb with that prefix, and `/search` answers it with 307 to the URL without it.
- **No search is run for a date that is not a date, or for a period that ends before it starts.** A count for the
  search without that date would not be the count of the search in the form. The URL is then kept as it was asked, so
  that the field shows what was typed, with `aria-invalid`. `periodMessage()` writes the message: "“31.02.2026” is not a
  date." and "Write a date as dd.mm.yyyy, such as 27.11.2026.", or "The period ends before it starts." for a period
  whose last day is before its first day (`endsBeforeStart()`). A From in the future is searched for. The message is
  tied to its field with `aria-describedby`, with both of its sentences, on `/search`, on `/open` and in the page view,
  so that a screen reader reads why with the field. When both fields of a period are not dates, the heading names both
  values, and each field is described by a sentence of its own that names its own value and is not shown.
- **`/open` answers with 307 to the page when the archive has a page for the URL on the date.** Every other answer of
  `openByUrl()` is screen 3, with status 200: the form with what was typed, and the answer under it, which
  `answerText()` writes. Without a URL it is a 307 to `/`. For a date that is not a date, no request is sent. The
  answer `never` names the month that the archive starts in, so only that answer calls `coverage()` too.
- **The top bar has what each screen draws in it.** On `/`: "/" and "nav.no, December 2019 until today", the month of
  the oldest snapshot (`coverageCrumb()`). On `/search`: "/" and "Search", and the link "Open a page by URL and date",
  to `/`. On every other screen: the search field, a form with GET to `/search` with the one field `q`. The root layout
  chooses by `page.route.id`, and not by the data: `/open` has the coverage too, for `never`, and draws the search field.
- **A field for a date is a text field with the placeholder "dd.mm.yyyy", in one component, `DateField.svelte`.** It
  is drawn so, and `dateOf()` reads `27.11.2026`, `1.3.2020` and `2026-11-27`. A date from the URL is written in the
  field as `27.11.2026` (`fieldDate()`). `type="date"` in that one component changes every screen.
- **The field of the URL is a text field, with `inputmode="url"`.** A browser sends no `www.nav.no/aap` or `/aap` from
  the type `url`, which the mockup has, and `navUrlsOf()` reads both.
- **A box and the sorting apply when they are changed, and a text field with Enter.** With the script, a change sends
  the form with `requestSubmit()`. Without it, the "Search" button sends everything. No button for the filters is
  drawn, and Enter also fires the change of a text field, which would send twice. The form has
  `data-sveltekit-reset="false"`, so the focus stays on the control and the screen doesn't scroll. SvelteKit reads the
  option from every element above a link too, so `<form id="search">` has the search row only: every other control
  names it with `form="search"`, and the hits and the paging are outside it, where a link resets the focus. Seen in the
  browser on 2026-12-08 at 1440 and 768 pixels: a change of a box sent the form, the focus stayed on the box, and the
  screen didn't scroll. The paging followed Back and Forward.
- **The controls of screen 2 get the values of the URL after each navigation, from `valueAs()` and `checkedAs()` in
  `src/lib/ui/fieldSync.ts`.** Svelte sets `checked` or `value` only when the value it is given changes, and the user
  changes the control itself. After the last box of "The page today" was unticked, the search had no status, which is
  all three, and the box is given `checked` true as before: Svelte didn't set it, and the box stayed unticked while the
  URL meant all three. An attachment is made anew each time the data of the screen changes, and sets the control each
  time.
- **All three statuses are ticked when the URL has none.** No status and every status are the same search (step 2).
- **The four types that are drawn come first, and the others are behind "Show all types", the most used first.** That
  is "Product page", "Article", "Statistics" and "Office page", when the archive has them, so the list doesn't change
  with the archive. A type or a language that is ticked and that `filterValues()` doesn't return has a box too, with
  its value as its text. `filterChoices.ts` decides the boxes, so the order has a test.
- **The heading of the hits is `resultsHeading()`:** "38 pages have “arbeidsevne” in at least one version", with ",
  with these filters" when the search has a filter, and "The archive has 205 pages" without words. A count from 1000
  has a no-break space: "16 000 pages". A search text without a letter or a digit is no words for the search, so its
  name is "Search" (`searchLabel()`), in the breadcrumb and the browser tab.
- **A hit links to the version that its excerpt is from, by its time with the decimals.** The user then sees the words
  that were found. A time in whole seconds would open the newer of two entries from the same second, and the page
  answers the time with decimals with 307 to the URL of the entry.
- **"The word is in N of M versions" is written only when it is true.** N is `matchingVersions` and M is
  `today.number`, every snapshot of the page with its removals and redirects. With a period, a type, a language or a
  start of the URL, N counts the versions that have the words and pass the filter, so the sentence is "3 of the page's
  14 versions match the search". ", first on …" is written when N is more than 1.
- **The paging is "Hits 1–10 of 38", with "Previous" and "Next".** One hit on a page is "Hit 11 of 11". When the search
  has more than the 10 000 hits that OpenSearch returns, a line says so. There is no paging without hits.
- **Each filter, and each part that the mockups mark as a proposal, is in one place.** The parameter of a filter that
  is taken out is still read from a URL until its line in `searchOf()` is removed.

  | Part                                                        | Its place                                                                                                                                                                                  | To take it out, or to change it                                                                                                                                   |
  | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | "On the site between"                                       | `PeriodFilter.svelte`, on one line of `Filters.svelte`. Its way is `PERIOD_FILTER` in `periodFilter.ts`, which `hooks.server.ts` gives to `createArchive()`, and which the heading follows | Remove the line. For the other way, set the constant to `changed`: the search finds the versions that started in the period, and the heading is "Changed between" |
  | "The page today"                                            | `StatusFilter.svelte`, on one line of `Filters.svelte`                                                                                                                                     | Remove the line. The tag on each hit stays                                                                                                                        |
  | Type, language and URL (proposal)                           | `TypeFilter.svelte`, `LanguageFilter.svelte` and `UrlFilter.svelte`, each on one line of `Filters.svelte`                                                                                  | Remove the line. Without the first two, the call of `filterValues()` goes too                                                                                     |
  | "The word is in N of M versions" (proposal)                 | `matchCount()`, on one line of `HitList.svelte`                                                                                                                                            | Remove the line                                                                                                                                                   |
  | What the archive covers, and the old CMS archive (proposal) | `Coverage.svelte`, on one line of the start page, and `OLD_ARCHIVE_URL` in `links.ts`. `coverageCrumb()` in the top bar and the answer `never` have the month too                          | Remove the line, the text of the top bar, and the second sentence and the second link of `never`. `/` and `/open` then don't call `coverage()`                    |

- **Both filters of a period and of the status now are built as they are drawn.** The first session chose that on
  2026-12-08 by its rule, and the user has not chosen.
- **A sentence of screens 1, 2 and 3 that is put together from what the archive has is a function of
  `findWording.ts`,** as for the screens of a page. `test/findWording.test.ts` tests each one. About 25 of the texts are
  not in a mockup, and nobody has read them yet: section 3 of the plan of step 4 marks them as "not drawn".

## Exporting a PDF

Step 5 built the export of one version as a PDF: the button "Export as PDF" in the title row, the dialog of screen 7,
and a route that answers with the PDF. The viewer makes the document, and the PDF app, navno-cms-archive-pdf-generator,
makes the PDF of it (D6).

- **The PDF app in dev has not made a PDF for the viewer, so the step is not done.** It did not answer two tries from
  the developer's machine on 2026-12-08, each a timeout after 60 seconds, probably because the machine was not on
  naisdevice. No PDF was made, its text was not compared with the page, and the time of a PDF was not measured: the
  "done when" of the step, a PDF of /aap with the text of every section that can be opened, and the time of one PDF,
  is not met. The PDF/A field was not tried either: whether the PDF app accepts `stages` for PDF/A is not known.
- **`GET /export/<key>/<number>` answers with the PDF, `?pdfa=on` with a PDF/A.** The answer has `content-type:
  application/pdf`, `content-disposition: attachment; filename="<name>"` and `cache-control: no-store`: a PDF is made
  anew for each request, and the stylesheet of the archive can change between two. It has the number of the snapshot,
  and not its time: the time is for a lasting link, and the route reads one snapshot by its id, with no lookup from a
  time. The URL of the export is not shown to the user.
- **When it can't make the PDF, the route answers with one sentence as plain text.** 503 without `PDF_GENERATOR_URL`
  ("PDF export is not set up in this copy of the viewer."), 404 for a number that is not a version that is a page, 502
  when the PDF app answered with an error or could not be reached, and 504 when it gave no answer in 45 seconds
  (`PDF_TIMEOUT`). The reason of a 502 or a 504 is written to stderr. `error()` of SvelteKit would answer with a page
  or with JSON by the `accept` header, and the dialog shows the text of the answer as it is. Without the script, the
  browser shows the sentence as a page. 45 seconds, because the PDF app ends a conversion after 30 and queues all but
  two at a time: whether the queue counts is not known.
- **The document that is sent is the document of the screen, with every `<details>` open and a first line before
  `<main>`.** `pdfDocumentOf()` makes it with `renderDocument(…, { details: 'open' })`, so a section that can be opened
  is in the PDF. The first line, `<p class="export-line">`, has the title, the URL, the period the version was in force
  and its checksum, from `exportLine()`, and is styled by `EXPORT_CSS`. It is in the document, and not in a header of
  the PDF app, so it is in the tests of the HTML, styled by the stylesheet, and on the first page only.
- **The request to the PDF app is made by `createPdfMaker()` of the package,** with `PDF_GENERATOR_URL` as its URL.
  The `AGENTS.md` of the package has the request and its fields.
- **The name of the file is made from the path of the URL and the time of the version, in Norwegian time.** /aap from
  `2026-11-03T15:07:37.045Z` is `aap_2026-11-03_1607.pdf`. `pdfNameOf()` writes the path in lower case with `a`–`z`,
  the digits and `-`, with `æ` `ø` `å` as `ae` `o` `a`, keeps the last 60 characters of a long path, and names the
  front page `nav-no`. The title is not used: the mockup has `aap`, the path of /aap, and every page has a URL. The name
  is ASCII, so `content-disposition` needs no `filename*`.
- **The dialog is a URL, `?export=pdf`, with the other parameters kept.** The mockup draws "Export as PDF" and "Cancel"
  as links. The server writes the dialog with `open`, so it works without the script, and Back closes it. Only the
  layout component reads `export`, so opening the dialog runs no load function. It has "This version" only:
  "Several versions of this page" is screen 9, which is not in the first version.
- **With the script, the dialog is modal and fetches the PDF itself.** "Export PDF" fetches the route, says in a
  `role="status"` line that the PDF is being made, made, or what failed, and saves a 200 with a link with `download`.
  Escape, Close and Cancel open the URL without `export`, and the focus goes back to "Export as PDF". Without the
  script, the form asks for the PDF as a page, and the browser saves the file or shows the sentence.
- **The form has `data-sveltekit-reload`, and Close and Cancel have `data-sveltekit-reload="false"`.** Without the
  first, SvelteKit would navigate to the route of the PDF as to a page. SvelteKit reads `reload` from the `<form>` above
  a link too, as it reads `reset`: before the two links had `"false"`, Cancel reloaded the page (seen in the browser on
  2026-12-08).
- **The button is off for a removal or a redirect, and without `PDF_GENERATOR_URL`.** It is a `<span
  aria-disabled="true">` with a sentence that is not shown and says why, as screen 5 draws it off. The layout load
  returns `canExport`.
- **PDF/A is drawn as a proposal, and is built as drawn,** in two places that are easy to take out: the check box in
  `ExportDialog.svelte`, and `pdfa` of the route, which makes `pdfOf()` of the package send `PDFA_FIELDS`.
- **Not tried, as of 2026-12-08:** the real PDF app, the PDF/A field, and what the script of the dialog does after
  "Export PDF" in a browser, the fetch, the status line and the save: a browser that receives a file puts a save dialog
  in front of the user, and the route was asked with `curl` instead. `pnpm fake:pdf` answers with bytes that open in no
  PDF reader.

## Files

Step 6 built the preview and the download of a file that a version links to, in the Files tab.

- **`GET /file/<id>/<name>` answers with the bytes of a file, and `?download` always as a file to save.** The id is the
  id of the record, `<content id>:<fingerprint>` for an attachment and the URL for any other file, written with
  `segmentOf()`. The name in the path is not used: the answer has the name of the record. It is in the path for people
  to read, and for the name that a PDF viewer offers when it saves.
- **Only a PDF is shown, and every other file is sent to save, so a file of the archive never runs as a page of the
  viewer.** A file can be anything the site served, also an HTML page or an SVG with a script in it. A PDF of at most
  `MAX_PREVIEW_BYTES`, 25 MB, without `?download`, is sent inline as `application/pdf`, whatever `mediaType` the record
  has. Everything else is sent as `application/octet-stream` with `content-disposition: attachment`. Every answer has
  `content-security-policy: sandbox; default-src 'none'` and `x-content-type-options: nosniff`. Each of the three is
  enough on its own for an HTML or an SVG file. A name that is not printable ASCII is also written in `filename*`, as
  RFC 6266 has it (`contentDispositionOf()`). The 25 MB is not measured: the largest file of a real archive is not
  known.
- **The bytes are read by the name of the object in the record, and their SHA-256 is checked before they are sent.**
  The record has `object` since 2026-12-02, and `objectNameOf()` of the package makes the name from `sha256` and the
  ending for a record without it. The checksum proves that the bytes are the file, which is why `read()` returns bytes
  and not a stream.
- **A name of an object that is not in the form of `OBJECT_NAME` of the package is not read.** The store in a directory
  throws a `RangeError` for it, and so does the store of the bucket. The `AGENTS.md` of the package has the form of the
  name, and why.
- **When there are no bytes to send, the route answers with one sentence as plain text** (`FILE_TEXT`): 404 without a
  record, or without bytes under its object, 500 when the bytes have another SHA-256 than the record, 502 when the store
  can't be read, and 503 without `ARCHIVE_BUCKET`. The reason of a 500 or a 502 is written to stderr. In the preview
  frame, the browser shows the sentence.
- **`ARCHIVE_BUCKET` chooses the store.** `gs://<bucket>` reads Cloud Storage with a token from the metadata server of
  the pod (`createBucketFileStore()` of the package), any other value is a directory (`.local/bucket` in
  `.env.development`, where `pnpm seed` stores the bytes), and empty means that no file can be opened. On Nais the app
  reads the bucket as its own Google service account, and `gcp.permissions` in `.nais/config.yml` lets that account
  read the files: see "Nais".
- **A file is opened with `file=<id>` in the URL of the page.** It works without the script, and Back closes it. Only
  the components read `file`, so opening a file runs no load function. The opened row has the SHA-256, and a PDF has a
  preview in a frame in the side panel, 480 pixels high, and "Close". The links have `data-sveltekit-reset="false"`, as
  the tabs have. Without `ARCHIVE_BUCKET`, the rows have no links, and the tab says that files can't be opened. The
  preview is in the panel and not in a tab of its own, because the browser pane saved a PDF that was opened as the page
  of a tab: seen on 2026-12-08, and opening the URL of a file as a page made the pane show a save dialog. Seen the same
  day: a PDF in the frame of the tab, at 768 pixels.
- **Not tried:** the reader of the bucket against Cloud Storage and the metadata server, which is tested with a
  `fetch` that the test passes in; a download in a browser, whose headers were read with `curl`; and any browser other
  than the browser pane.

## Nais

Step 7 wrote the files that run the app on Nais, in dev. **The user deployed the app to dev on 2026-12-09, and what is
known of it there is what the user reported that day.** The app answered at its host and showed the archive. "Open a
historical page" found no page until `ARCHIVE_SITE_ORIGIN` was set. An export answered "the PDF service did not
answer": the viewer was not in `callers` of the PDF app. No file could be downloaded: the grant in `gcp.permissions`
was wrong, as its rule below has it. Nobody has reported on the probes, the memory, `ORIGIN` behind the ingress or
`autoInstrumentation`.

- **The `Dockerfile` copies only `build/`, and runs `node build`.** Its base image is the team's `node:26-slim`.
  `build/` is everything the app needs. `.dockerignore` leaves out the tests, the scripts and `.env*`.
- **The host is the one line that the user fills in:** `appOrigin` in `.nais/vars-dev.yml`. It is the ingress and
  `ORIGIN`, which has to be the same as the ingress for the link in Copy reference. The login is the one of the
  `ansatt.dev.nav.no` domain, and the app has none of its own. Whether that domain adds the login in dev was not
  checked.
- **In dev the viewer reads the test archive of the replay.** `ARCHIVE_INDEX_PREFIX` is `replay-test-` and
  `ARCHIVE_BUCKET` is `gs://navno-cms-archive-replay-test-dev`, the bucket of the same test archive: its indices list
  files whose bytes are only in that bucket. `ARCHIVE_SITE_ORIGIN` is `https://www.ekstern.dev.nav.no`, the origin of
  the URLs in that archive: the replay made them from `publicOrigin` in the ingester's `.nais/vars-dev.yml`.
  `.nais/config.yml` sets the variable only when the vars file has `archiveSiteOrigin`, and prod needs none.
  OpenSearch is `cms-archive-prototype` with `access: read`.
- **`gcp.permissions` lets the app read the files of every bucket in the team's project.** The grant is
  `roles/storage.objectViewer` on a resource of the kind `Project` that has no `name`. naiserator writes the reference
  of a grant as `projects/<team project>`, with the `name` after it when there is one (`formatExternalName()`). So the
  resource without a name is the team's project, and the name of a bucket gives `projects/<team project>/<bucket>`,
  which is no project. The role has `storage.objects.get`, which the read of a file needs.
  `roles/storage.bucketViewer` has only `storage.buckets.get` and `storage.buckets.list`. naiserator passes the role
  on as it is written, so it starts with `roles/`. On 2026-12-09 the spec had `name: navno-cms-archive-ingestion-dev`
  and `role: storage.bucketViewer`, and no file could be downloaded in dev. The spec as it is now comes from
  naiserator's source and Google's list of roles, and was not deployed when this was written. When the bucket refuses
  a read, the log of the pod has `The bucket <name> answered 403 for files/…`.
- **`PDF_GENERATOR_URL` is `http://navno-cms-archive-pdf-generator`,** with the PDF app in `accessPolicy.outbound`.
  The other half, the viewer in `callers` of the PDF app, is in the repository of the PDF app.
- **The probes are `/internal/alive` and `/internal/ready`.** One replica, and the ingester's resources: 50m of CPU and
  256 MiB requested, 512 MiB at most, which are not measured. A PDF passes through the viewer in memory.
- **The five workflows have the team's names, and the two that deploy to prod end in `.disabled`:**
  `deploy.prod.yml.disabled` and `base-image-refresh.yml.disabled`, as the ingester has them. Without it, the first
  push to main and every Sunday would try a deploy to prod that is not set up. `deploy.dev.yml` deploys to dev when it
  is started by hand. `pr-checks.yml` builds without pushing an image.
- **Checked on 2026-12-08 without a deploy:** the YAML parses, the variables of `.nais/config.yml` match `src/env.ts`
  both ways, and the app started from a copy of `build/` alone and answered `/internal/alive` and `/internal/ready`
  with 200.

## The measurement

`pnpm measure` calls each function that reads the archive, and prints each request of a call with what it returned,
what OpenSearch reports as `took`, and the time of the whole call. Each call is run once, and then five more times: a
line has the time of the first run, and the median of the five. A read of one document and `_mget` report no `took`,
and their lines have `-` for it. The end of this section has its output.

- **The real archive has about 16 000 pages, and nobody knows how many snapshots.** The sitemap of nav.no had 15 229
  pages on 2026-11-28. No run of the replay over every page has been done: /aap got 465 snapshots in one run of the
  replay in dev, and a page that the app has captured once has one. `pnpm measure --scale` therefore measures on a
  made-up archive of 17 000 pages, of which 16 000 are on the site now, 700 are removed and 300 redirect. It has
  58 578 snapshots. With `--long-every 30`, every 30th page has 300 versions, and it has 221 533.
- **The made-up archive has real texts, and the script knows the true answer of each search.** Every version of a
  made-up page has the title and the text of one version of the local archive: the versions of a real page have nearly
  the same text. The pages, their times and their statuses are made by rules, without a random number.
  `scripts/scaleArchive.ts` computes the pages that a filter has to find from those rules, and the script compares
  them with what `search()` returned.
- **What the two filters cost, on 2026-12-08.** OpenSearch 2.19.6 ran in a container with 512 MB of heap, on a laptop. A
  time is of the whole call of `search()`, with every request that it sends: the first run after the caches of the two
  indices were cleared, and then the median of five more. Each range is over four searches: a made-up word that 170
  pages have, `nav`, `er`, and the empty text.

  | The search                                              | Requests | With 58 578 snapshots             | With 221 533 snapshots            |
  | ------------------------------------------------------- | -------- | --------------------------------- | --------------------------------- |
  | Without a filter                                        | 3        | 10 to 60 ms, then 6 to 43 ms      | 46 to 92 ms, then 13 to 69 ms     |
  | "The page today", with the keys of 16 000 pages         | 4        | 87 to 110 ms, then 65 to 89 ms    | 129 to 158 ms, then 71 to 121 ms  |
  | "On the site between", with the ids of 17 000 snapshots | 4        | 114 to 150 ms, then 90 to 127 ms  | 162 to 199 ms, then 107 to 142 ms |
  | Both                                                    | 5        | 128 to 180 ms, then 119 to 145 ms | 179 to 295 ms, then 138 to 181 ms |

- **Every answer that was checked was the true one.** At both sizes, for each filter alone and for both: the 16 000 keys
  and the 17 000 ids of the first requests, the number of pages for the made-up word and for the empty text, and the
  keys of every page of hits for the made-up word. The pages of the empty text are 16 000 and more, and only their
  number is compared.
- **The way `changed` is fast, and finds something else.** It took 2 to 16 ms as the median. For the period from 1
  January to 30 June 2025 it found the 663 pages that have a version that started in the period, of the 16 068 pages
  that had a version on the site in it. With 221 533 snapshots it was 908 of 16 085.
- **The cost of the two filters is their two lists.** With 221 533 snapshots, the request for the 16 000 keys took 26 to
  41 ms as the median, and the request for the 17 000 ids 46 to 60 ms. The search with the lists in it has a body of 657
  kB to 1.4 MB, and took 32 to 85 ms. Nothing is kept between two searches: each one asks for the lists again.
- **With a field for the time a version was replaced, the period would need no ids.** The made-up index has that field,
  `until`, which the archive doesn't have. With it, the search of the period for the empty text took 37 and 40 ms at the
  two sizes, as one request. The whole call in the way `on-site`, with its four requests, took 127 and 142 ms.
- **The versions of the hits as inner hits cost several times more.** That is how the search was built first. On
  2026-12-07, with 221 533 snapshots and both filters, the four searches then took 761 to 1715 ms the first time, and
  662 to 1088 ms as the median. With the request for the versions they took 182 to 223 ms and 131 to 184 ms that day.
- **The other functions,** with 221 533 snapshots, as the median: `openByUrl()` took 18 ms with its four requests for a
  page with 300 versions, of which the list of the versions took 15. `coverage()` took 5 ms with its three requests, and
  `filterValues()` 1 ms.
- **Linked from, with 58 578 snapshots.** Since 2026-12-08 every version of every 8th made-up page links to the URL of
  page 0: 12 953 snapshots. `pagesLinkingBefore()` in `scripts/scaleArchive.ts` computes the pages that link at the end
  of 1 December 2026 from that rule: 1 999. In two runs on 2026-12-08, `linkedFrom()` returned those 1 999 pages, each
  with its version and the time of its first link, and the whole call took 50 and 53 ms the first time, and 32 and 33
  ms as the median. Its first request found 2 124 pages, and its second request had a body of 87 kB with their keys.
  It was not measured with 221 533 snapshots. On the local archive the whole call of `linkedFrom()` took 2 ms as the
  median for each of three dates, and so did `snapshotTitles()` and `pageWithUrl()`.
- **Storing the made-up archive** took 37 to 39 seconds and 0.4 GB of disk in OpenSearch for 58 578 snapshots, and 144
  seconds and 1.7 GB for 221 533. The script deletes the two indices when it is done, also when it fails. `--keep` leaves them,
  and the next run with the same numbers measures on them without storing them again.
- **Not measured:** more than one search at a time, an OpenSearch with more than one shard, the instance on Nais, and
  a made-up archive of another size than these two.

On 2026-12-08, after step 4, `pnpm measure` printed this. `pages()` was not in the script then:

```console
$ node --env-file=.env.development scripts/measure.ts
Measuring on the local archive at http://localhost:9200. Only requests that read are sent.

What                                     Req  Returned                   took ms       call ms  Exact
                                                                       1st   med    1st    med
page(/aap)                                 1  a page                     -     -     53      2
  GET pages _doc, 0 B                         a document                 -     -     29      1
title(/aap)                                1  a title                    1     0      4      2
  POST snapshots _search, 177 B               1 hits                     1     0      3      2
versions(/aap)                             1  39 versions                9     7     13      9
  POST snapshots _search, 248 B               39 hits                    9     7     11      9
snapshot(/aap, 39)                         1  a snapshot                 -     -      5      4
  GET snapshots _doc, 0 B                     a document                 -     -      4      3
stylesheet()                               1  13373 characters           -     -      2      1
  GET state _doc, 0 B                         a document                 -     -      1      1
search arbeidsevne, best                   3  21 pages, 10 hits          1     0     12      6
  POST snapshots _search, 452 B               10 hits                    1     0      3      2
  POST snapshots _search, 1.2 kB              10 pages                   0     0      2      2
  POST _mget, 2.5 kB                          10 of 20 found             -     -      2      2
search arbeidsevne, newest                 3  21 pages, 10 hits          1     1      7      7
  POST snapshots _search, 434 B               10 hits                    1     1      2      2
  POST snapshots _search, 1.2 kB              10 pages                   0     0      2      1
  POST _mget, 2.5 kB                          10 of 20 found             -     -      2      2
search arbeidsevne, oldest                 3  21 pages, 10 hits          1     1      6      6
  POST snapshots _search, 433 B               10 hits                    1     1      2      2
  POST snapshots _search, 1.2 kB              10 pages                   0     0      1      1
  POST _mget, 2.5 kB                          10 of 20 found             -     -      2      2
search "10–14"                             3  1 pages, 1 hits            1     0      6      4
  POST snapshots _search, 410 B               1 hits                     1     0      2      1
  POST snapshots _search, 758 B               1 pages                    0     0      1      1
  POST _mget, 270 B                           2 of 2 found               -     -      1      1
search nav                                 3  61 pages, 10 hits          1     1      7      6
  POST snapshots _search, 444 B               10 hits                    1     1      2      2
  POST snapshots _search, 1.1 kB              10 pages                   0     0      2      1
  POST _mget, 2.5 kB                          10 of 20 found             -     -      2      2
search er                                  3  117 pages, 10 hits         1     1      7      6
  POST snapshots _search, 443 B               10 hits                    1     1      2      2
  POST snapshots _search, 1.1 kB              10 pages                   0     0      1      1
  POST _mget, 2.5 kB                          12 of 20 found             -     -      2      2
search "nedsatt arbeidsevne"               3  20 pages, 10 hits          1     0      6      6
  POST snapshots _search, 422 B               10 hits                    1     0      2      2
  POST snapshots _search, 1.1 kB              10 pages                   0     0      1      1
  POST _mget, 2.5 kB                          10 of 20 found             -     -      2      2
search (empty)                             3  205 pages, 10 hits         1     1      6      6
  POST snapshots _search, 331 B               10 hits                    1     1      2      2
  POST snapshots _search, 1.0 kB              10 pages                   0     0      1      1
  POST _mget, 2.5 kB                          10 of 20 found             -     -      2      2
search arbeidsevne, page 2                 3  21 pages, 10 hits          1     1      6      6
  POST snapshots _search, 453 B               10 hits                    1     1      2      2
  POST snapshots _search, 1.2 kB              10 pages                   0     0      1      1
  POST _mget, 2.5 kB                          10 of 20 found             -     -      2      2
search arbeidsevne, on the site now        4  21 pages, 10 hits          1     1      8      7
  POST pages _search, 128 B                   203 keys                   0     0      1      1
  POST snapshots _search, 8.8 kB              10 hits                    1     1      2      2
  POST snapshots _search, 1.2 kB              10 pages                   0     0      1      1
  POST _mget, 2.5 kB                          10 of 20 found             -     -      2      2
search arbeidsevne, gone or redirect       2  0 pages, 0 hits            0     0      2      2
  POST pages _search, 139 B                   2 keys                     0     0      1      1
  POST snapshots _search, 556 B                                          0     0      1      1
search arbeidsevne, 10–20 Nov, on-site     4  2 pages, 2 hits            0     0      6      5
  POST snapshots _search, 204 B               5 ids                      0     0      1      1
  POST snapshots _search, 860 B               2 hits                     0     0      2      1
  POST snapshots _search, 1.1 kB              2 pages                    0     0      1      1
  POST _mget, 529 B                           3 of 4 found               -     -      1      1
search arbeidsevne, 10–20 Nov, changed     1  0 pages, 0 hits            0     0      1      1
  POST snapshots _search, 544 B                                          0     0      1      1
search (empty), now, 10–20 Nov             5  3 pages, 3 hits            0     0      9      6
  POST pages _search, 128 B                   203 keys                   0     0      2      1
  POST snapshots _search, 204 B               5 ids                      0     0      3      1
  POST snapshots _search, 9.1 kB              3 hits                     0     0      3      2
  POST snapshots _search, 1.1 kB              3 pages                    0     0      1      1
  POST _mget, 788 B                           4 of 6 found               -     -      1      1
filterValues()                             1  9 types, 3 langs           0     0      2      1
  POST snapshots _search, 147 B                                          0     0      1      1
openByUrl(www.nav.no/aap)                  4  page                       9     7     14     10
  POST snapshots _search, 142 B               1 keys                     0     0      1      1
  POST pages _search, 152 B                   1 hits                     0     0      1      1
  GET pages _doc, 0 B                         a document                 -     -      1      1
  POST snapshots _search, 248 B               39 hits                    9     7     10      9
openByUrl(www.nav.no/aap, 2020-03-01)      4  before-first               8     7     14     10
  POST snapshots _search, 142 B               1 keys                     0     0      3      1
  POST pages _search, 152 B                   1 hits                     0     0      3      1
  GET pages _doc, 0 B                         a document                 -     -      3      2
  POST snapshots _search, 248 B               39 hits                    8     7     10      9
coverage()                                 3  2019-12-01, 2026-12-05     1     1      7      5
  POST snapshots _search, 83 B                                           0     0      2      2
  POST pages _search, 177 B                   101 hits                   1     1      3      2
  POST pages _search, 16 kB                   checks of 100 URLs         0     0      2      2
linkedFrom(/aap, 2026-12-06)               2  1 pages                    0     0      3      2
  POST snapshots _search, 547 B               3 pages                    0     0      1      1
  POST snapshots _search, 346 B               3 pages                    0     0      1      1
linkedFrom(/aap, 2024-01-01)               2  1 pages                    0     0      2      2
  POST snapshots _search, 547 B               2 pages                    0     0      1      1
  POST snapshots _search, 304 B               2 pages                    0     0      1      1
linkedFrom(/aap, 2022-06-01)               2  1 pages                    0     0      2      2
  POST snapshots _search, 547 B               1 pages                    0     0      1      1
  POST snapshots _search, 262 B               1 pages                    0     0      1      1
snapshotTitles(2 snapshots)                1  2 titles                   0     0      2      2
  POST snapshots _search, 169 B               2 hits                     0     0      2      1
pageWithUrl(/aap, 2025-02-03)              1  a key                      0     0      1      1
  POST snapshots _search, 214 B               1 hits                     0     0      1      1

Every one of the 28 calls was answered. The times are in milliseconds: "took" is the sum of what OpenSearch reports, and
  "call" is the whole call, with sending and reading. A read of one document and `_mget` report no time: a call that
  sends only such requests has "-" as its took, and the took of a search leaves out its `_mget`.
```

`pnpm measure --scale` and `pnpm measure --scale --long-every 30` printed these lines on 2026-12-08, before and after
the lines of each request. The run with `--long-every 30` was before step 3, when the script didn't measure Linked from,
and it was not run again:

```console
$ node --env-file=.env.development scripts/measure.ts --scale
The made-up archive: 17000 pages, every 800th with 300 versions.
  16000 are on the site now, 700 are removed and 300 redirect. 22 have 300 versions.
  58578 snapshots. 170 pages have skalagruppe7.
  From 2025-01-01 to 2025-06-30, 951 versions on 663 pages started, and 16068 pages had a version on the site.
  12953 snapshots link to page 0. At the end of 2026-12-01, 1999 other pages link to it.
Storing the made-up archive in viewer-scale-ingestion-pages-v1 and viewer-scale-ingestion-snapshots-v1.
  5000 of 17000 pages sent
  10000 of 17000 pages sent
  15000 of 17000 pages sent
Stored 17000 pages and 58578 snapshots in 37.0 seconds: 92 requests with 454.5 MB.
  viewer-scale-ingestion-pages-v1: 17000 documents, 2.6 MB on disk
  viewer-scale-ingestion-snapshots-v1: 58578 documents, 390.8 MB on disk
…
The two filters at this size:
The search with the keys of the 16000 pages that are on the site now was answered in every case. The whole call took for
  skalagruppe7, on the site now: 91 ms the first time, 56 ms as the median; for the empty text, on the site now: 105 ms
  the first time, 92 ms as the median.
  It returned the true number of pages, the keys of its first request, and the keys of every page of hits for
    skalagruppe7 in every case.
The way on-site, with the ids of the 17000 newest snapshots at the start was answered in every case. The whole call took
  for skalagruppe7, on-site: 130 ms the first time, 91 ms as the median; for the empty text, on-site: 147 ms the first
  time, 125 ms as the median.
  It returned the true number of pages, the ids of its first request, and the keys of every page of hits for
    skalagruppe7 in every case.
Both at once, with the keys and the ids was answered in every case. The whole call took for skalagruppe7, now, on-site:
  136 ms the first time, 108 ms as the median; for the empty text, now, on-site: 161 ms the first time, 139 ms as the
  median.
  It returned the true number of pages, the keys and the ids of its first two requests, and the keys of every page of
    hits for skalagruppe7 in every case.
"Changed between" found 663 pages for the empty text in the period, 15405 fewer than the way on-site. For what it asks,
  it returned the true number of pages for both searches, and the true keys on every page of hits for skalagruppe7.
With a field `until` the search of the same period needs no request for the ids, and found the true number of pages for
  both. The search request took 4 ms as the median for skalagruppe7, and 37 ms for the empty text. The whole call in the
  way on-site, which also asks for the ids, for the versions that match on the pages of the hits, and for those pages,
  took 91 ms and 125 ms.
Every page of hits for skalagruppe7 under skala/7/ had the true keys, each once.
Linked from returned 1999 pages for page 0, and the rules give 1999: the true pages, each with its version and the time
  of its first link. The whole call took 50 ms the first time, and 32 ms as the median.
Deleted the two indices that start with viewer-scale-.
```

```console
$ node --env-file=.env.development scripts/measure.ts --scale --long-every 30
The made-up archive: 17000 pages, every 30th with 300 versions.
  16000 are on the site now, 700 are removed and 300 redirect. 567 have 300 versions.
  221533 snapshots. 170 pages have skalagruppe7.
  From 2025-01-01 to 2025-06-30, 7521 versions on 908 pages started, and 16085 pages had a version on the site.
Storing the made-up archive in viewer-scale-ingestion-pages-v1 and viewer-scale-ingestion-snapshots-v1.
  5000 of 17000 pages sent
  10000 of 17000 pages sent
  15000 of 17000 pages sent
Stored 17000 pages and 221533 snapshots in 144.0 seconds: 394 requests with 1966.3 MB.
  viewer-scale-ingestion-pages-v1: 17000 documents, 1.2 MB on disk
  viewer-scale-ingestion-snapshots-v1: 221533 documents, 1716.3 MB on disk
…
The two filters at this size:
The search with the keys of the 16000 pages that are on the site now was answered in every case. The whole call took for
  skalagruppe7, on the site now: 158 ms the first time, 71 ms as the median; for the empty text, on the site now: 154 ms
  the first time, 121 ms as the median.
  It returned the true number of pages, the keys of its first request, and the keys of every page of hits for
    skalagruppe7 in every case.
The way on-site, with the ids of the 17000 newest snapshots at the start was answered in every case. The whole call took
  for skalagruppe7, on-site: 162 ms the first time, 107 ms as the median; for the empty text, on-site: 199 ms the first
  time, 142 ms as the median.
  It returned the true number of pages, the ids of its first request, and the keys of every page of hits for
    skalagruppe7 in every case.
Both at once, with the keys and the ids was answered in every case. The whole call took for skalagruppe7, now, on-site:
  179 ms the first time, 138 ms as the median; for the empty text, now, on-site: 295 ms the first time, 181 ms as the
  median.
  It returned the true number of pages, the keys and the ids of its first two requests, and the keys of every page of
    hits for skalagruppe7 in every case.
"Changed between" found 908 pages for the empty text in the period, 15177 fewer than the way on-site. For what it asks,
  it returned the true number of pages for both searches, and the true keys on every page of hits for skalagruppe7.
With a field `until` the search of the same period needs no request for the ids, and found the true number of pages for
  both. The search request took 4 ms as the median for skalagruppe7, and 40 ms for the empty text. The whole call in the
  way on-site, which also asks for the ids, for the versions that match on the pages of the hits, and for those pages,
  took 107 ms and 142 ms.
Every page of hits for skalagruppe7 under skala/7/ had the true keys, each once.
Deleted the two indices that start with viewer-scale-.
```

## SvelteKit 3

The app is on SvelteKit 3 (D14). Most of what is written about SvelteKit is about version 2, and the team has no other
app on Svelte. This is what differs in this repository:

- **There is no `svelte.config.js`.** The settings are options of the Vite plugin, in `vite.config.ts`.
- **There is no `$lib`.** An import starts with `#lib/` and ends with the extension of the file:
  `import { neighboursOf } from '#lib/history.ts'`. `imports` in `package.json` defines `#lib/*`. Node reads the same
  setting, so a test imports with the same path, without Vite.
- **The state of a page is in `$app/state`**, as `page` and `navigating`. Only the route components import it.
- **The environment variables are defined in `src/env.ts`**, with `defineEnvVars()`, and imported from
  `$app/env/private`. SvelteKit checks them when the app starts: without them, `node build` exits with the error
  `env_invalid`. It checks them when the app is built too, and the machine that builds has none of them. `whenRunning()`
  in `src/env.ts` therefore checks a variable only when the app runs.
- **The type of `handle` is `Handle` from `@sveltejs/kit/hooks`.**
- **adapter-node makes `build/`.** `node build` listens on the port in `PORT`, or on 3000, and stops when it gets
  SIGTERM. `build/handler.js` is the request handler of the app without the server, which `test/app/` starts on a port
  of its own.
- **One link option, `data-sveltekit-reset`, takes the place of `data-sveltekit-keepfocus` and
  `data-sveltekit-noscroll`.** With `"false"`, a navigation keeps the focus and the scroll position. "Reading a page"
  and "Finding a page" have where the app uses it. In `pnpm dev`, SvelteKit warns about an element with one of the two
  old options.
- **SvelteKit reads `data-sveltekit-reload` from every element above a link too.** A link inside a form with
  `data-sveltekit-reload` reloads the page unless it has `data-sveltekit-reload="false"` itself: Cancel of the dialog
  of the export did, until 2026-12-08.

## Names and comments

The rules are the ones of the ingester:

- A name says what the thing is or does: `shownEntry`, not `current`; `startOfNextDay`, not `boundary`.
- Every export has a JSDoc comment. Its first sentence says what the export does, in plain words and with the ordinary
  technical term. A function also gets an `@example` with concrete input and output.
- An internal function that isn't trivial gets the same, as a `//` comment.
- An example has to be true. Run it against the code before writing it down.
- No metaphors: an element doesn't "hold", a link doesn't "land", a page doesn't "say". Write "URL", not "address", and
  "removed", not "gone".
- A comment that explains why sits next to the line it explains.
- A text that the user reads is plain too: "The archive has no version 99 of this page."
- README.md describes the app as it is, and has no history. What was built, measured or tried, and when, is written in
  AGENTS.md, and not in the README. The README has a command or a block of output only as it is today, without a date.

## What the viewer assumes about the archive

The viewer depends on what the ingester stores. Most of what it depends on is in the code of the package, and the
`AGENTS.md` of the package lists it, under "What the package assumes about the archive". The viewer's own code assumes
two more things. A change in navno-cms-archive-ingestion to one of them can break it:

- **An open `<details>` is written as `<details open="">`.** `setDetails()` in `renderDocument.ts` relies on it.
- **The title of a page ends with ` - nav.no`.** `pageNameOf()` leaves that out.

## The archive on the developer's machine

The app is built against a real OpenSearch on the developer's machine, in a container. [README.md](README.md) has the
commands that start it.

- **It is OpenSearch 2.19.6, without the security plugin.** Any username and password are accepted, and
  `.env.development` has placeholders for them. The version of `cms-archive-prototype`, the instance on Nais, was not
  known on 2026-12-06. Version 2 was chosen because the search of the team runs it: its instance has
  `opensearch_version: "2"` (`.nais/opensearch.yaml` in navno-search-admin-api), and a workflow of navno-search-api
  starts this image.
- **`pnpm seed` fills it through the ingester's own sink**, `createOpenSearchSink()`, so the indices and the documents
  are the ones that the real archive has. The bytes of files and of pages as they were served are stored in
  `.local/bucket/`, in place of the bucket. The script stores five sample pages, and then captures pages from
  www.nav.no:
  - /aap, with 39 snapshots. The history is made by changing the text of one fixture page of the ingester, so it is
    not a real history. 17 of the snapshots are edits, and 22 are changes to shared content.
  - A statistics article from 2019 that links to six files. Five have a record. Since 2026-12-08 the two PDFs are
    real PDFs of one page with one line of text, so that a PDF viewer shows them, and the three others have a line of
    text in place of their bytes. The fifth is not an attachment in the CMS, and its URL is longer than an id in
    OpenSearch can be. The archive doesn't have the sixth.
  - A statistics table that was removed, and that the app then found on the site again. Its last snapshot links to
    /aap.
  - Two copies of the fixture page of the table under other content ids, titles and URLs, each with a paragraph that
    links to /aap, so that a redirect and a page that is removed now can be opened, and /aap has pages that link to it.
    `7b9d2c41-5e6f-4a0b-8c3d-9e1f2a3b4c5d:no` has a version from 2 February 2023 and a redirect to /aap from 3
    February 2025. `3f0a6f6e-8c1d-4a53-9b7e-2d5c1e0f4a10:no` has versions from 8 March and 1 April 2022, and a removal
    from 1 September 2022. /aap then has a page that links to it on three dates: the table on 6 December 2026, the
    page that redirects now on 1 January 2024, and the page that is removed now on 1 June 2022.
  - 200 pages as www.nav.no serves them now, picked evenly from the sitemap, with 250 ms between them. `--pages` sets
    the number, and `--pages 0` makes no request to www.nav.no. Each has one version. Their files are not stored.
- **`pnpm seed`, `pnpm test:app:opensearch` and `pnpm measure --scale` run only against an OpenSearch on this
  machine.** The seed deletes the four indices of the archive before it fills them. The tests make and delete indices
  whose names start with `viewer-test-`, and the measurement makes and deletes two whose names start with
  `viewer-scale-`. Each of them throws when the host in `OPEN_SEARCH_URI` is not `localhost`, `127.0.0.1` or `[::1]`.
- **Each test file against OpenSearch has a prefix of its own**, such as `viewer-test-app-search-`. `node --test` runs
  the files at the same time, and two files with one prefix would delete each other's indices. An index is deleted by
  its whole name, and never with a `*`: `viewer-test-`, the prefix of the tests of the reader in the package, is the
  start of `viewer-test-app-search-`. A test index gets the mapping that the archive in the same OpenSearch has, so
  `pnpm seed` has to have run first.
- **What `pnpm seed` printed on 2026-12-08, after step 6.** The pages that it names change with the sitemap:

  ```console
  $ node --env-file=.env.development scripts/seed.ts
  OpenSearch has made the four indices of the archive.
  Stored the three sample pages: /aap with 39 snapshots, an article with six files, and a table.
  Stored two more that link to /aap: 7b9d2c41-5e6f-4a0b-8c3d-9e1f2a3b4c5d:no, which redirects, and 3f0a6f6e-8c1d-4a53-9b7e-2d5c1e0f4a10:no, which is removed.
  15184 pages are in the sitemap. Capturing 200 of them.
  25/200 /no/nav-og-samfunn/statistikk/familie-statistikk/tabeller/menn-som-mottok-fodselspenger-i-lopet-av-aret-fordelt-pa-dager.1996-2005.antall: stored
  50/200 /no/nav-og-samfunn/statistikk/sykefravar-statistikk/tabeller/pabegynte-sykefravaerstilfeller-legemeldt-1-kv-2002-2011.varighet.antall: stored
  75/200 /no/nav-og-samfunn/statistikk/familie-statistikk/relatert-informasjon/arkiv-barnetrygd-pr.31.mars-2006-2015: stored
  100/200 /no/nav-og-samfunn/statistikk/aap-nedsatt-arbeidsevne-og-uforetrygd-statistikk/tabeller/nye-mottakere-av-uforepensjon-etter-uforegrad-og-fylke.1.kvartal-3.kvartal-2004-2013.antall: stored
  125/200 /no/nav-og-samfunn/kunnskap/forskningsrapporter-og-evalueringer-finansiert-av-nav/sykefravaer-og-arbeidsmiljo-rapportarkiv2/fra-fravaer-til-naervaer: stored
  150/200 /start/ettersend-soknad-sykepenger: stored
  175/200 /no/lokalt/vestfold-og-telemark/pressemeldinger/utenforskapet-reduseres-men-bare-litt: stored
  200/200 /start/soknad-tilleggstonader-stotte-til-reise-til-samling/nn: stored
  Captured from https://www.nav.no: {"stored":199,"unchanged":0,"skipped":1,"failed":0,"filesStored":0,"filesMissing":0}
  ingestion-pages-v1: 204 documents
  ingestion-snapshots-v1: 248 documents
  ingestion-files-v1: 5 documents
  ingestion-state-v1: 1 documents
  ```

- **Colima and the container.** With Docker, the same options as in the README go to `docker run`, which was not tried.
  On 2026-12-06 OpenSearch answered about ten seconds after `colima start`, with its data. The image of the Linux
  machine is 426 MB, and the image of OpenSearch 2.19.6 is 757 MB.
- **The data is in the container.** It is still there after the container, or Colima, is stopped and started again
  (tried on 2026-12-06). When the container is removed, `pnpm seed` makes the archive again.
- **This was the first real OpenSearch that got the index definitions of the ingester.** On 2026-12-06 it made the four
  indices as `openSearchSink.ts` defines them, with the three things that were added for the viewer on 2026-12-04, and
  the sink stored 243 snapshots through them without an error. The analyzer `norwegian` gave what the `AGENTS.md` of
  the ingester has from the documentation: `dagpenger`, `dagpengene`, `dagpengar` and `dagpengane` are all indexed as
  `dagpeng`, `bok` and `bøker` are not indexed as the same, `lov`, `loven`, `lover` and `love` all are, and `er` and
  `ved` are left out.

## Not implemented

The seven steps of the first version are built. Each of these is left out of them, or waits for the user:

- **"See those versions" on a hit.** The mockup has the link, to screen 4, and screen 4 draws nothing that marks the
  versions with the word. It would take a function of the reader, the search with a filter on one key and without
  `collapse`, and a mark on those entries in the history.
- **The text of the search in the field of the top bar** of a page that was opened from a hit. It is drawn empty.
- **A test of what the script of screen 2 does:** that a box sends the form, that the focus stays, and Back and
  Forward. They were checked by hand on 2026-12-08. The screens with the script switched off were not tried in a
  browser: the forms were sent with curl instead.
- **The old CMS archive in dev.** `OLD_ARCHIVE_URL` is the one in prod.
- **A heading that names the filters** that ", with these filters" stands for. Nobody has answered whether it should.
- **The status of a page now, in the answer `other-url`.** "After that it is at …" is also written for a page that was
  removed after the date: the answer of `openByUrl()` doesn't have the status of the page now.
- **The limits of the search, of Linked from and of the list of versions.** The `AGENTS.md` of the package lists them,
  under "Not implemented".
- **A search in the text of files, in headings only, or by the name of a file.** The archive doesn't index them (D8).
- **A PDF from the PDF app.** The export is built against a fake, and the PDF app in dev made no PDF for it ("Exporting
  a PDF").
- **"Several versions of this page" in the dialog, and the export of many** (screens 8 to 11, D13). `exportPdf()` is
  the function that such an export calls for each version.
- **A header or a footer on each page of a PDF,** such as page numbers. Not tried in the PDF app.
- **The PDF app as a container on the developer's machine.** Its image is not downloaded, so a check by hand uses
  `pnpm fake:pdf`.
- **A preview of anything but a PDF.** Each kind more needs a rule of its own for what is safe to show.
- **The pages as they were served** (`pages/<sha256>.html.gz` in the bucket), **the text of a file**, a link from a
  file that the archive doesn't have to nav.no today, where it can be another file, and `range` requests for a file.
- **"Show every page that has linked here at any time".** The mockup has the link, and not the list that it opens. It
  would be the first request of Linked from without the date.
- **The page that a redirect goes to, when that page moved to the URL without a change to its content.** It has no
  snapshot with the URL, so `pageWithUrl()` doesn't find it. A slash at the end of the URL is not handled either.
- **"Your account".** The mockups draw it in the top bar. The login is the ingress's, and no step has an account.
- **The app on Nais.** The files are written and nothing is deployed ("Nais"). There is no `vars-prod.yml`, and the two
  workflows that deploy to prod end in `.disabled`.
- **Metrics, a log, and a count of exports.** The app has no `/internal/metrics` and no logger. The routes of the
  export and of a file write the reason of a failure to stderr, and SvelteKit writes an error that a load function
  throws to stderr. `@navikt/navno-logger` has not been tried inside the build of SvelteKit.
- **An answer to a link to today's viewer**, `/xp/<content id>/<layer>/<version id>`. Nobody knows whether such links
  are in use (D10). `version.id` is indexed for it.
- **A layout for a narrow screen.** At 768 pixels the three panels are under each other, and the screen doesn't
  scroll sideways. Nothing narrower was looked at.
- **Labels in Norwegian** (D12).
- **A test of a component in a browser.** `test/app/` reads the HTML that the server sends. What the script does in the
  browser was checked by hand: see "Tests".
- **Labels for the types of content that the mockups don't name.** They have the name of the type in the CMS until
  someone writes labels in `labels.ts`.

## Tests

- The tests are in `test/`, not next to the source files. `pnpm test` makes no requests.
- `test/sampleArchive.ts` has the documents of a small archive of nine pages, written by hand in the form that the sink
  stores: /aap with 39 snapshots, the article with six files, the table that was removed and found again, a page that
  is removed now, a page in nynorsk that redirects now, the page in nynorsk that it redirects to, which only the
  ingester has stored, a page that moved to another URL, a page that links to its old URL with a break, and a page
  whose first entry is a removal and whose newest entry is a redirect to its own URL. Five of them link to /aap at some
  time, each in another way. The comment at the top of the file lists them. The form was compared with what the sink
  stored in OpenSearch on 2026-12-06. `scripts/seed.ts` makes the history of /aap from the same function,
  `aapHistory()`. A test compares a list of pages with `Object.values(KEYS)`, and not with a number.
- `test/fakeOpenSearch.ts` has a `fetch` that answers from such documents, as OpenSearch does. It knows the two kinds
  of request that the reader sends, a document by its id and a search. A search can have the queries `term`, `terms`,
  `prefix`, `range` with `lt`, `ids` and `bool`, one field to sort by, and an aggregation by `terms` with `max` and `min`
  in it. It throws for anything else. It knows which fields the ingester indexes: a search
  by a field that is not indexed finds nothing, and it throws for a sort on such a field and for the doc values of a
  text field, which OpenSearch answers 400 for. A test that searches by a new field therefore fails until the field is
  in the list at the top of that file, which is the time to check that the ingester indexes it.
- `test/routes.test.ts` calls the load functions and the endpoints with an event of its own. It runs without Vite. It
  doesn't test what SvelteKit does around them: when it runs a load function, and what it shows for an error.
- **`test/app/pages.test.ts` tests the HTML that the server sends.** `node --test` can't compile a component, so it
  starts the built app: it serves the fake OpenSearch with the sample archive on a port of its own, sets
  `OPEN_SEARCH_URI` and `ORIGIN`, imports `build/handler.js`, and puts it behind a server of Node on another port. The
  app listens before it is imported, because the built app reads `ORIGIN` when it is imported. A test then asks for a
  URL and reads the texts and the links in the answer: each of the four kinds of page of the plan, the answers to a
  time, a number and what is not a time, the one `<main>` of five screens of a page, the links with
  `data-sveltekit-reset`, the breadcrumb and `search` in every link that keeps it, the field of the top bar, and more.
  `pnpm test:app` runs it after `vite build`. What the script does in the browser is not tested there: that the
  reference is copied, that Escape closes the box, that a year opens, and that a link keeps the focus and the scroll
  position.
- **The HTML of screens 1, 2 and 3 is tested from the built app against the real OpenSearch.** The fake finds no words,
  and it doesn't answer `coverage()` either (`track_total_hits`, `search_after` and a sort on two fields), so `/` is not
  in `test/app/pages.test.ts`. `test/app/opensearch/search.test.ts` and `open.test.ts` each store an archive of the
  tests of step 2 under a prefix of their own (`viewer-test-app-search-` and `viewer-test-app-open-`), start the built
  app with `startApp.ts`, which sets `ARCHIVE_INDEX_PREFIX` before the app is imported, and delete the indices when they
  are done. A reader with the same prefix gives a test what the screen has to show: the keys in the links of the hits
  are compared with what `search()` returns for each filter and each sorting, and an answer of `/open` with
  `answerText()` of what `openByUrl()` returns. `pnpm test:app:opensearch` runs them after `vite build`, and `pnpm seed`
  has to have run first. The answers `other-url` are tested only there: the local archive has no page that has moved.
  `test/app/opensearch/filters.test.ts` stores an archive of its own (`viewer-test-app-filters-`): pages with only other
  types than the four that the mockup draws, and more pages than the pages of hits can show.
  `test/app/opensearch/siteOrigin.test.ts` stores two pages with URLs on `https://www.ekstern.dev.nav.no`
  (`viewer-test-app-origin-`), and starts the app with that origin as `ARCHIVE_SITE_ORIGIN`: `startApp()` takes it as
  `siteOrigin`.
- **The export and the files are tested with fakes, without a request.** `test/fakePdfApp.ts` answers as the README of
  the PDF app says the PDF app does, and records what it was sent: a PDF, a status with a text, no answer until the
  request is aborted, or a rejection as when nothing listens. No real answer of the PDF app has been seen.
  `test/exportPdf.test.ts` and `pdfName.test.ts` test the PDF of a version and its name. `test/fileStore.test.ts`,
  `fileAnswer.test.ts` and `files.test.ts` test the stores of the viewer, the answer of a file with its headers, and
  `canPreview()`. The request to the PDF app and the store of the bucket are tested in the package.
  `test/document.test.ts` runs `check()` of `@itsy/html/check` on the document of a PDF: it finds something only in the
  development build, which `pnpm test` selects with `--conditions=development`. `test/env.test.ts` tests what the
  schemas of `src/env.ts` make of the variables that are not required. `test/routes.test.ts` tests the two routes with
  and without `locals.pdf` and `locals.files`, and `test/app/pages.test.ts` the button, the dialog, the Files tab and
  the two routes in the built app, which it starts with the fake of the PDF app on a port of its own and a directory of
  bytes that it writes as `ARCHIVE_BUCKET`, and again without each of the two settings.
- **The sentences, the labels and the history are tested without a browser.** `test/wording.test.ts` has a test for
  each function of `wording.ts`, with entries that `entriesOf()` makes from lists of versions that are written in the
  test. `test/findWording.test.ts` does the same for `findWording.ts`, with hits and answers that are written in the
  test. `test/labels.test.ts` tests `labels.ts`, `test/filterChoices.test.ts` the boxes of the filters, and
  `test/history.test.ts` the history, the times and the URLs.
- **The URL of a search and the three load functions of screens 1 to 3 are tested without OpenSearch.**
  `test/searchUrl.test.ts` tests each row of the table of `searchUrl.ts` both ways, and that a query string from
  `queryStringOf()` is the same when it is read and written again. `test/findRoutes.test.ts` calls the load functions
  of `/`, `/search` and `/open` with a reader that records each call and returns what the test gave it: each redirect,
  the calls before it, and no `search()` for a date that is not a date.
- **What the search finds, and the requests of the reader, are tested in the package.** Its `AGENTS.md` has the tests.
  `test/opensearch/` here has only what `test/app/opensearch/` uses, and the package has the same three files:
  `searchArchive.ts` has the pages of the tests of the search, `urlArchive.ts` the pages of the tests of
  `openByUrl()`, and `setUp.ts` stores such documents in indices with a prefix, and deletes them.
  `test/sampleArchive.ts` exports the functions that make a document in the form of the sink, `pageSnapshot()`,
  `otherSnapshot()`, `pageDocument()` and `documentsOf()`.
- **`pnpm measure --scale` checks the answers of the two filters at the size of the real archive.** Its made-up archive
  is made by rules, without a random number, so `scripts/scaleArchive.ts` computes the true pages of each search from
  the rules, and the script compares them with what `search()` returned. "The measurement" has what it found.
- svelte-check checks the types of the tests and of the components, as part of `pnpm lint`. oxlint checks the script
  of a component: a `console.log` in one is reported.
- **What the script of a component does has no test, and `src/hooks.server.ts` and `src/env.ts` have none of their
  own.** `node --test` can't compile a component, and the two files import from SvelteKit. `test/app/` reads only the
  HTML that the built app sends, and the built app runs the two files. On 2026-12-08 the screens of step 3 were checked
  in the browser pane against the local archive after `pnpm seed`, at 1440 and at 768 pixels: a click on an entry
  fetched the data of the entry and the document for the frame from the app, each once, and Enter twice on Older opened
  two older versions with `scrollY` as it was. The clipboard could not be tried there: the browser pane refuses it to a
  page. The screens of step 4 were checked the same day, at 1440 and 768 pixels: what is seen is in "Finding a page"
  and "Reading a page". Not tried in a browser: the screens with the script switched off, where the forms were sent
  with curl instead, and the answers `other-url`, which the local archive has no page for. The dialog of the export and
  the Files tab of steps 5 and 6 were opened in the browser pane the same day: what is seen, and what was asked with
  `curl` because a browser that receives a file shows the user a save dialog, is in "Exporting a PDF" and "Files". The
  checks before step 3 follow. They were checked by hand on 2026-12-06. In the browser pane, against the OpenSearch on
  this machine: the start page; /aap with its 39 versions by year; a click on a version, Older and
  Newer, and Back; a date; a version that the page doesn't have; the Files tab of the article; the removal of the
  table; a page in English that was captured live; the screen at 768 and at 1440 pixels; Tab to the field for a date
  and to a version, and Enter on the version. As a built app: `node build` from a folder with only `build/`, with and
  without the environment variables, and SIGTERM. On 2026-12-07, after the search was added, which changed no screen,
  the check in the browser pane was done again against the dev server, without the page in English and without the
  built app. The screens were as on 2026-12-06. A click on Older fetched the data of the version and the document for
  the frame, and nothing else. The console had one error for each time the version that the page doesn't have was
  opened: the 404 of that page itself. Six files of the search changed on 2026-12-08, and the screens were not opened
  again that day. No screen calls a function of the six. The server loads them when it starts: after the change, the
  tests loaded them and `pnpm build` compiled them, and no server was started with them.
- **After a change to a load function, or to what a click fetches, read the list of requests in the browser.** The
  spike that came before this repository had a bug that nothing on the screen showed: it fetched the history of a page
  again on every click, and each version twice. The list of requests showed it. No test finds such a bug, because the
  tests run without a browser.
- A test title states the behaviour in plain words, such as `test('lists a redirect with the URL it goes to', …)`.
- A test file starts with the two lines that the test files of the ingester start with: `test()` of `node:test`
  returns a promise that the runner tracks itself, and oxlint would report each one.
- On 2026-12-06, 168 behaviours were removed from the code, one at a time: from the reader, the document, the history,
  the times, the URLs, the load functions and the endpoints. For 24 of them no test failed. 20 got a test. Among them
  were an id counted in bytes, a snapshot from midnight, a number with a zero before it, the prefix of two of the four
  indices, the header that makes a browser ask for the document again, and the time a request is given up after. The
  other 4 were code that did nothing, and it was removed: the warnings of the parser in two places, a check that the
  snapshot before a change to shared content is a page, and a check that the newest entry has no newer one. A test
  fails for each behaviour that the code has now. Do the same for a new rule: remove the rule, and check that its test
  fails.
- On 2026-12-08, the same was done for what the search added: the client of OpenSearch, the search and its bodies, the
  search text, the excerpt, the URLs, opening a page by its URL, what the archive covers, and the two functions of the
  times. A reviewer wrote the list from the code, and the builders of the code did not. In the first round, 632
  behaviours were removed, one at a time, and for 67 of them no test failed. 57 got a test. 21 of those were parts of a
  request that change nothing that a function returns, such as `size: 0`: only a test that reads the request fails
  for them, and `test/searchRequests.test.ts` and `test/coverage.test.ts` are from that. Among the others were an
  answer that only a missing index gives, the message of an error, a version without a title, a type or a language,
  the time a request is given up after when none is given, and four rules about the time a page was last checked. The
  other 10 were code that did nothing, and it was removed: nine parts of the schemas of answers that OpenSearch never
  sends, and a condition whose two sides made the same request. After the corrections that the second review led to,
  the list had 704 removals, and no test failed for 11. Nine were parts of the rule for where a word is split, which
  got tests. Two were conditions in `coverage()` whose two sides gave the same answer, and they were removed. A test
  fails for each of the 702 behaviours that the list has now: for 513 in `pnpm test`, and for 189 only in
  `pnpm test:opensearch`. The script and the list are `viewer-build/remove_one_step2.py` and
  `viewer-build/remove_one_step2_list.py` in the folder of the plans.
- On 2026-12-08, the same was done twice for step 3, on a copy of the viewer, with a list that a reviewer wrote from the
  code. The first round made 400 removals, and no test failed for 29: 22 got a test, 4 were code that did nothing and
  were removed, and 3 can only fail in a browser. After the corrections the list had 455 removals, and no test failed
  for 10. 6 can only fail in a browser, and were checked by hand: the frame while another entry is fetched, the check
  box of shared content, the line that the reference was copied, a year that the user opens or closes, the year of an
  entry that is shown, and Copy reference made anew for each entry. 3 got a test in step 4. 1 is a removal that only
  the type check stops: `?? entry.url` in `src/lib/wording.ts`. The script and the list are
  `viewer-build/remove_one_step3.py` and `viewer-build/remove_one_step3_list.py` in the folder of the plans.
- On 2026-12-08, the same was done for step 4, on a copy of the viewer, with a list that a reviewer wrote from the
  code. It made 321 removals, and a test failed for 294. Of the 27 others, 5 can only fail in a browser: the three
  attachments of `fieldSync.ts`, a box that sends the form, and the hits while another search is fetched. 17 have a
  test now. 1 was a condition that did nothing, and it was removed. 4 change nothing that the app does: a branch whose
  two texts are the same, an option that is given the value it has anyway, and two conditions that every caller
  already meets. The script and its list are `viewer-build/remove_one_step4.py` and the list next to it, in the folder
  of the plans.
- On 2026-12-08, the same was done for steps 5 and 6, on a copy of the viewer, with a list that a reviewer wrote from
  the code. It made 244 removals, and a test failed for 228. Of the 16 others, 9 can only fail in a browser: what the
  script of the export dialog does after "Export PDF", Escape and the focus after Close, the dialog made anew for
  another version, and the focus after a file is closed. 7 have a test now. The list was not run again after those
  tests and the corrections of the review. The script and its list are `viewer-build/remove_one_step56.py` and the list
  next to it, in the folder of the plans.
- A review of steps 5 to 7 on 2026-12-08 found nothing unsafe, one wrong behaviour, the ending of the name of an
  object ("Files"), and two behaviours without a test, which have one now: an ending with a slash or a second full stop
  is refused before anything is read, and the read of the token and of an object each give up after the timeout.
- **A removal that only the type check stops needs no test.** `?? entry.url` in `wording.ts` has one: svelte-check
  reports the line without it. `coverage()` of the package has another, which its `AGENTS.md` names.
- On 2026-12-08, after step 7, `pnpm test` ran 638 tests, `pnpm test:opensearch` 179, `pnpm test:app` 85 and
  `pnpm test:app:opensearch` 37. All 939 passed, `pnpm lint` reported no error in 538 files, and `pnpm build` built the
  app.
- **On 2026-12-09 the viewer in dev answered `never` for every URL.** "Open a historical page" said "The archive has no
  page that has had this URL" for every URL, and the filter "URL starts with" found no page. Every URL in the test
  archive in dev starts with `https://www.ekstern.dev.nav.no`, which the replay was given as `PUBLIC_ORIGIN`, and the
  package read what a user typed as a URL on `https://www.nav.no` only. Every archive in the tests, and the local
  archive, had URLs on `https://www.nav.no`, so no test found it. The package has the option `siteOrigin` since then,
  and the viewer `ARCHIVE_SITE_ORIGIN`. The tests follow the comment `Found in the viewer in dev on 2026-12-09`.
  8 behaviours of the change in the viewer were removed one at a time, and a test failed for each: the origin in
  `searchOf()`, `prefixOf()` and `pastedUrlOf()`, the two calls of the load function of `/search`, the origin in
  `hooks.server.ts` and an empty variable read as none, and the empty default in `env.ts`. After the change,
  `pnpm test` ran 386 tests, `pnpm test:app` 85 and `pnpm test:app:opensearch` 41.
- On 2026-12-08, after the switch to the package `@navikt/navno-archive-client`, `pnpm test` ran 381 tests,
  `pnpm test:app` 85 and `pnpm test:app:opensearch` 37, and `pnpm lint` checked 527 files. The 257 tests of the code
  that moved, and the 179 of `pnpm test:opensearch`, are in the package, and the script `test:opensearch` is removed
  here.
- The `console` blocks in "The archive on the developer's machine" and "The measurement" were recorded on 2026-12-08:
  the block of `pnpm seed` after step 6, the block of `pnpm measure --scale` after step 3, and the block of
  `pnpm measure` after step 4, without `pages()`. The pages that the seed names change with the sitemap, and the times
  change from run to run. The block of `pnpm measure --scale --long-every 30` was recorded on 2026-12-08 before step 3,
  and has no line about Linked from. Record a block again when a change affects what its script prints.
- A test of a request that must be given up has a `timeout` of its own. Without the rule, the request of that test
  never ends, and `pnpm test` would not end either.
