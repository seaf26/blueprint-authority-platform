<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\RaiseManualSiteNcr;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Owner request 20 Dec 2026: which disciplines the current person may raise a manual NCR in (none hides the form). */
final class SiteNcrRaiseOptionsController extends Controller
{
    public function __invoke(Request $request, string $contractId, RaiseManualSiteNcr $raise): JsonResponse
    {
        $user = $request->user();
        $disciplines = $user instanceof User ? $raise->raisableDisciplines($user, $contractId) : [];

        return response()->json(['data' => ['disciplines' => $disciplines]])->header('Cache-Control', 'private, no-store');
    }
}
