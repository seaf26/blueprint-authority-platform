"use client";

import { useEffect, useState } from "react";

type Section = { id: string; level: 2 | 3; text: string };

/** The "on this page" list. It marks the section being read. */
export function DocsContents({ sections }: { sections: Section[] }) {
  const [current, setCurrent] = useState(sections[0]?.id);

  useEffect(() => {
    const update = () => {
      // The last heading that has passed the top quarter of the screen is the one being read.
      const passed = sections.filter(
        ({ id }) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) < window.innerHeight / 4,
      );
      setCurrent((passed.at(-1) ?? sections[0])?.id);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [sections]);

  return (
    <ul className="flex flex-col border-s">
      {sections.map((section) => (
        <li key={section.id}>
          <a
            aria-current={section.id === current ? "location" : undefined}
            className={`hover:text-(--docs-link) aria-[current=location]:border-(--docs-link) aria-[current=location]:text-(--docs-link) -ms-px block border-s-2 border-transparent py-1 transition-colors aria-[current=location]:font-semibold ${section.level === 3 ? "ps-7" : "ps-3"}`}
            href={`#${section.id}`}
          >
            {section.text}
          </a>
        </li>
      ))}
    </ul>
  );
}
