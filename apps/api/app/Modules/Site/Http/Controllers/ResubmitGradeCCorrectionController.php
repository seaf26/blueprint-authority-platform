<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\ResubmitGradeCCorrection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class ResubmitGradeCCorrectionController extends Controller
{
    /** @var list<string> */
    private const KEYS = ['target', 'contractId', 'evidenceFileVersionIds'];

    public function __invoke(Request $request, string $inspectionRequestId, ResubmitGradeCCorrection $resubmit): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current Contractor authority is required.', 403);
        }
        $input = $request->all();
        $provided = array_keys($input);
        $expected = self::KEYS;
        sort($provided);
        sort($expected);
        if ($provided !== $expected) {
            return $this->error('VALIDATION_FAILED', 'The request body contains unsupported or missing fields.', 400);
        }
        $validator = Validator::make($input, [
            'target' => ['required', 'array:recordType,recordId,businessVersion'],
            'target.recordType' => ['required', 'in:inspection-request'],
            'target.recordId' => ['required', 'uuid', 'in:'.$inspectionRequestId],
            'target.businessVersion' => ['required', 'integer', 'min:1'],
            'contractId' => ['required', 'uuid'],
            'evidenceFileVersionIds' => ['required', 'array', 'min:1'],
            'evidenceFileVersionIds.*' => ['required', 'uuid', 'distinct'],
        ]);
        $commandId = $request->header('Idempotency-Key');
        $ifMatch = $request->header('If-Match');
        if ($validator->fails() || ! is_string($commandId) || mb_strlen($commandId) < 3 || mb_strlen($commandId) > 128
            || ! is_string($ifMatch) || preg_match('/^"([1-9][0-9]*)"$/', $ifMatch, $matches) !== 1
            || (int) $matches[1] !== (int) $input['target']['businessVersion']) {
            return $this->error('VALIDATION_FAILED', 'The request body, Idempotency-Key, or exact If-Match business version is invalid.', 400);
        }

        $result = $resubmit->execute($user, [
            'command_id' => $commandId,
            'inspection_id' => $inspectionRequestId,
            'inspection_business_version' => (int) $input['target']['businessVersion'],
            'contract_id' => $input['contractId'],
            'evidence_file_version_ids' => array_values($input['evidenceFileVersionIds']),
        ]);

        return match ($result['status']) {
            'resubmitted' => response()->json(['data' => $result['result']], 201),
            'replayed' => response()->json(['data' => $result['result']], 200),
            'denied' => $this->error('FORBIDDEN', 'A current contract-scoped Contractor Site Engineer grant is required.', 403),
            'release-required' => $this->error('INSPECTION_RELEASE_REQUIRED', 'The predecessor dispute has no recorded authorized release for this dependent inspection.', 409),
            'source-changed', 'retry-conflict' => $this->error('VERSION_CONFLICT', 'The correction follow-up, source, evidence, or idempotency key changed.', 409),
            default => $this->error('NOT_FOUND', 'The Grade C correction follow-up was not found.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
