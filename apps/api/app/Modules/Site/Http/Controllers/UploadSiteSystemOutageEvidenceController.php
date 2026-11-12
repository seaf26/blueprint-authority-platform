<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\UploadSiteSystemOutageEvidence;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class UploadSiteSystemOutageEvidenceController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $outageId, UploadSiteSystemOutageEvidence $upload): JsonResponse
    {
        $user = $request->user();
        $commandId = $request->header('Idempotency-Key');
        if (! $user instanceof User || ! is_string($commandId) || mb_strlen($commandId) < 3 || mb_strlen($commandId) > 128
            || array_keys($request->allFiles()) !== ['file'] || $request->request->all() !== []) {
            return $this->error('INVALID_REQUEST', 'One outage evidence file and Idempotency-Key are required.', 422);
        }
        $validator = Validator::make($request->all(), ['file' => ['required', 'file', 'max:20480']]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 'The system outage evidence upload is invalid.', 422);
        }
        $result = $upload->execute($user, $contractId, $outageId, $commandId, $validator->validated()['file']);

        return match ($result['status']) {
            'committed' => response()->json(['data' => ['file_version_id' => $result['result']['file_version_id']]], 201),
            'replayed' => response()->json(['data' => ['file_version_id' => $result['result']['file_version_id']]], 200),
            'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 'The Idempotency-Key was used for different evidence bytes.', 409),
            default => $this->error('NOT_FOUND', 'The current Owner outage-evidence scope is unavailable.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
