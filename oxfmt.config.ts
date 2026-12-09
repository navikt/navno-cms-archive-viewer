import { defineConfig } from 'oxfmt';

export default defineConfig({
	useTabs: true,
	tabWidth: 2,
	printWidth: 120,
	trailingComma: 'es5',
	semi: true,
	singleQuote: true,
	endOfLine: 'lf',
	// Leaves the markup in @itsy/html templates alone
	embeddedLanguageFormatting: 'off',
	// The files in .nais are templates: they have Handlebars in them, which is not YAML.
	ignorePatterns: ['build', '.svelte-kit', '.local', '.nais/**', 'pnpm-lock.yaml'],
});
