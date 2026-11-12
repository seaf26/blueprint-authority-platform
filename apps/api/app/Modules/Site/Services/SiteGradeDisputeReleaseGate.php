<?php

namespace App\Modules\Site\Services;

use Illuminate\Support\Facades\DB;

/** Fail-closed gate for dependent Site inspections whose predecessor has an unresolved dispute. */
final class SiteGradeDisputeReleaseGate
{
    /** @phpstan-impure */
    public static function allows(object $inspection): bool
    {
        $predecessorId = $inspection->predecessor_inspection_request_id ?? null;
        if (! is_string($predecessorId)) {
            return true;
        }
        $dispute = DB::table('site_grade_disputes')->where('inspection_request_id', $predecessorId)->first();
        if ($dispute === null) {
            return true;
        }

        $release = DB::table('site_grade_dispute_actions as release')
            ->join('site_grade_dispute_actions as final', 'release.prior_action_id', '=', 'final.id')
            ->where('release.action_type', 'release')
            ->where('release.grade_dispute_id', $dispute->id)
            ->where('release.dependent_inspection_request_id', $inspection->id)
            ->where('final.action_type', 'decision')
            ->where('final.is_final', true)
            ->first(['release.dependent_inspection_business_version']);

        if ($release === null) {
            return false;
        }

        // The exact version in the release is the authorization anchor. The
        // same dependent inspection then advances through its guarded evidence,
        // resubmission, claim, and grade transitions; each legitimately bumps
        // business_version, so later lifecycle steps must remain released.
        return (int) $inspection->business_version >= (int) $release->dependent_inspection_business_version;
    }
}
