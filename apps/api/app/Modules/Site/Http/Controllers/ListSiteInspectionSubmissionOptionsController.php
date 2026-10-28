<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\SiteInspectionSubmissionOptions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListSiteInspectionSubmissionOptionsController extends Controller
{
    public function __invoke(Request $request, string $contractId, SiteInspectionSubmissionOptions $options): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'FORBIDDEN', 'message' => 'Current Contractor authority is required.', 'retryable' => false]], 403);
        }
        $result = $options->list($user, $contractId);
        if ($result['status'] !== 'ready') {
            return response()->json(['error' => ['code' => 'INSPECTION_OPTIONS_NOT_FOUND', 'message' => 'Inspection sources are unavailable for the current account.', 'retryable' => false]], 404);
        }

        return response()->json(['data' => ['items' => $result['items'], 'redoNcrs' => $result['redo_ncrs'], 'rfiAnswers' => $result['rfi_answers']]]);
    }
}
