import { defineConfig } from 'oxlint';

export default defineConfig({
	plugins: ['typescript', 'unicorn', 'oxc', 'promise'],
	categories: { correctness: 'error', suspicious: 'error', perf: 'error' },
	options: { reportUnusedDisableDirectives: 'warn', typeAware: true },
	rules: {
		'no-console': 'error',
		'typescript/no-explicit-any': 'error',
		// It would flag every deliberate cast, as in navno-server
		'typescript/no-unsafe-type-assertion': 'off',
		// OpenSearch answers with a document in `_source`
		'no-underscore-dangle': ['error', { allow: ['_source'] }],
		// The rules ask for toSorted() and toReversed(), which need Chrome 110. Nav's supported browsers
		// (@navikt/browserslist-config) go back to Chrome 108, and `src/lib` also runs in the browser.
		'unicorn/no-array-sort': 'off',
		'unicorn/no-array-reverse': 'off',
	},
	ignorePatterns: ['build', '.svelte-kit', '.local'],
});
