<?php

namespace App\Modules\Site\Contracts;

/**
 * How Design's packages reach Site's trades (Owner decision 2026-12-07). Design records disciplines as codes
 * (architectural, structural, mep, low-current, civil); Site, its API contract and discipline grants use
 * Architectural, Structural, Mechanical, Electrical and Plumbing.
 *
 * An MEP package is issued as one set of drawings but inspected on site by separate trades, so one MEP drawing or
 * BOQ line may be used by Mechanical, Electrical and Plumbing work. Low current is electrical work; civil works are
 * inspected with Structural. A Site trade name maps only to itself.
 */
final class SiteDisciplineMap
{
    public const SITE_DISCIPLINES = ['Architectural', 'Structural', 'Mechanical', 'Electrical', 'Plumbing'];

    private const DESIGN_TO_SITE = [
        'architectural' => ['Architectural'],
        'structural' => ['Structural'],
        'mep' => ['Mechanical', 'Electrical', 'Plumbing'],
        'low-current' => ['Electrical'],
        'civil' => ['Structural'],
    ];

    /** @return list<string> the Site trades a Design code or Site trade may be used for; empty when unknown. */
    public static function siteDisciplines(string $discipline): array
    {
        if (in_array($discipline, self::SITE_DISCIPLINES, true)) {
            return [$discipline];
        }

        return self::DESIGN_TO_SITE[$discipline] ?? [];
    }

    /** The single Site trade for a one-to-one Design code; MEP and unknown codes are returned unchanged. */
    public static function singleSiteDiscipline(string $discipline): string
    {
        $trades = self::siteDisciplines($discipline);

        return count($trades) === 1 ? $trades[0] : $discipline;
    }

    /** Whether a source (approved design revision or contract BOQ line) may be used for the given Site trade. */
    public static function covers(string $sourceDiscipline, string $siteDiscipline): bool
    {
        return in_array($siteDiscipline, self::SITE_DISCIPLINES, true)
            && in_array($siteDiscipline, self::siteDisciplines($sourceDiscipline), true);
    }
}
