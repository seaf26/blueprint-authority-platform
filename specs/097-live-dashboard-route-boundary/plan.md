# Plan — live dashboard route boundary

1. Inventory the exact template-only route roots and current Blueprint Authority route roots from the App Router and signed-in navigation.
2. Add failing tests for blocked sample routes, allowed product routes, segment boundaries, and unknown-route behavior.
3. Add one small Next.js 16 Proxy boundary for the known template route roots; retain the existing server-side session checks inside the application.
4. Redirect blocked pages to the live permitted-project list with a neutral notice. Reuse the existing dashboard Card/notice styling and theme tokens.
5. Run the focused web suite, Biome on changed files, TypeScript, production build, and `git diff --check`.

Do not alter any API, template source component, package, theme token, or global navigation contract in this slice.
