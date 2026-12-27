import type { ReactNode } from "react";

import Image from "next/image";
import Link from "next/link";

import { ArrowLeft, ArrowRight, ArrowUp, Maximize2 } from "lucide-react";

import { DOC_COPY, DOC_SLUGS, type DocBlock, type DocPage, docIndex, docPage } from "@/lib/docs";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { DocsSidebar } from "./docs-sidebar";

/** **bold** and [text](page-slug) inside a line. */
function inline(text: string, basePath: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([a-z-]+\))/).map((part, index) => {
    if (part.startsWith("**")) {
      return (
        // biome-ignore lint/suspicious/noArrayIndexKey: the parts of a fixed sentence never move.
        <strong className="text-foreground font-semibold" key={index}>
          {part.slice(2, -2)}
        </strong>
      );
    }
    const link = /^\[([^\]]+)\]\(([a-z-]+)\)$/.exec(part);
    if (link) {
      return (
        // biome-ignore lint/suspicious/noArrayIndexKey: as above.
        <Link
          className="text-(--docs-link) font-medium underline underline-offset-4"
          href={`${basePath}/${link[2]}`}
          key={index}
        >
          {link[1]}
        </Link>
      );
    }
    return part;
  });
}

function Block({ block, basePath, enlarge }: { block: DocBlock; basePath: string; enlarge: string }) {
  switch (block.kind) {
    case "heading": {
      const Tag = block.level === 2 ? "h2" : "h3";
      const size = block.level === 2 ? "mt-6 text-2xl" : "mt-3 text-lg";
      return (
        <Tag className={`${size} scroll-mt-28 font-semibold`} id={block.id}>
          <a className="hover:text-(--docs-link)" href={`#${block.id}`}>
            {block.text}
          </a>
        </Tag>
      );
    }
    case "paragraph":
      return <p>{inline(block.text, basePath)}</p>;
    case "note":
      return (
        <p className="bg-(--docs-link)/10 border-(--docs-link) rounded-md border-s-4 px-4 py-3">
          {inline(block.text, basePath)}
        </p>
      );
    case "bullets":
    case "steps": {
      const Tag = block.kind === "steps" ? "ol" : "ul";
      return (
        <Tag className={`flex flex-col gap-2 ps-6 ${block.kind === "steps" ? "list-decimal" : "list-disc"}`}>
          {block.items.map((item, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list never moves.
            <li key={index}>{inline(item, basePath)}</li>
          ))}
        </Tag>
      );
    }
    case "image":
      // A real screen of the system; it opens full size in a new tab.
      return (
        <a
          className="group hover:border-(--docs-link) relative block cursor-zoom-in overflow-hidden rounded-lg border transition-colors"
          href={block.src}
          rel="noreferrer"
          target="_blank"
        >
          <Image alt={block.alt} className="h-auto w-full" height={800} src={block.src} width={1280} />
          <span className="absolute end-2 bottom-2 flex items-center gap-1.5 rounded-md bg-blue-600 px-2.5 py-1 text-xs font-medium text-white group-hover:bg-blue-500">
            <Maximize2 aria-hidden="true" className="size-3.5" />
            {enlarge}
          </span>
        </a>
      );
    case "table":
      return (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-start text-sm">
            <thead className="bg-muted/40 text-foreground">
              <tr>
                {block.head.map((cell, index) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: a fixed table never moves.
                  <th className="px-3 py-2 text-start font-semibold" key={index} scope="col">
                    {cell}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, position) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: as above.
                <tr className="border-t align-top" key={position}>
                  {row.map((cell, index) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: as above.
                    <td className="px-3 py-2" key={index}>
                      {inline(cell, basePath)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}

/** The documentation layout: menu and search at the side, the page with its contents list in the middle. */
export function DocsView({
  locale,
  page,
  basePath,
  menuTop = "lg:top-4",
  full = false,
}: {
  locale: DashboardLocale;
  page: DocPage;
  basePath: string;
  /** How far from the top the side menu stays while scrolling: the website's header is taller than the system's. */
  menuTop?: string;
  /** Show the extra detail written for signed-in readers. */
  full?: boolean;
}) {
  const copy = DOC_COPY[locale];
  const groups = docIndex(locale, full);
  const group = groups.find((entry) => entry.pages.some((entry) => entry.slug === page.slug));
  const headings = page.blocks.filter((block) => block.kind === "heading");
  // A long page lists its main sections only, so the contents stay short enough to scan.
  const sections = headings.length > 20 ? headings.filter((block) => block.level === 2) : headings;
  const position = DOC_SLUGS.indexOf(page.slug);
  const previous = DOC_SLUGS[position - 1];
  const next = DOC_SLUGS[position + 1];

  const contents = (
    <ul className="flex flex-col border-s">
      {sections.map((section) => (
        <li key={section.id}>
          <a
            className={`hover:border-(--docs-link) hover:text-(--docs-link) -ms-px block border-s-2 border-transparent py-1 transition-colors ${section.level === 3 ? "ps-7" : "ps-3"}`}
            href={`#${section.id}`}
          >
            {section.text}
          </a>
        </li>
      ))}
    </ul>
  );

  return (
    // The colour of everything that can be clicked: blue, mixed with the text colour so it reads on light and dark.
    <div
      className="@container mx-auto w-full max-w-[100rem] [--docs-link:color-mix(in_srgb,#2563eb_70%,var(--foreground))]"
      dir={locale === "ar" ? "rtl" : "ltr"}
      id="docs-top"
      lang={locale}
    >
      <div className="grid gap-8 @4xl:grid-cols-[16rem_minmax(0,1fr)] @6xl:grid-cols-[16rem_minmax(0,1fr)_17rem] @6xl:gap-10">
        <aside
          className={`@4xl:sticky ${menuTop} @4xl:max-h-[calc(100svh-8rem)] @4xl:self-start @4xl:overflow-y-auto @4xl:pe-2`}
        >
          <DocsSidebar basePath={basePath} current={page.slug} groups={groups} labels={copy} />
        </aside>
        <article className="text-muted-foreground mx-auto flex w-full max-w-4xl min-w-0 flex-col gap-4 text-base leading-7">
          {group ? <p className="text-(--docs-link) text-sm font-semibold">{group.name}</p> : null}
          <h1 className="text-foreground text-4xl font-semibold">{page.title}</h1>
          {sections.length > 0 ? (
            <nav aria-label={copy.onThisPage} className="text-sm @6xl:hidden">
              {contents}
            </nav>
          ) : null}
          <div className="[&_h2]:text-foreground [&_h3]:text-foreground flex flex-col gap-4">
            {page.blocks.map((block, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a page's blocks never move.
              <Block basePath={basePath} block={block} enlarge={copy.enlarge} key={index} />
            ))}
          </div>
          <nav className="mt-8 grid gap-3 border-t pt-6 @xl:grid-cols-2">
            {previous ? (
              <Link
                className="group border-(--docs-link)/50 hover:border-(--docs-link) hover:bg-(--docs-link)/10 flex items-center gap-3 rounded-lg border px-4 py-3 transition-colors"
                href={`${basePath}/${previous}`}
                prefetch={false}
              >
                <ArrowLeft aria-hidden="true" className="text-(--docs-link) size-5 shrink-0 rtl:rotate-180" />
                <span className="flex flex-col">
                  <span className="text-xs">{copy.previous}</span>
                  <span className="text-foreground font-medium">{docPage(locale, previous)?.title}</span>
                </span>
              </Link>
            ) : null}
            {next ? (
              <Link
                className="flex items-center justify-end gap-3 rounded-lg bg-blue-600 px-4 py-3 text-end text-white transition-colors hover:bg-blue-500 @xl:col-start-2"
                href={`${basePath}/${next}`}
                prefetch={false}
              >
                <span className="flex flex-col">
                  <span className="text-xs text-blue-100">{copy.next}</span>
                  <span className="font-semibold">{docPage(locale, next)?.title}</span>
                </span>
                <ArrowRight aria-hidden="true" className="size-5 shrink-0 rtl:rotate-180" />
              </Link>
            ) : null}
          </nav>
        </article>
        <aside
          className={`text-muted-foreground hidden text-sm @6xl:sticky ${menuTop} @6xl:flex @6xl:max-h-[calc(100svh-8rem)] @6xl:flex-col @6xl:gap-5 @6xl:self-start @6xl:overflow-y-auto`}
        >
          {sections.length > 0 ? (
            <nav aria-label={copy.onThisPage} className="flex flex-col gap-2">
              <p className="text-foreground font-semibold">{copy.onThisPage}</p>
              {contents}
            </nav>
          ) : null}
          <a className="text-(--docs-link) flex items-center gap-1.5 font-medium hover:underline" href="#docs-top">
            <ArrowUp aria-hidden="true" className="size-4" />
            {copy.backToTop}
          </a>
          {full ? null : (
            <div className="border-(--docs-link)/40 bg-(--docs-link)/10 flex flex-col gap-2 rounded-lg border p-4">
              <p className="text-foreground font-semibold">{copy.moreTitle}</p>
              <p>{copy.moreText}</p>
              <Link
                className="flex min-h-10 items-center justify-center rounded-md bg-blue-600 px-3 text-center font-semibold text-white hover:bg-blue-500"
                href={`/dashboard/help/docs/${page.slug}`}
                prefetch={false}
              >
                {copy.moreButton}
              </Link>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
