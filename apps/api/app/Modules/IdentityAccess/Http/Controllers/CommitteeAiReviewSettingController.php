<?php

namespace App\Modules\IdentityAccess\Http\Controllers;

use App\Modules\IdentityAccess\Services\OnboardingAdministration;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** The Role access switch: may committee members, not only the chair, use the AI price review? */
final class CommitteeAiReviewSettingController
{
    public function __invoke(Request $request, OnboardingAdministration $administration): JsonResponse
    {
        $input = $request->validate(['enabled' => ['required', 'boolean']]);
        $admin = $administration->companyAdministrator($request->user());
        if ($admin === null || ! in_array('Owner', $admin->company->company_types, true)) {
            return response()->json(['error' => ['code' => 'FORBIDDEN', 'message' => 'Only an owner company administrator can change this.']], 403);
        }
        DB::table('companies')->where('id', $admin->company_id)->update(['committee_members_ai_review' => (bool) $input['enabled']]);

        return response()->json(['data' => ['enabled' => (bool) $input['enabled']]]);
    }
}
