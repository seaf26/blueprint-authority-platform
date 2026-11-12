<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\UploadIpcQuantityDecisionEvidence;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class UploadIpcQuantityDecisionEvidenceController extends Controller
{
    public function qs(Request $request, string $contractId, string $claimId, string $lineId, UploadIpcQuantityDecisionEvidence $upload): JsonResponse
    {
        return $this->run($request, fn (User $user, string $commandId, $file) => $upload->forQs($user, $contractId, $claimId, $lineId, $commandId, $file));
    }

    public function re(Request $request, string $contractId, string $disputeId, UploadIpcQuantityDecisionEvidence $upload): JsonResponse
    {
        return $this->run($request, fn (User $user, string $commandId, $file) => $upload->forRe($user, $contractId, $disputeId, $commandId, $file));
    }

    private function run(Request $request, callable $execute): JsonResponse
    {
        $user = $request->user();
        $commandId = $request->header('Idempotency-Key');
        if (! $user instanceof User || ! is_string($commandId) || ! preg_match('/^[0-9a-f-]{36}$/i', $commandId)
            || array_keys($request->all()) !== ['file'] || Validator::make($request->all(), ['file' => ['required', 'file', 'max:20480']])->fails()) {
            return $this->error('INVALID_REQUEST', 'One evidence file and UUID Idempotency-Key are required.', 422);
        }
        $result = $execute($user, $commandId, $request->file('file'));

        return match ($result['status']) {
            'committed' => response()->json(['data' => ['fileVersionId' => $result['result']['file_version_id']]], 201)->header('Cache-Control', 'private, no-store'),
            'replayed' => response()->json(['data' => ['fileVersionId' => $result['result']['file_version_id']]], 200)->header('Cache-Control', 'private, no-store'),
            'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 'The Idempotency-Key was used for different evidence bytes.', 409),
            default => $this->error('EVIDENCE_SCOPE_UNAVAILABLE', 'The current exact Contract evidence owner is unavailable.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status)->header('Cache-Control', 'private, no-store');
    }
}
