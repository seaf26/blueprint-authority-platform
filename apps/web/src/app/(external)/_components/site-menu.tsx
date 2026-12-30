"use client";

import { type ReactNode, useEffect, useId, useState } from "react";

import { usePathname } from "next/navigation";

import styles from "../landing.module.css";

/**
 * On a phone the page links and buttons fold behind one Menu button; on a wide screen the button is hidden and
 * the links sit in the header as before.
 */
export function SiteMenu({
  menuLabel,
  closeLabel,
  children,
}: {
  menuLabel: string;
  closeLabel: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const pathname = usePathname();

  // Going to another page closes the menu.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the path is the trigger.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        aria-controls={panelId}
        aria-expanded={open}
        className={`${styles.label} ${styles.menuButton}`}
        onClick={() => setOpen((value) => !value)}
        type="button"
      >
        <span aria-hidden="true" className={styles.menuIcon} data-open={open} />
        {open ? closeLabel : menuLabel}
      </button>
      <div className={styles.menuPanel} data-open={open} id={panelId}>
        {children}
      </div>
    </>
  );
}
