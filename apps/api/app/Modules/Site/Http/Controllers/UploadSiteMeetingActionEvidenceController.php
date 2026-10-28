<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\UploadSiteMeetingActionEvidence;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class UploadSiteMeetingActionEvidenceController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $meetingMinutesId, string $actionId, UploadSiteMeetingActionEvidence $upload): JsonResponse
    {
        $user = $request->user();
        $commandId = $request->header('Idempotency-Key');
        if (! $user instanceof User || ! is_string($commandId) || ! preg_match('/^[0-9a-f-]{36}$/i', $commandId)
            || array_keys($request->all()) !== ['file']) {
            return $this->error('INVALID_REQUEST', 'One evidence file and UUID Idempotency-Key are required.', 422);
        }
        $validator = Validator::make($request->all(), ['file' => ['required', 'file', 'max:20480']]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 'The action evidence upload is invalid.', 422);
        }
        $result = $upload->execute($user, $contractId, $meetingMinutesId, $actionId, $commandId, $validator->validated()['file']);

        return match ($result['status']) {
            'committed' => response()->json(['data' => ['fileVersionId' => $result['result']['file_version_id']]], 201),
            'replayed' => response()->json(['data' => ['fileVersionId' => $result['result']['file_version_id']]], 200),
            'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 'The Idempotency-Key was used for different evidence bytes.', 409),
            default => $this->error('ACTION_EVIDENCE_NOT_FOUND', 'The assigned open action is not available.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
