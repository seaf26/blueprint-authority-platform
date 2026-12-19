"use client";

import { Check, Palette } from "lucide-react";
import { useShallow } from "zustand/react/shallow";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { fontOptions } from "@/lib/fonts/registry";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { PREFERENCE_REGISTRY } from "@/lib/preferences/preferences-config";
import { THEME_PRESET_OPTIONS } from "@/lib/preferences/theme";
import { usePreferencesStore } from "@/stores/preferences/preferences-provider";

export function LayoutControls({ locale, showLabel = false }: { locale: DashboardLocale; showLabel?: boolean }) {
  const copy = dashboardMessages[locale].preferences;
  const { values, resolvedThemeMode, setPreference, resetPreferences } = usePreferencesStore(
    useShallow((state) => ({
      values: state.values,
      resolvedThemeMode: state.resolvedThemeMode,
      setPreference: state.setPreference,
      resetPreferences: state.resetPreferences,
    })),
  );

  const {
    theme_mode: themeMode,
    theme_preset: themePreset,
    corner_style: cornerStyle,
    sidebar_tone: sidebarTone,
    content_layout: contentLayout,
    navbar_style: navbarStyle,
    sidebar_variant: variant,
    sidebar_collapsible: collapsible,
    font,
  } = values;

  const onThemePresetChange = (value: string) => {
    const preset = PREFERENCE_REGISTRY.theme_preset.values.find((preset) => preset === value);
    if (!preset) return;
    setPreference("theme_preset", preset);
  };

  const onCornerStyleChange = (value: string) => {
    const style = PREFERENCE_REGISTRY.corner_style.values.find((style) => style === value);
    if (!style) return;
    setPreference("corner_style", style);
  };

  const onSidebarToneChange = (value: string) => {
    const tone = PREFERENCE_REGISTRY.sidebar_tone.values.find((tone) => tone === value);
    if (!tone) return;
    setPreference("sidebar_tone", tone);
  };

  const onThemeModeChange = (value: string) => {
    const mode = PREFERENCE_REGISTRY.theme_mode.values.find((mode) => mode === value);
    if (!mode) return;
    setPreference("theme_mode", mode);
  };

  const onContentLayoutChange = (value: string) => {
    const layout = PREFERENCE_REGISTRY.content_layout.values.find((layout) => layout === value);
    if (!layout) return;
    setPreference("content_layout", layout);
  };

  const onNavbarStyleChange = (value: string) => {
    const style = PREFERENCE_REGISTRY.navbar_style.values.find((style) => style === value);
    if (!style) return;
    setPreference("navbar_style", style);
  };

  const onSidebarStyleChange = (value: string) => {
    const variant = PREFERENCE_REGISTRY.sidebar_variant.values.find((variant) => variant === value);
    if (!variant) return;
    setPreference("sidebar_variant", variant);
  };

  const onSidebarCollapseModeChange = (value: string) => {
    const collapsible = PREFERENCE_REGISTRY.sidebar_collapsible.values.find((collapsible) => collapsible === value);
    if (!collapsible) return;
    setPreference("sidebar_collapsible", collapsible);
  };

  const onFontChange = (value: string) => {
    const font = PREFERENCE_REGISTRY.font.values.find((font) => font === value);
    if (!font) return;
    setPreference("font", font);
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button aria-label={copy.appearanceButton} size="sm" variant="outline">
          <Palette aria-hidden="true" />
          <span className={showLabel ? undefined : "hidden sm:inline"}>{copy.appearanceButton}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="max-h-[min(80vh,40rem)] w-80 overflow-y-auto">
        <div className="flex flex-col gap-5">
          <div className="space-y-1.5">
            <h4 className="font-medium text-sm leading-none">{copy.title}</h4>
            <p className="text-muted-foreground text-xs">{copy.description}</p>
          </div>
          <div className="space-y-3 **:data-[slot=toggle-group]:w-full **:data-[slot=toggle-group-item]:flex-1 **:data-[slot=toggle-group-item]:text-xs">
            <div className="space-y-1">
              <Label className="font-medium text-xs">{copy.themeMode}</Label>
              <ToggleGroup
                size="sm"
                spacing={0}
                variant="outline"
                type="single"
                value={themeMode}
                onValueChange={onThemeModeChange}
              >
                <ToggleGroupItem value="light" aria-label={copy.light}>
                  {copy.light}
                </ToggleGroupItem>
                <ToggleGroupItem value="dark" aria-label={copy.dark}>
                  {copy.dark}
                </ToggleGroupItem>
                <ToggleGroupItem value="system" aria-label={copy.system}>
                  {copy.system}
                </ToggleGroupItem>
              </ToggleGroup>
            </div>

            <fieldset className="space-y-1.5">
              <legend className="mb-1.5 font-medium text-xs">{copy.colorTheme}</legend>
              <div className="grid grid-cols-4 gap-1.5">
                {THEME_PRESET_OPTIONS.map((preset) => {
                  const selected = preset.value === themePreset;
                  const name = copy.presetNames[preset.value];
                  return (
                    <button
                      key={preset.value}
                      type="button"
                      aria-pressed={selected}
                      aria-label={name}
                      title={name}
                      onClick={() => onThemePresetChange(preset.value)}
                      className={`flex flex-col items-center gap-1 rounded-md border p-1.5 text-[10px] leading-tight transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${selected ? "border-primary bg-accent" : ""}`}
                    >
                      <span
                        className="flex size-6 items-center justify-center rounded-full shadow-sm ring-1 ring-black/10"
                        style={{
                          backgroundColor: resolvedThemeMode === "dark" ? preset.primary.dark : preset.primary.light,
                        }}
                      >
                        {selected ? <Check className="size-3.5 text-white mix-blend-difference" /> : null}
                      </span>
                      <span className="line-clamp-2 w-full break-words text-center">{name}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <div className="space-y-1">
              <Label className="font-medium text-xs">{copy.cornerStyle}</Label>
              <ToggleGroup
                size="sm"
                spacing={0}
                variant="outline"
                type="single"
                value={cornerStyle}
                onValueChange={onCornerStyleChange}
              >
                <ToggleGroupItem value="preset" aria-label={copy.cornerPreset}>
                  {copy.cornerPreset}
                </ToggleGroupItem>
                <ToggleGroupItem value="sharp" aria-label={copy.cornerSharp}>
                  {copy.cornerSharp}
                </ToggleGroupItem>
                <ToggleGroupItem value="soft" aria-label={copy.cornerSoft}>
                  {copy.cornerSoft}
                </ToggleGroupItem>
                <ToggleGroupItem value="round" aria-label={copy.cornerRound}>
                  {copy.cornerRound}
                </ToggleGroupItem>
              </ToggleGroup>
            </div>

            <div className="space-y-1">
              <Label className="font-medium text-xs">{copy.sidebarTone}</Label>
              <ToggleGroup
                size="sm"
                spacing={0}
                variant="outline"
                type="single"
                value={sidebarTone}
                onValueChange={onSidebarToneChange}
              >
                <ToggleGroupItem value="plain" aria-label={copy.tonePlain}>
                  {copy.tonePlain}
                </ToggleGroupItem>
                <ToggleGroupItem value="tinted" aria-label={copy.toneTinted}>
                  {copy.toneTinted}
                </ToggleGroupItem>
                <ToggleGroupItem value="bold" aria-label={copy.toneBold}>
                  {copy.toneBold}
                </ToggleGroupItem>
              </ToggleGroup>
            </div>

            <div className="space-y-1">
              <Label className="font-medium text-xs">{copy.fonts}</Label>
              <Select value={font} onValueChange={onFontChange}>
                <SelectTrigger size="sm" className="w-full text-xs">
                  <SelectValue placeholder={copy.selectFont} />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {fontOptions.map((font) => (
                      <SelectItem key={font.key} className="text-xs" value={font.key}>
                        {font.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="font-medium text-xs">{copy.pageLayout}</Label>
              <ToggleGroup
                size="sm"
                spacing={0}
                variant="outline"
                type="single"
                value={contentLayout}
                onValueChange={onContentLayoutChange}
              >
                <ToggleGroupItem value="centered" aria-label={copy.centered}>
                  {copy.centered}
                </ToggleGroupItem>
                <ToggleGroupItem value="full-width" aria-label={copy.fullWidth}>
                  {copy.fullWidth}
                </ToggleGroupItem>
              </ToggleGroup>
            </div>

            <div className="space-y-1">
              <Label className="font-medium text-xs">{copy.navbarBehavior}</Label>
              <ToggleGroup
                size="sm"
                spacing={0}
                variant="outline"
                type="single"
                value={navbarStyle}
                onValueChange={onNavbarStyleChange}
              >
                <ToggleGroupItem value="sticky" aria-label={copy.sticky}>
                  {copy.sticky}
                </ToggleGroupItem>
                <ToggleGroupItem value="scroll" aria-label={copy.scroll}>
                  {copy.scroll}
                </ToggleGroupItem>
              </ToggleGroup>
            </div>

            <div className="space-y-1">
              <Label className="font-medium text-xs">{copy.sidebarStyle}</Label>
              <ToggleGroup
                size="sm"
                spacing={0}
                variant="outline"
                type="single"
                value={variant}
                onValueChange={onSidebarStyleChange}
              >
                <ToggleGroupItem value="inset" aria-label={copy.inset}>
                  {copy.inset}
                </ToggleGroupItem>
                <ToggleGroupItem value="sidebar" aria-label={copy.sidebar}>
                  {copy.sidebar}
                </ToggleGroupItem>
                <ToggleGroupItem value="floating" aria-label={copy.floating}>
                  {copy.floating}
                </ToggleGroupItem>
              </ToggleGroup>
            </div>

            <div className="space-y-1">
              <Label className="font-medium text-xs">{copy.sidebarCollapse}</Label>
              <ToggleGroup
                size="sm"
                spacing={0}
                variant="outline"
                type="single"
                value={collapsible}
                onValueChange={onSidebarCollapseModeChange}
              >
                <ToggleGroupItem value="icon" aria-label={copy.icon}>
                  {copy.icon}
                </ToggleGroupItem>
                <ToggleGroupItem value="offcanvas" aria-label={copy.offcanvas}>
                  {copy.offcanvas}
                </ToggleGroupItem>
              </ToggleGroup>
            </div>

            <p className="text-muted-foreground text-xs">{copy.savedOnDevice}</p>
            <Button type="button" size="sm" variant="outline" className="w-full text-xs" onClick={resetPreferences}>
              {copy.reset}
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
