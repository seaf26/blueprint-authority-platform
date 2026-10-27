<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\UploadSiteInspectionEvidence;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class UploadSiteInspectionEvidenceController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $inspectionRequestId, UploadSiteInspectionEvidence $upload): JsonResponse
    {
        $user = $request->user();
        $commandId = $request->header('Idempotency-Key');
        $input = $request->all();
        $keys = array_keys($input);
        sort($keys);
        if (! $user instanceof User || ! is_string($commandId) || strlen($commandId) < 3 || strlen($commandId) > 128
            || $keys !== ['drawingBusinessVersion', 'drawingId', 'file', 'workItemId']) {
            return $this->error('INVALID_REQUEST', 'One file, current work item, approved drawing and Idempotency-Key are required.', 422);
        }
        $validator = Validator::make($input, [
            'file' => ['required', 'file', 'mimetypes:image/jpeg,image/png,image/webp', 'max:20480'],
            'workItemId' => ['required', 'uuid'],
            'drawingId' => ['required', 'uuid'],
            'drawingBusinessVersion' => ['required', 'integer', 'min:1'],
        ]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 'The inspection evidence upload is invalid.', 422);
        }
        $result = $upload->execute($user, $contractId, $inspectionRequestId, $input['workItemId'], $input['drawingId'], (int) $input['drawingBusinessVersion'], $commandId, $validator->validated()['file']);

        return match ($result['status']) {
            'committed' => response()->json(['data' => ['file_version_id' => $result['result']['file_version_id']]], 201),
            'replayed' => response()->json(['data' => ['file_version_id' => $result['result']['file_version_id']]], 200),
            'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 'The Idempotency-Key was used for different evidence bytes.', 409),
            'invalid-file' => $this->error('INVALID_REQUEST', 'Only JPEG, PNG or WebP photos are accepted.', 422),
            default => $this->error('INSPECTION_SOURCES_NOT_FOUND', 'The current inspection source was not found.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
