<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\UploadGradeCCorrectionEvidence;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class UploadGradeCCorrectionEvidenceController extends Controller
{
    public function __invoke(Request $request, string $inspectionRequestId, UploadGradeCCorrectionEvidence $upload): JsonResponse
    {
        $user = $request->user();
        $commandId = $request->header('Idempotency-Key');
        $input = $request->all();
        if (! $user instanceof User || ! is_string($commandId) || strlen($commandId) < 3 || strlen($commandId) > 128 || array_keys($input) !== ['file']) {
            return $this->error('INVALID_REQUEST', 'One correction evidence file and an Idempotency-Key are required.', 422);
        }
        $validator = Validator::make($input, ['file' => ['required', 'file']]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 'One correction evidence file is required.', 422);
        }
        $result = $upload->execute($user, $inspectionRequestId, $commandId, $validator->validated()['file']);

        return match ($result['status']) {
            'committed' => response()->json(['data' => ['file_version_id' => $result['result']['file_version_id']]], 201),
            'replayed' => response()->json(['data' => ['file_version_id' => $result['result']['file_version_id']]], 200),
            'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 'The Idempotency-Key was used for different evidence bytes.', 409),
            'inaccessible' => $this->error('INSPECTION_REQUEST_NOT_FOUND', 'The correction follow-up was not found.', 404),
            'release-required' => $this->error('INSPECTION_RELEASE_REQUIRED', 'The predecessor dispute has no recorded authorized release for this dependent inspection.', 409),
            default => $this->error('FORBIDDEN', 'Current Contractor authority is required.', 403),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
