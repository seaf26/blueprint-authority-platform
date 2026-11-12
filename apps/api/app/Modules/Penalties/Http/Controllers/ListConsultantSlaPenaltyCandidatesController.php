<?php

namespace App\Modules\Penalties\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Penalties\Services\ListConsultantSlaPenaltyCandidates;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ListConsultantSlaPenaltyCandidatesController extends Controller
{
    public function __invoke(Request $request, string $contractId, ListConsultantSlaPenaltyCandidates $read): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->notFound();
        }

        $page = filter_var($request->query('page', '1'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 100000]]);
        if ($page === false) {
            return response()->json(['error' => ['code' => 'VALIDATION_FAILED', 'message' => 'The request is invalid.', 'retryable' => false]], 422);
        }

        $result = $read->execute($user, $contractId, $page);
        if ($result['status'] !== 'ready') {
            return $result['status'] === 'unavailable'
                ? response()->json(['error' => ['code' => 'SOURCE_UNAVAILABLE', 'message' => 'Penalty candidate sources are unavailable.', 'retryable' => true]], 503)
                : $this->notFound();
        }

        return response()->json([
            'data' => ['items' => $result['items']],
            'meta' => ['page' => $result['page'], 'has_more' => $result['has_more'], 'correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toISOString()],
        ]);
    }

    private function notFound(): JsonResponse
    {
        return response()->json(['error' => ['code' => 'CONTRACT_NOT_FOUND', 'message' => 'Contract not found.', 'retryable' => false]], 404);
    }
}
