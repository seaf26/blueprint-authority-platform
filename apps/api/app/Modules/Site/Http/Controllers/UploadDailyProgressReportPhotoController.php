<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\UploadDailyProgressReportPhoto;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class UploadDailyProgressReportPhotoController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $dailyReportId, UploadDailyProgressReportPhoto $upload): JsonResponse
    {
        $user = $request->user();
        $commandId = $request->header('Idempotency-Key');
        $keys = array_keys($request->all());
        sort($keys);
        if (! $user instanceof User || ! is_string($commandId) || mb_strlen($commandId) < 3 || mb_strlen($commandId) > 128 || $keys !== ['businessVersion', 'file']) {
            return $this->error('INVALID_REQUEST', 'One photo, its business version, and Idempotency-Key are required.', 422);
        }
        $validator = Validator::make($request->all(), [
            'file' => ['required', 'file', 'mimetypes:image/jpeg,image/png,image/webp', 'max:20480'],
            'businessVersion' => ['required', 'integer', 'min:1'],
        ]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 'The daily-report photo upload is invalid.', 422);
        }
        $validated = $validator->validated();
        $result = $upload->execute($user, $contractId, $dailyReportId, (int) $validated['businessVersion'], $commandId, $validated['file']);

        return match ($result['status']) {
            'committed' => response()->json(['data' => ['file_version_id' => $result['result']['file_version_id']]], 201),
            'replayed' => response()->json(['data' => ['file_version_id' => $result['result']['file_version_id']]], 200),
            'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 'The Idempotency-Key was used for different evidence bytes.', 409),
            'invalid-file' => $this->error('INVALID_REQUEST', 'Only JPEG, PNG or WebP photos are accepted.', 422),
            default => $this->error('DAILY_REPORT_SOURCES_NOT_FOUND', 'The current daily-report source was not found.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
