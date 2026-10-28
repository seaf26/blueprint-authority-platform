<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\SubmitSiteGradeDispute;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class SubmitSiteGradeDisputeController extends Controller
{
    private const KEYS = ['target', 'contractId', 'originalDecisionRef', 'reason', 'evidenceFileVersionIds'];

    public function __invoke(Request $request, string $inspectionRequestId, SubmitSiteGradeDispute $dispute): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current Contractor Site Manager authority is required.', 403);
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
            'originalDecisionRef' => ['required', 'array:recordType,recordId,businessVersion'],
            'originalDecisionRef.recordType' => ['required', 'in:inspection-grade'],
            'originalDecisionRef.recordId' => ['required', 'uuid'],
            'originalDecisionRef.businessVersion' => ['required', 'integer', 'in:1'],
            'reason' => ['required', 'string', 'min:1', 'max:10000'],
            'evidenceFileVersionIds' => ['required', 'array', 'min:1'],
            'evidenceFileVersionIds.*' => ['required', 'uuid', 'distinct'],
        ]);
        $commandId = $request->header('Idempotency-Key');
        if ($validator->fails() || ! is_string($input['reason'] ?? null) || trim($input['reason']) === '' || ! is_string($commandId) || mb_strlen($commandId) < 3 || mb_strlen($commandId) > 128) {
            return $this->error('VALIDATION_FAILED', 'The request body or Idempotency-Key is invalid.', 400);
        }
        $result = $dispute->execute($user, [
            'command_id' => $commandId,
            'inspection_id' => $inspectionRequestId,
            'inspection_business_version' => (int) $input['target']['businessVersion'],
            'contract_id' => $input['contractId'],
            'original_decision_id' => $input['originalDecisionRef']['recordId'],
            'original_decision_business_version' => (int) $input['originalDecisionRef']['businessVersion'],
            'reason' => $input['reason'],
            'evidence_file_version_ids' => array_values($input['evidenceFileVersionIds']),
        ]);

        return match ($result['status']) {
            'submitted' => response()->json(['data' => $result['result']], 201),
            'replayed' => response()->json(['data' => $result['result']], 200),
            'denied' => $this->error('FORBIDDEN', 'A current awarded Contractor Site Manager dispute grant is required.', 403),
            'source-changed', 'retry-conflict' => $this->error('VERSION_CONFLICT', 'The inspection, original decision, evidence, or idempotency key changed.', 409),
            default => $this->error('NOT_FOUND', 'The requested Grade C or D inspection decision cannot be disputed.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
