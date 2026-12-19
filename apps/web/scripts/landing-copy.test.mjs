import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../src/", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");
const count = (source, pattern) => (source.match(pattern) ?? []).length;

/** Every screen exists as the phone, tablet and desktop view, each at two sharpness steps. */
const hasScreens = async (shot, locale) => {
  const widths = { desktop: [1440, 2880], tablet: [1024, 2048], phone: [780, 1170] };
  for (const [device, sizes] of Object.entries(widths)) {
    for (const width of sizes) {
      await readFile(new URL(`../public/website/screens/${shot}-${locale}-${device}-${width}.webp`, import.meta.url));
    }
  }
};

// The Arabic object is typed against the English one, so this guards the list lengths in source.
test("the homepage wording carries every stage, role and model line in English and Arabic", async () => {
  const copy = await read("lib/i18n/landing-copy.ts");
  assert.equal(count(copy, /points: \[/g), 10, "five platform stages in each language list their points");
  assert.equal(count(copy, /does: "/g), 6, "three roles in each language say what they do");
  assert.equal(count(copy, /captions: \[/g), 2, "the model has stage captions in each language");
  assert.equal(count(copy, /bids: \[/g), 2, "the model names its three bids in each language");
  assert.equal(count(copy, /comingSoon: "/g), 2);
  assert.equal(count(copy, /sample: "/g), 2);
});

test("the homepage renders the stages, roles and sample labels from the wording file", async () => {
  const platform = await read("app/(external)/_components/platform.tsx");
  const roles = await read("app/(external)/_components/roles.tsx");
  const evidence = await read("app/(external)/_components/evidence.tsx");
  const onSite = await read("app/(external)/_components/on-site.tsx");
  assert.match(platform, /stage\.points\.map/);
  assert.match(platform, /variant="figure"/);
  assert.match(roles, /role\.does/);
  assert.match(evidence, /sample=\{sample\}/, "every evidence panel is labelled as sample data");
  assert.equal(count(evidence, /<CardHead\b/g), 4);
  assert.match(onSite, /copy\.comingSoon/, "the Site Assistant is marked as not live yet");
});

test("the public pages only offer to book a demo when a contact address is set", async () => {
  const header = await read("app/(external)/_components/site-header.tsx");
  const config = await read("config/app-config.ts");
  assert.match(config, /NEXT_PUBLIC_CONTACT_EMAIL/);
  assert.match(header, /APP_CONFIG\.contact/);
  assert.match(header, /label: copy\.signIn, external: false/);
  for (const page of [
    "app/(external)/page.tsx",
    "app/(external)/features/page.tsx",
    "app/(external)/use-cases/page.tsx",
    "app/(external)/works-with/page.tsx",
    "app/(external)/plan/page.tsx",
  ]) {
    assert.match(await read(page), /contactTarget\(/, `${page} uses the shared contact rule`);
  }
});

test("the Features page lists every group in English and Arabic with a real screen per language", async () => {
  const copy = await read("lib/i18n/features-copy.ts");
  const ids = [...copy.matchAll(/^ {6}id: "([a-z]+)",$/gm)].map((match) => match[1]);
  assert.deepEqual(ids.slice(0, 6), ids.slice(6), "Arabic has the same groups in the same order");
  assert.equal(ids.length, 12);
  const shots = [...new Set([...copy.matchAll(/shot: "([a-z]+)"/g)].map((match) => match[1]))];
  for (const shot of [...shots, "programme"]) {
    for (const locale of ["en", "ar"]) {
      await hasScreens(shot, locale);
    }
  }
  assert.equal(
    count(copy, /soon: true/g),
    8,
    "three features and the Autodesk viewer are marked Soon in each language",
  );
  const figure = await read("app/(external)/_components/screen-figure.tsx");
  assert.match(figure, /copy\.practice/, "every screen is labelled as practice data");
});

test("the Use cases page tells the same six stories in English and Arabic, each with a real screen", async () => {
  const copy = await read("lib/i18n/use-cases-copy.ts");
  const ids = [...copy.matchAll(/^ {6}id: "([a-z]+)",$/gm)].map((match) => match[1]);
  assert.equal(ids.length, 12);
  assert.deepEqual(ids.slice(0, 6), ids.slice(6), "Arabic has the same stories in the same order");
  const steps = (block) => count(block, /^ {10}when: "/gm);
  const arStart = copy.indexOf("const ar: UseCasesCopy");
  assert.equal(
    steps(copy.slice(0, arStart)),
    steps(copy.slice(arStart)),
    "every story has the same steps in both languages",
  );
  for (const shot of new Set([...copy.matchAll(/shot: "([a-z]+)"/g)].map((match) => match[1]))) {
    for (const locale of ["en", "ar"]) {
      await hasScreens(shot, locale);
    }
  }
  const header = await read("app/(external)/_components/site-header.tsx");
  assert.match(header, /href: sitePath\(locale, "\/use-cases"\)/, "the menu links the page");
});

test("the Works with page covers the same four tools in English and Arabic and keeps the AI rules", async () => {
  const copy = await read("lib/i18n/works-with-copy.ts");
  const ids = [...copy.matchAll(/^ {6}id: "([a-z0-9]+)",$/gm)].map((match) => match[1]);
  assert.deepEqual(ids, ["autodesk", "p6", "downloads", "ai", "autodesk", "p6", "downloads", "ai"]);
  for (const locale of ["en", "ar"]) {
    await hasScreens("programme", locale);
  }
  const arStart = copy.indexOf("const ar: WorksWithCopy");
  assert.equal(
    count(copy.slice(0, arStart), /soon: true/g),
    count(copy.slice(arStart), /soon: true/g),
    "the same tools are marked Soon in both languages",
  );
  assert.doesNotMatch(copy.slice(arStart), /\.xer/, "Arabic names the P6 file as XER so it reads the right way round");
  const page = await read("app/(external)/works-with/page.tsx");
  assert.match(page, /<SiteHeader [^>]*current="works-with"/);
  const header = await read("app/(external)/_components/site-header.tsx");
  assert.match(header, /href: sitePath\(locale, "\/works-with"\)/, "the menu links the page");
});

test("the pricing page charges per person, keeps the same plans in both languages and uses one price list", async () => {
  const copy = await read("lib/i18n/pricing-copy.ts");
  const arStart = copy.indexOf("const ar: PricingCopy");
  const en = copy.slice(0, arStart);
  const ar = copy.slice(arStart);
  const planIds = (block) => [...block.matchAll(/^ {8}id: "([a-z]+)",$/gm)].map((match) => match[1]);
  assert.deepEqual(planIds(en), ["starter", "professional", "enterprise"]);
  assert.deepEqual(planIds(ar), planIds(en), "Arabic has the same plans in the same order");
  for (const pattern of [/soon: true/g, /cells: \[/g, /question: "/g, /role: "/g]) {
    assert.equal(count(ar, pattern), count(en, pattern), `Arabic keeps the same ${pattern}`);
  }
  assert.equal(count(en, /cells: \[/g), 18, "the table compares 18 rows");
  assert.equal(count(en, /question: "/g), 6);

  const prices = await read("app/(external)/plan/prices.ts");
  assert.match(prices, /id: "starter", month: 600, maxPeople: 10/);
  assert.match(prices, /id: "professional", month: 1100/);
  assert.match(prices, /id: "enterprise", month: 1800/);
  assert.match(prices, /YEAR_PAYS_MONTHS = 10;/, "a year costs 10 months");

  const page = await read("app/(external)/plan/page.tsx");
  assert.match(page, /<SiteHeader [^>]*current="plan"/);
  assert.doesNotMatch(page, /\b(600|1100|1800)\b/, "the page reads prices only from the price list");
  const calculator = await read("app/(external)/plan/_components/bill-calculator.tsx");
  assert.match(calculator, /aria-live="polite"/, "screen readers hear the new totals");
  assert.match(calculator, /\[٠-٩\]/, "Arabic digits can be typed into the people box");
  const toggle = await read("app/(external)/plan/_components/period.tsx");
  assert.match(toggle, /aria-pressed=\{period === option\}/);
  for (const file of ["period.tsx", "bill-calculator.tsx"]) {
    const source = await read(`app/(external)/plan/_components/${file}`);
    const valueImports = [...source.matchAll(/^import\s+(?!type\b)[^;]*from "@\/lib\/i18n\/dashboard-locale";/gm)];
    assert.equal(valueImports.length, 0, `${file} only takes types from the dashboard wording file`);
  }

  const header = await read("app/(external)/_components/site-header.tsx");
  assert.match(header, /href: sitePath\(locale, "\/plan"\)/, "the menu links the page");
  const proxy = await read("proxy.ts");
  assert.match(proxy, /"\/plan"/, "the English address goes through the language check");
});

test("the public pages show a loading screen that tells screen readers and respects reduced motion", async () => {
  const loading = await read("app/(external)/loading.tsx");
  const styles = await read("app/(external)/loading.module.css");
  assert.match(loading, /role="status"/);
  assert.match(loading, /copy\.loading\.status/);
  assert.match(styles, /prefers-reduced-motion: reduce/);
  const copy = await read("lib/i18n/landing-copy.ts");
  assert.equal(count(copy, /^ {2}loading: \{/gm), 2, "the loading wording exists in English and Arabic");
});

test("every public page has its own search details and the sitemap lists them", async () => {
  const sitemap = await read("app/sitemap.ts");
  for (const [page, path] of [
    ["app/(external)/page.tsx", "/"],
    ["app/(external)/features/page.tsx", "/features"],
    ["app/(external)/use-cases/page.tsx", "/use-cases"],
    ["app/(external)/works-with/page.tsx", "/works-with"],
    ["app/(external)/security/page.tsx", "/security"],
    ["app/(external)/plan/page.tsx", "/plan"],
  ]) {
    const source = await read(page);
    assert.match(source, /pageMetadata\(/, `${page} sets its own title, description and share card`);
    assert.match(source, /<StructuredData/, `${page} describes itself to search engines`);
    assert.match(sitemap, new RegExp(`path: "${path}"`), `the sitemap lists ${path}`);
  }
  const robots = await read("app/robots.txt/route.ts");
  assert.match(robots, /Disallow: \/dashboard\//, "the signed-in app is kept out of search");
});

test("the site menu marks the page you are on", async () => {
  const header = await read("app/(external)/_components/site-header.tsx");
  const styles = await read("app/(external)/landing.module.css");
  assert.match(header, /aria-current=\{page\.id === current \? "page" : undefined\}/);
  assert.match(styles, /\.navLink\[aria-current="page"\]/);
});

test("the moving model can be paused and respects reduced motion", async () => {
  const model = await read("app/(external)/_components/project-model.tsx");
  assert.match(model, /prefers-reduced-motion: reduce/);
  assert.match(model, /copy\.pause/);
  assert.match(model, /aria-pressed/);
});

test("the scroll highlight covers the manifesto and section headlines and respects reduced motion", async () => {
  const lines = await read("app/(external)/_components/reading-lines.tsx");
  const manifesto = await read("app/(external)/_components/manifesto.tsx");
  const parts = await read("app/(external)/_components/section-parts.tsx");
  assert.match(lines, /prefers-reduced-motion: reduce/);
  assert.match(lines, /removeAttribute\("data-state"\)/, "with reduced motion the text is simply shown");
  assert.match(manifesto, /<ReadingLines\b/);
  assert.match(parts, /<ReadingLines\b/);
});

test("the local-preview notice is hidden on the public homepage", async () => {
  const layout = await read("app/layout.tsx");
  const globals = await read("app/globals.css");
  assert.match(layout, /data-preview-notice/);
  assert.match(globals, /body:has\(\[data-landing-page\]\) \[data-preview-notice\]/);
});

test("each public page has an Arabic address that search engines can find", async () => {
  const { sitePath, englishPathOf, otherLanguagePath } = await import(new URL("lib/site-paths.ts", root));
  assert.equal(sitePath("ar", "/"), "/ar");
  assert.equal(sitePath("ar", "/features"), "/ar/features");
  assert.equal(sitePath("en", "/features"), "/features");
  assert.equal(englishPathOf("/ar"), "/");
  assert.equal(englishPathOf("/ar/use-cases"), "/use-cases");
  assert.equal(englishPathOf("/ar/dashboard"), null, "only public pages have Arabic addresses");
  assert.equal(englishPathOf("/features"), null);
  assert.equal(
    otherLanguagePath("/ar/works-with", "en"),
    "/works-with",
    "the language button keeps you on the same page",
  );
  assert.equal(otherLanguagePath("/features", "ar"), "/ar/features");
  assert.equal(otherLanguagePath("/dashboard", "ar"), null, "the signed-in app keeps its addresses");

  for (const page of [
    "ar/page.tsx",
    "ar/features/page.tsx",
    "ar/use-cases/page.tsx",
    "ar/works-with/page.tsx",
    "ar/security/page.tsx",
    "ar/plan/page.tsx",
  ]) {
    const source = await read(`app/(external)/${page}`);
    assert.match(
      source,
      /export \{ default, generateMetadata \} from/,
      `${page} shows the same page and search details`,
    );
  }

  const proxy = await read("proxy.ts");
  assert.match(proxy, /"\/ar",\s*"\/ar\/:path\*"/, "the Arabic addresses go through the language check");
  assert.match(
    proxy,
    /request\.cookies\.set\(LOCALE_COOKIE|request\.cookies\.set\("ba_locale"/,
    "an Arabic address shows the page in Arabic",
  );

  const metadata = await read("app/(external)/_components/page-metadata.tsx");
  assert.match(
    metadata,
    /languages: \{[^}]*ar: sitePath\("ar", path\)/s,
    "each page tells search engines about its other language",
  );
  const sitemap = await read("app/sitemap.ts");
  assert.match(sitemap, /alternates: { languages }/, "the sitemap pairs each English page with its Arabic one");
  const button = await read("app/(external)/_components/landing-locale-button.tsx");
  assert.match(button, /otherLanguagePath\(/, "the language button moves to the other language's address");
});

test("the public site does not send the dashboard dictionary to visitors, and the hero stays light", async () => {
  // A client component that imports a value from the dashboard wording file ships all of it
  // (over 600 KB of script) to the browser; only types may come from there.
  for (const file of ["project-model.tsx", "landing-locale-button.tsx", "reading-lines.tsx"]) {
    const source = await read(`app/(external)/_components/${file}`);
    assert.match(source, /^"use client";/, `${file} runs in the browser`);
    const valueImports = [...source.matchAll(/^import\s+(?!type\b)[^;]*from "@\/lib\/i18n\/dashboard-locale";/gm)];
    assert.equal(valueImports.length, 0, `${file} only takes types from the dashboard wording file`);
  }
  const format = await read("app/(external)/_components/format.ts");
  assert.match(format, /export function interpolate\(/, "the public pages have their own interpolate");

  const engine = await read("app/(external)/_components/project-model-engine.ts");
  assert.match(engine, /now - lastDraw < /, "the model draws on a time gap, not every frame");
  const lines = await read("app/(external)/_components/reading-lines.tsx");
  assert.match(lines, /box\.bottom < -screen \|\| box\.top > screen \* 2/, "text far off screen is not measured");
});

test("the dim scroll-highlight words stay readable and the language button name contains its text", async () => {
  const css = await read("app/(external)/landing.module.css");
  const ahead = /--landing-ahead: #([0-9a-f]{6});/.exec(css);
  assert.ok(ahead, "the dim colour has its own token");
  const luminance = (hex) => {
    const [r, g, b] = [0, 2, 4].map((i) => {
      const channel = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
      return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (luminance(ahead[1]) + 0.05) / (luminance("121211") + 0.05);
  assert.ok(ratio >= 3, `dim words keep at least 3:1 contrast on the page (now ${ratio.toFixed(2)}:1)`);
  assert.match(css, /\.readWord\[data-state="ahead"\] \{\s*color: var\(--landing-ahead\);/);

  const copy = await read("lib/i18n/landing-copy.ts");
  for (const [, name, action] of copy.matchAll(/otherLanguage: \{ name: "([^"]+)", action: "([^"]+)" \}/g)) {
    assert.ok(action.includes(name), `the button announces "${action}", which contains its visible text "${name}"`);
  }
});

test("the security page claims only what is built and no certificates (spec 349)", async () => {
  const { securityCopy } = await import(new URL("lib/i18n/security-copy.ts", root));
  for (const locale of ["en", "ar"]) {
    const copy = securityCopy[locale];
    assert.equal(copy.built.length, securityCopy.en.built.length, `${locale} lists the same built items`);
    assert.equal(copy.notYet.length, securityCopy.en.notYet.length, `${locale} lists the same not-yet items`);
  }
  const english = JSON.stringify(securityCopy.en);
  assert.match(english, /do not hold ISO 27001, SOC 2/, "it says plainly that no certificate is held");
  assert.doesNotMatch(english, /(certified|compliant|military-grade|unhackable|100%)/i);
  const source = await read("app/(external)/security/page.tsx");
  assert.match(source, /<SiteHeader [^>]*current="security"/);
});

test("the hero takes turns between three sample projects and the dots fly from one to the next", async () => {
  const { landingCopy } = await import(new URL("lib/i18n/landing-copy.ts", root));
  for (const locale of ["en", "ar"]) {
    const { projects, projectsLabel } = landingCopy[locale].model;
    assert.equal(projects.length, 3, `${locale} names all three sample projects`);
    assert.ok(projectsLabel, `${locale} labels the project switch`);
    for (const project of projects)
      assert.ok(project.name && project.figure, `${locale} gives each project a name and a figure line`);
  }
  // The owner asked (17 Dec 2026) for AOU Egypt first, then the campus carrying the E-JUST name,
  // then the residential block, in both languages.
  for (const locale of ["en", "ar"]) {
    const [branch, campus] = landingCopy[locale].model.projects;
    assert.match(branch.name, /AOU/, `${locale} names the first project's button AOU`);
    assert.match(campus.name, /E-JUST/, `${locale} names the second project's button E-JUST`);
    assert.match(campus.figure, /E-JUST/, `${locale} names E-JUST in the figure line`);
  }

  const model = await read("app/(external)/_components/project-model.tsx");
  assert.match(
    model,
    /const STEP_COUNT = STAGE_COUNT \* PROJECT_COUNT/,
    "the hero steps through every stage of each project",
  );
  assert.match(model, /onStageEnd: \(\) => setHeroStep\(\(current\) => \(current \+ 1\) % STEP_COUNT\)/);
  assert.match(model, /aria-label=\{copy\.projectsLabel\}/, "visitors can pick a project, announced as a group");

  const engine = await read("app/(external)/_components/project-model-engine.ts");
  assert.match(engine, /function buildCampus\(/);
  assert.match(engine, /function buildAou\(/);
  assert.match(
    engine,
    /const HERO_PROJECTS: ReadonlyArray<ProjectKind> = \["aou", "campus", "block"\]/,
    "the engine's order matches the buttons: AOU Egypt, E-JUST, the block",
  );
  assert.match(model, /const PROJECT_COUNT = 3;/);
  assert.match(engine, /morph = moving \? 0 : 1/, "with the animation stopped the project swaps without flying");
  assert.match(engine, /for \(const flag of morphing \? \[\] : flags\)/, "flags wait until the dots have landed");
});
