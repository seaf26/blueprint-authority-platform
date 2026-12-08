// Sidebar Variant
const SIDEBAR_VARIANT_OPTIONS = [
  { label: "Sidebar", value: "sidebar" },
  { label: "Inset", value: "inset" },
  { label: "Floating", value: "floating" },
] as const;
export const SIDEBAR_VARIANT_VALUES = SIDEBAR_VARIANT_OPTIONS.map((v) => v.value);
export type SidebarVariant = (typeof SIDEBAR_VARIANT_VALUES)[number];

// Sidebar Collapsible
const SIDEBAR_COLLAPSIBLE_OPTIONS = [
  { label: "Icon", value: "icon" },
  { label: "Offcanvas", value: "offcanvas" },
] as const;
export const SIDEBAR_COLLAPSIBLE_VALUES = SIDEBAR_COLLAPSIBLE_OPTIONS.map((v) => v.value);
export type SidebarCollapsible = (typeof SIDEBAR_COLLAPSIBLE_VALUES)[number];

// Content Layout
const CONTENT_LAYOUT_OPTIONS = [
  { label: "Centered", value: "centered" },
  { label: "Full Width", value: "full-width" },
] as const;
export const CONTENT_LAYOUT_VALUES = CONTENT_LAYOUT_OPTIONS.map((v) => v.value);
export type ContentLayout = (typeof CONTENT_LAYOUT_VALUES)[number];

// Navbar Style
const NAVBAR_STYLE_OPTIONS = [
  { label: "Sticky", value: "sticky" },
  { label: "Scroll", value: "scroll" },
] as const;
export const NAVBAR_STYLE_VALUES = NAVBAR_STYLE_OPTIONS.map((v) => v.value);
export type NavbarStyle = (typeof NAVBAR_STYLE_VALUES)[number];

// Corner style ("preset" keeps the colour theme's own roundness)
const CORNER_STYLE_OPTIONS = [
  { label: "Theme", value: "preset" },
  { label: "Sharp", value: "sharp" },
  { label: "Soft", value: "soft" },
  { label: "Round", value: "round" },
] as const;
export const CORNER_STYLE_VALUES = CORNER_STYLE_OPTIONS.map((v) => v.value);
export type CornerStyle = (typeof CORNER_STYLE_VALUES)[number];

// Sidebar colour
const SIDEBAR_TONE_OPTIONS = [
  { label: "Plain", value: "plain" },
  { label: "Tinted", value: "tinted" },
  { label: "Bold", value: "bold" },
] as const;
export const SIDEBAR_TONE_VALUES = SIDEBAR_TONE_OPTIONS.map((v) => v.value);
export type SidebarTone = (typeof SIDEBAR_TONE_VALUES)[number];
