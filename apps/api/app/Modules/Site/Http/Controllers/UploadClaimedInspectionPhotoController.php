<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\UploadClaimedInspectionPhoto;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class UploadClaimedInspectionPhotoController extends Controller
{
    public function __invoke(Request $request, string $inspectionRequestId, UploadClaimedInspectionPhoto $upload): JsonResponse
    {
        $user = $request->user();
        $commandId = $request->header('Idempotency-Key');
        $input = $request->all();
        if (! $user instanceof User || ! is_string($commandId) || strlen($commandId) < 3 || strlen($commandId) > 128 || array_keys($input) !== ['file']) {
            return $this->error('INVALID_REQUEST', 'One image file and an Idempotency-Key are required.', 422);
        }
        $validator = Validator::make($input, ['file' => ['required', 'file', 'mimetypes:image/jpeg,image/png,image/webp']]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 'A JPEG, PNG, or WebP image is required.', 422);
        }
        $result = $upload->execute($user, $inspectionRequestId, $commandId, $validator->validated()['file']);

        return match ($result['status']) {
            'committed' => response()->json(['data' => $result['result'], 'meta' => ['data_as_of' => now()->toISOString()]], 201),
            'replayed' => response()->json(['data' => $result['result'], 'meta' => ['data_as_of' => now()->toISOString()]], 200),
            'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 'The Idempotency-Key was used for different image bytes.', 409),
            'inaccessible' => $this->error('INSPECTION_REQUEST_NOT_FOUND', 'The current claimed inspection was not found.', 404),
            'release-required' => $this->error('INSPECTION_RELEASE_REQUIRED', 'The predecessor dispute has no recorded authorized release for this dependent inspection.', 409),
            default => $this->error('FORBIDDEN', 'Current assigned Consultant authority is required.', 403),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
