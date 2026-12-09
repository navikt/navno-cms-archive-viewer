// Serves the fake of the PDF app on http://127.0.0.1:3001, for a check of the export by hand: `pnpm fake:pdf`, and
// `pnpm dev`, whose `.env.development` has that URL as `PDF_GENERATOR_URL`. The PDF that it answers with opens in no
// PDF reader.
//
// `FAKE_PDF_ANSWER` chooses the answer: `slow` answers with the PDF after 10 seconds, `500` answers 500, and anything
// else, or nothing, answers with the PDF at once. To try a PDF app that doesn't answer, stop the script.
import { createServer } from 'node:http';
import { setTimeout as wait } from 'node:timers/promises';
import { fakePdfApp } from '../test/fakePdfApp.ts';

const PORT = 3001;
const print = (line: string) => process.stderr.write(`${line}\n`);
const answer = process.env.FAKE_PDF_ANSWER;
const app = fakePdfApp(answer === '500' ? { answer: { status: 500, text: 'Internal Server Error' } } : {});

const server = createServer(async (request, response) => {
	const chunks: Buffer[] = [];
	for await (const chunk of request) chunks.push(chunk as Buffer);
	const headers = new Headers();
	for (const [name, value] of Object.entries(request.headers)) {
		if (typeof value === 'string') headers.set(name, value);
	}
	try {
		const body = Buffer.concat(chunks);
		const answered = await app.fetch(`http://127.0.0.1:${PORT}${request.url ?? '/'}`, {
			method: request.method ?? 'GET',
			headers,
			...(body.length > 0 ? { body } : {}),
		});
		if (answer === 'slow') await wait(10_000);
		response.writeHead(answered.status, { 'content-type': answered.headers.get('content-type') ?? 'text/plain' });
		response.end(Buffer.from(await answered.arrayBuffer()));
		const sent = app.requests.at(-1);
		print(
			`${answered.status} for a document of ${sent?.document.length ?? 0} characters, ${sent?.fields.stages ? 'as PDF/A' : 'not as PDF/A'}`
		);
	} catch (error) {
		// The fake throws for a request to another path or with another method, and the script answers 404 for it
		response.writeHead(404, { 'content-type': 'text/plain' });
		response.end(error instanceof Error ? error.message : 'Not found');
	}
});

server.listen(PORT, '127.0.0.1', () => {
	print(`The fake of the PDF app answers on http://127.0.0.1:${PORT}${answer ? `, with ${answer}` : ''}`);
});
