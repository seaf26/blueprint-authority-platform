export function hasValidSiteQualitySeverityLabelLength(label) {
  return Array.from(label).length <= 32;
}
