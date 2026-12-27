import type { ReactNode } from "react";

import Image from "next/image";
import Link from "next/link";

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
        <Link className="text-foreground underline underline-offset-4" href={`${basePath}/${link[2]}`} key={index}>
          {link[1]}
        </Link>
      );
    }
    return part;
  });
}

function Block({ block, basePath }: { block: DocBlock; basePath: string }) {
  switch (block.kind) {
    case "heading": {
      const Tag = block.level === 2 ? "h2" : "h3";
      const size = block.level === 2 ? "mt-6 text-2xl" : "mt-3 text-lg";
      return (
        <Tag className={`${size} scroll-mt-28 font-semibold`} id={block.id}>
          <a className="hover:underline" href={`#${block.id}`}>
            {block.text}
          </a>
        </Tag>
      );
    }
    case "paragraph":
      return <p>{inline(block.text, basePath)}</p>;
    case "note":
      return <p className="bg-muted/40 rounded-md border-s-4 px-4 py-3">{inline(block.text, basePath)}</p>;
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
        <a className="block overflow-hidden rounded-md border" href={block.src} rel="noreferrer" target="_blank">
          <Image alt={block.alt} className="h-auto w-full" height={800} src={block.src} width={1280} />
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
  const headings = page.blocks.filter((block) => block.kind === "heading");
  // A long page lists its main sections only, so the contents stay short enough to scan.
  const sections = headings.length > 20 ? headings.filter((block) => block.level === 2) : headings;
  const position = DOC_SLUGS.indexOf(page.slug);
  const neighbours = [
    { label: copy.previous, slug: DOC_SLUGS[position - 1], side: "text-start" },
    { label: copy.next, slug: DOC_SLUGS[position + 1], side: "text-end ms-auto" },
  ];

  return (
    <div
      className="grid gap-8 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-12"
      dir={locale === "ar" ? "rtl" : "ltr"}
      lang={locale}
    >
      <aside className={`lg:sticky ${menuTop} lg:max-h-[calc(100svh-8rem)] lg:self-start lg:overflow-y-auto lg:pe-2`}>
        <DocsSidebar basePath={basePath} current={page.slug} groups={docIndex(locale, full)} labels={copy} />
      </aside>
      <article className="text-muted-foreground flex w-full max-w-3xl flex-col gap-4 text-base leading-7">
        <h1 className="text-foreground text-4xl font-semibold">{page.title}</h1>
        {sections.length > 0 ? (
          <nav aria-label={copy.onThisPage} className="border-s ps-4 text-sm">
            <ul className="flex flex-col">
              {sections.map((section) => (
                <li className={section.level === 3 ? "ps-4" : undefined} key={section.id}>
                  <a className="hover:text-foreground block py-1" href={`#${section.id}`}>
                    {section.text}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        <div className="[&_h2]:text-foreground [&_h3]:text-foreground flex flex-col gap-4">
          {page.blocks.map((block, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a page's blocks never move.
            <Block basePath={basePath} block={block} key={index} />
          ))}
        </div>
        <nav className="mt-8 flex gap-4 border-t pt-6">
          {neighbours.map((neighbour) =>
            neighbour.slug ? (
              <Link
                className={`${neighbour.side} flex min-h-11 flex-col`}
                href={`${basePath}/${neighbour.slug}`}
                key={neighbour.slug}
                prefetch={false}
              >
                <span className="text-xs">{neighbour.label}</span>
                <span className="text-foreground font-medium">{docPage(locale, neighbour.slug)?.title}</span>
              </Link>
            ) : null,
          )}
        </nav>
      </article>
    </div>
  );
}
