<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\RespondToGradeDSiteNcr;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class RespondToGradeDSiteNcrController extends Controller
{
    private const KEYS = ['target', 'contractId', 'responseRef', 'actionTaken', 'completedAt', 'evidenceFileVersionIds'];

    public function __invoke(Request $request, string $ncrId, RespondToGradeDSiteNcr $respond): JsonResponse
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
            'target.recordType' => ['required', 'in:ncr'],
            'target.recordId' => ['required', 'uuid', 'in:'.$ncrId],
            'target.businessVersion' => ['required', 'integer', 'min:1'],
            'contractId' => ['required', 'uuid'],
            'responseRef' => ['required', 'array:recordType,recordId,businessVersion'],
            'responseRef.recordType' => ['required', 'in:ncr-response'],
            'responseRef.recordId' => ['required', 'uuid'],
            'responseRef.businessVersion' => ['required', 'integer', 'min:1'],
            'actionTaken' => ['required', 'string', 'min:1', 'max:10000'],
            'completedAt' => ['required', 'date_format:Y-m-d\\TH:i:sP'],
            'evidenceFileVersionIds' => ['required', 'array', 'min:1'],
            'evidenceFileVersionIds.*' => ['required', 'uuid', 'distinct'],
        ]);
        $commandId = $request->header('Idempotency-Key');
        $ifMatch = $request->header('If-Match');
        if ($validator->fails() || ! is_string($commandId) || mb_strlen($commandId) < 3 || mb_strlen($commandId) > 128
            || ! is_string($ifMatch) || preg_match('/^"([1-9][0-9]*)"$/', $ifMatch, $matches) !== 1
            || (int) $matches[1] !== (int) $input['target']['businessVersion']) {
            return $this->error('VALIDATION_FAILED', 'The request body, Idempotency-Key, or exact If-Match version is invalid.', 400);
        }
        $result = $respond->execute($user, [
            'command_id' => $commandId,
            'ncr_id' => $ncrId,
            'contract_id' => $input['contractId'],
            'business_version' => (int) $input['target']['businessVersion'],
            'response_id' => $input['responseRef']['recordId'],
            'response_business_version' => (int) $input['responseRef']['businessVersion'],
            'action_taken' => $input['actionTaken'],
            'completed_at' => $input['completedAt'],
            'evidence_file_version_ids' => array_values($input['evidenceFileVersionIds']),
        ]);

        return match ($result['status']) {
            'responded' => response()->json(['data' => $result['result']], 201),
            'replayed' => response()->json(['data' => $result['result']], 200),
            'denied' => $this->error('FORBIDDEN', 'A current contract-scoped Contractor Site Manager grant is required.', 403),
            'source-changed', 'retry-conflict' => $this->error('VERSION_CONFLICT', 'The NCR, response evidence, or idempotency key changed.', 409),
            default => $this->error('NOT_FOUND', 'The requested Grade D NCR cannot be answered.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
