<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\ListSiteContractorDrawingEscalations;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListSiteContractorDrawingEscalationsController extends Controller
{
    public function __invoke(Request $request, string $contractId, ListSiteContractorDrawingEscalations $escalations): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->notFound();
        }

        $result = $escalations->list($user, $contractId);

        return $result['status'] === 'ready'
            ? response()->json(['data' => ['items' => $result['items']]])
            : $this->notFound();
    }

    private function notFound(): JsonResponse
    {
        return response()->json(['error' => ['code' => 'DRAWING_ESCALATIONS_NOT_FOUND', 'message' => 'Drawing escalation history is unavailable for the current account.', 'retryable' => false]], 404);
    }
}
