<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\ReadScopedSiteRfi;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ReadScopedSiteRfiController extends Controller
{
    public function __invoke(Request $request, string $rfiId, ReadScopedSiteRfi $read): JsonResponse
    {
        $user = $request->user();
        $projectId = $request->query('projectId');
        $contractId = $request->query('contractId');
        if (! $user instanceof User || ! is_string($projectId) || ! is_string($contractId)) {
            return response()->json(['error' => ['code' => 'RFI_NOT_FOUND', 'message' => 'RFI not found.', 'retryable' => false]], 404);
        } $result = $read->read($user, $projectId, $contractId, $rfiId);

        return $result['status'] === 'ready' ? response()->json(['data' => $result['rfi']]) : response()->json(['error' => ['code' => 'RFI_NOT_FOUND', 'message' => 'RFI not found.', 'retryable' => false]], 404);
    }
}
