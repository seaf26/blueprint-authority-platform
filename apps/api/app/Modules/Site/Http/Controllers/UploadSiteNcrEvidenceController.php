<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\UploadSiteNcrEvidence;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class UploadSiteNcrEvidenceController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $ncrId, string $kind, string $recordId, UploadSiteNcrEvidence $upload): JsonResponse
    {
        $user = $request->user();
        $commandId = $request->header('Idempotency-Key');
        if (! $user instanceof User || ! is_string($commandId) || mb_strlen($commandId) < 3 || mb_strlen($commandId) > 128 || ! in_array($kind, ['ncr', 'response', 'decision'], true) || array_keys($request->allFiles()) !== ['file'] || $request->request->all() !== []) {
            return $this->error('INVALID_REQUEST', 'One Site NCR evidence file and Idempotency-Key are required.', 422);
        }
        $validator = Validator::make($request->all(), ['file' => ['required', 'file', 'max:20480']]);
        $discipline = $request->query('discipline');
        if ($validator->fails() || ($kind === 'ncr' && (! is_string($discipline) || $discipline === '' || mb_strlen($discipline) > 32))) {
            return $this->error('INVALID_REQUEST', 'The Site NCR evidence upload is invalid.', 422);
        }
        $result = $upload->execute($user, $contractId, $ncrId, $kind, $recordId, $discipline, $commandId, $validator->validated()['file']);

        return match ($result['status']) {
            'committed' => response()->json(['data' => ['file_version_id' => $result['result']['file_version_id']]], 201),
            'replayed' => response()->json(['data' => ['file_version_id' => $result['result']['file_version_id']]], 200),
            'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 'The Idempotency-Key was used for different evidence bytes.', 409),
            default => $this->error('SITE_NCR_SOURCE_NOT_FOUND', 'The current Site NCR workflow source was not found.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
