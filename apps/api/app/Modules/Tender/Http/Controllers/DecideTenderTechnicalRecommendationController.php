<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\TenderTechnicalRecommendationWorkflow;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class DecideTenderTechnicalRecommendationController extends Controller
{
    public function __invoke(Request $request, string $tenderId, string $recommendationId, TenderTechnicalRecommendationWorkflow $workflow): JsonResponse
    {
        if (array_diff(array_keys($request->all()), ['package_version', 'configuration_version', 'decision', 'rationale']) !== []) {
            return response()->json(['error' => ['code' => 'INVALID_REQUEST']], 422);
        }
        $input = $request->validate([
            'package_version' => ['required', 'integer', 'min:1'],
            'configuration_version' => ['required', 'integer', 'min:1'],
            'decision' => ['required', 'in:approved,returned,rejected'],
            'rationale' => ['required', 'string', 'min:1', 'max:4000'],
        ]);
        $user = $request->user();
        $commandId = $request->header('Idempotency-Key');
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'UNAUTHENTICATED']], 401);
        }
        if (! is_string($commandId) || ! preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId)) {
            return response()->json(['error' => ['code' => 'INVALID_IDEMPOTENCY_KEY']], 422);
        }
        $result = $workflow->decide($user, $tenderId, $recommendationId, $commandId, $input);

        return match ($result['status']) {
            'decided', 'replayed' => response()->json(['data' => $result['data']]),
            'denied' => response()->json(['error' => ['code' => 'FORBIDDEN']], 403),
            'self-approval' => response()->json(['error' => ['code' => 'SEPARATION_OF_DUTIES_REQUIRED']], 403),
            'inaccessible' => response()->json(['error' => ['code' => 'RECOMMENDATION_NOT_FOUND']], 404),
            'stale' => response()->json(['error' => ['code' => 'STALE_TENDER_VERSION']], 409),
            'already-decided' => response()->json(['error' => ['code' => 'RECOMMENDATION_ALREADY_DECIDED']], 409),
            'retry-conflict' => response()->json(['error' => ['code' => 'COMMAND_ID_REUSED']], 409),
            default => response()->json(['error' => ['code' => 'SOURCE_UNAVAILABLE']], 503),
        };
    }
}
