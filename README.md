# navno-cms-archive-viewer

Shows the pages in the CMS archive of nav.no as they were. A page is found by a search in the text of every version or
by its nav.no URL and a date, and is shown with its history, the files it links to and the pages that linked to it. A
version can be exported as a PDF.

The app reads the archive that `navno-cms-archive-ingestion` stores: the snapshots in OpenSearch, and the bytes of the
files in a bucket. It stores nothing. [AGENTS.md](AGENTS.md) has the structure of the code and its rules.

## Run it on your machine

It needs:

- pnpm. pnpm downloads the version of Node that `package.json` names.
- A container runtime. The commands below are for Colima.
- For `pnpm seed`: the folder of `navno-cms-archive-ingestion` next to this folder, with `pnpm install` run in it.

**1. Start OpenSearch.** Once:

```bash
colima start --runtime containerd --cpu 2 --memory 4 --disk 20
```

```bash
colima nerdctl -- run -d --name opensearch --restart unless-stopped -p 9200:9200 -e discovery.type=single-node -e DISABLE_SECURITY_PLUGIN=true -e DISABLE_INSTALL_DEMO_CONFIG=true -e 'OPENSEARCH_JAVA_OPTS=-Xms512m -Xmx512m' opensearchproject/opensearch:2.19.6
```

The first command makes a Linux machine with 2 CPUs, 4 GiB of memory and 20 GiB of disk. The second starts OpenSearch
2.19.6 on port 9200, without the security plugin. After that, `colima start` starts the machine and OpenSearch with
its data, and `colima stop` stops both.

**2. Fill the archive.**

```bash
pnpm install
pnpm seed
```

`pnpm seed` deletes the four indices of the archive in the OpenSearch on this machine, and fills them through the sink
of the ingester: five sample pages with a history, and then 200 pages as www.nav.no serves them now. The bytes of the
files go to `.local/bucket/`, in place of the bucket. `--pages` sets the number of pages from www.nav.no, and
`pnpm seed --pages 0` makes no request to www.nav.no. It refuses an OpenSearch that is not on this machine. It ends
with the number of documents in each index, such as:

```console
ingestion-pages-v1: 204 documents
ingestion-snapshots-v1: 248 documents
ingestion-files-v1: 5 documents
ingestion-state-v1: 1 documents
```

**3. Run the app.**

```bash
pnpm dev
```

The app is on http://localhost:5173. To export a PDF, run the fake of the PDF app in another terminal. Its PDF opens in
no PDF reader.

```bash
pnpm fake:pdf
```

## URLs to try

A search for `eksempel` finds two of the sample pages.

| Page                                                 | URL                                                                                         |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| /aap, with 39 versions                               | http://localhost:5173/page/baf59cae-6de9-48fb-b8fb-4d873a275112:no                          |
| /aap, with the pages that linked to it on 1 Jan 2024 | http://localhost:5173/page/baf59cae-6de9-48fb-b8fb-4d873a275112:no?on=2024-01-01&tab=linked |
| A statistics article that links to six files         | http://localhost:5173/page/f4254f88-919a-40c0-b416-d0f45c4cf607:no?tab=files                |
| A statistics table that was removed and found again  | http://localhost:5173/page/b9d9573f-5ca4-46e0-aad6-d1e0b3d17a0a:no                          |
| A page that redirects to /aap now                    | http://localhost:5173/page/7b9d2c41-5e6f-4a0b-8c3d-9e1f2a3b4c5d:no                          |
| A page that is removed now                           | http://localhost:5173/page/3f0a6f6e-8c1d-4a53-9b7e-2d5c1e0f4a10:no                          |

The key in `/page/<key>` is the content id of the page and its layer in the CMS. `/page/<key>?on=2023-06-01` shows the
page as it was when that date ended in Norway. [AGENTS.md](AGENTS.md) has the routes and their rules.

## Commands

| Command                    | What it does                                                                                     |
| -------------------------- | ------------------------------------------------------------------------------------------------ |
| `pnpm dev`                 | Runs the app with Vite on port 5173, with `.env.development`.                                    |
| `pnpm test`                | Runs the tests. They make no requests.                                                           |
| `pnpm test:app`            | Builds the app, and tests the HTML that the built app sends.                                     |
| `pnpm test:app:opensearch` | Builds the app, and tests the HTML of the search screens against the OpenSearch on this machine. |
| `pnpm fake:pdf`            | Serves a fake of the PDF app on http://127.0.0.1:3001.                                           |
| `pnpm lint`                | Runs `oxfmt --check`, oxlint, `svelte-kit sync` and svelte-check.                                |
| `pnpm lint:scripts`        | Checks the types of `scripts/`. It needs the folder of the ingester.                             |
| `pnpm format`              | Formats the files with oxfmt.                                                                    |
| `pnpm build`               | Builds the app into `build/`.                                                                    |
| `pnpm start`               | Runs the built app on port 3000, with `.env.development`.                                        |
| `pnpm seed`                | Deletes the archive in the OpenSearch on this machine, and fills it again.                       |
| `pnpm measure`             | Measures the time of each request of the search against the OpenSearch on this machine.          |

`pnpm test:app:opensearch` needs `pnpm seed` first. `pnpm measure --scale` measures on a made-up archive of 17 000
pages in indices of its own, and deletes them when it is done.

lefthook sets up the git hooks when `pnpm install` runs: staged files are linted and formatted before a commit, and the
tests run before a push.

## Configuration

The variables are defined in `src/env.ts`. `.env.development` has the values for this machine.

| Variable               | What it is                                                                                    | Default or example      |
| ---------------------- | --------------------------------------------------------------------------------------------- | ----------------------- |
| `OPEN_SEARCH_URI`      | The URI of OpenSearch. Required.                                                              | `http://localhost:9200` |
| `OPEN_SEARCH_USERNAME` | The username for OpenSearch. Required.                                                        | `user`                  |
| `OPEN_SEARCH_PASSWORD` | The password for OpenSearch. Required.                                                        | `password`              |
| `ARCHIVE_INDEX_PREFIX` | Written before the name of each index, as the `indexPrefix` of the ingester's sink.           | empty                   |
| `ARCHIVE_SITE_ORIGIN`  | The origin of the URLs in the archive. A URL on nav.no is looked up as the same path on it.   | `https://www.nav.no`    |
| `PDF_GENERATOR_URL`    | The URL of the PDF app. Without it, "Export as PDF" is off.                                   | `http://127.0.0.1:3001` |
| `ARCHIVE_BUCKET`       | Where the bytes of the files are: `gs://<bucket>`, or a directory. Without it, no file opens. | `.local/bucket`         |

The built app exits when one of the three required variables is missing. adapter-node also reads `PORT`, which is 3000
when it is not set, and `ORIGIN`, the origin that users reach the app at. Without `ORIGIN`, the app takes the protocol
to be `https`, and so does the link in Copy reference.

## The built app and Nais

```bash
pnpm build
pnpm start
```

`build/` is everything that the app needs: `node build` runs it from a folder that has nothing else. The `Dockerfile`
copies `build/` and runs `node build`. `/internal/alive` and `/internal/ready` answer 200 when the app runs.

`.nais/config.yml` runs the app with one replica. Nais sets the three OpenSearch variables from `openSearch`, which is
`cms-archive-prototype` with `access: read`. `PDF_GENERATOR_URL` is `http://navno-cms-archive-pdf-generator`.
`gcp.permissions` lets the app read the files of the buckets in the team's project.
`.nais/vars-dev.yml` has the values for dev: the host, and the test archive of the replay, which is the indices with
the prefix `replay-test-`, the bucket `navno-cms-archive-replay-test-dev`, and URLs on
`https://www.ekstern.dev.nav.no`.

The workflows in `.github/workflows/`:

| Workflow                          | What it does                                                            |
| --------------------------------- | ----------------------------------------------------------------------- |
| `pr-checks.yml`                   | Builds a pull request, without pushing an image.                        |
| `deploy.dev.yml`                  | "Deploy to dev": builds and deploys to dev, when it is started by hand. |
| `build-deploy-prod.yml`           | Builds main and deploys it to prod. The two below call it.              |
| `deploy.prod.yml.disabled`        | Deploys to prod on a push to main. Off.                                 |
| `base-image-refresh.yml.disabled` | Deploys to prod every Sunday with the newest base image. Off.           |

Before a deploy to dev:

- Set `appOrigin` in `.nais/vars-dev.yml` to a host on `ansatt.dev.nav.no`. It is both the ingress and `ORIGIN`.
- Add the app to `callers` of the PDF app, in the repository of navno-cms-archive-pdf-generator.

A deploy to prod also needs `.nais/vars-prod.yml`, and the two workflows without `.disabled` at the end of their names.
