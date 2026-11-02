<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\TenderTechnicalAssessmentWorkspace;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class RecordTenderTechnicalAssessmentController extends Controller
{
    public function __invoke(Request $request, string $tenderId, string $bidId, TenderTechnicalAssessmentWorkspace $workspace): JsonResponse
    {
        $keys = ['package_version', 'configuration_version', 'bid_version', 'scores'];
        if (array_diff(array_keys($request->all()), $keys) !== []) {
            return response()->json(['error' => ['code' => 'INVALID_REQUEST']], 422);
        }
        $input = $request->validate([
            'package_version' => ['required', 'integer', 'min:1'],
            'configuration_version' => ['required', 'integer', 'min:1'],
            'bid_version' => ['required', 'integer', 'min:1'],
            'scores' => ['required', 'array', 'min:1'],
            'scores.*.criterion_id' => ['required', 'string', 'min:1', 'max:80'],
            'scores.*.score' => ['required', 'numeric', 'min:0', 'max:1000000'],
            'scores.*.evidence_file_version_id' => ['present', 'nullable', 'uuid'],
            'scores.*.rationale' => ['present', 'nullable', 'string', 'max:4000'],
        ]);
        foreach ($input['scores'] as $score) {
            if (array_diff(array_keys($score), ['criterion_id', 'score', 'evidence_file_version_id', 'rationale']) !== []) {
                return response()->json(['error' => ['code' => 'INVALID_REQUEST']], 422);
            }
        }
        $user = $request->user();
        $commandId = $request->header('Idempotency-Key');
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'UNAUTHENTICATED']], 401);
        }
        if (! is_string($commandId) || ! preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId)) {
            return response()->json(['error' => ['code' => 'INVALID_IDEMPOTENCY_KEY']], 422);
        }
        $result = $workspace->record($user, $tenderId, $bidId, $commandId, $input);

        return match ($result['status']) {
            'created' => response()->json(['data' => $result['data']], 201),
            'replayed' => response()->json(['data' => $result['data']]),
            'denied' => response()->json(['error' => ['code' => 'FORBIDDEN']], 403),
            'inaccessible' => response()->json(['error' => ['code' => 'TENDER_NOT_FOUND']], 404),
            'stale' => response()->json(['error' => ['code' => 'STALE_TENDER_VERSION']], 409),
            'invalid' => response()->json(['error' => ['code' => 'INVALID_ASSESSMENT']], 422),
            'retry-conflict' => response()->json(['error' => ['code' => 'COMMAND_ID_REUSED']], 409),
            default => response()->json(['error' => ['code' => 'SOURCE_UNAVAILABLE']], 503),
        };
    }
}
