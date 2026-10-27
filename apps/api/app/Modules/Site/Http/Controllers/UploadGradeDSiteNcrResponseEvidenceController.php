<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\UploadGradeDSiteNcrResponseEvidence;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class UploadGradeDSiteNcrResponseEvidenceController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $ncrId, string $responseId, UploadGradeDSiteNcrResponseEvidence $upload): JsonResponse
    {
        $user = $request->user();
        $commandId = $request->header('Idempotency-Key');
        $fields = $request->request->all();
        $provided = array_keys($fields);
        sort($provided);
        if (! $user instanceof User || ! is_string($commandId) || mb_strlen($commandId) < 3 || mb_strlen($commandId) > 128
            || array_keys($request->allFiles()) !== ['file'] || ($provided !== [] && $provided !== ['responseBusinessVersion'])) {
            return $this->error('INVALID_REQUEST', 'One Grade D NCR response evidence file and Idempotency-Key are required.', 422);
        }
        $validator = Validator::make($request->all(), [
            'file' => ['required', 'file', 'max:20480'],
            'responseBusinessVersion' => ['sometimes', 'required', 'integer', 'min:1'],
        ]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 'The Grade D NCR response evidence upload is invalid.', 422);
        }
        $validated = $validator->validated();
        $result = $upload->execute($user, $contractId, $ncrId, $responseId, (int) ($validated['responseBusinessVersion'] ?? 1), $commandId, $validated['file']);

        return match ($result['status']) {
            'committed' => response()->json(['data' => ['file_version_id' => $result['result']['file_version_id']]], 201),
            'replayed' => response()->json(['data' => ['file_version_id' => $result['result']['file_version_id']]], 200),
            'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 'The Idempotency-Key was used for different evidence bytes.', 409),
            default => $this->error('GRADE_D_NCR_NOT_FOUND', 'The current Grade D NCR response source was not found.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
