import packageJson from "../../package.json";

const currentYear = new Date().getFullYear();

export const APP_CONFIG = {
  name: "Blueprint Authority",
  version: packageJson.version,
  copyright: `© ${currentYear}, Blueprint Authority.`,
  meta: {
    title: "Blueprint Authority | Construction Project Delivery",
    description: "Project, tender, design, and site workflows for construction delivery teams.",
  },
};
