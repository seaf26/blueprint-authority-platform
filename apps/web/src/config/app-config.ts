import packageJson from "../../package.json";

const currentYear = new Date().getFullYear();

export const APP_CONFIG = {
  name: "Blueprint Authority",
  /** Public address used for share links and the sitemap. Set NEXT_PUBLIC_SITE_URL when deployed. */
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  version: packageJson.version,
  copyright: `© ${currentYear}, Blueprint Authority.`,
  meta: {
    title: "Blueprint Authority | Construction Project Delivery",
    description:
      "One shared record for construction projects: owners, design consultants and contractors run setup, design, tender, contract, site and payment in one place.",
  },
};
