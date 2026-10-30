<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\TenderTechnicalAssessmentWorkspace;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ReadTenderTechnicalAssessmentWorkspaceController extends Controller
{
    public function __invoke(Request $request, string $tenderId, TenderTechnicalAssessmentWorkspace $workspace): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'UNAUTHENTICATED']], 401);
        }
        $result = $workspace->read($user, $tenderId);

        return match ($result['status']) {
            'ready' => response()->json(['data' => $result['data']]),
            'denied' => response()->json(['error' => ['code' => 'FORBIDDEN']], 403),
            'inaccessible' => response()->json(['error' => ['code' => 'TENDER_NOT_FOUND']], 404),
            default => response()->json(['error' => ['code' => 'SOURCE_UNAVAILABLE']], 503),
        };
    }
}
