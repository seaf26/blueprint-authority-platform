<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\RaiseManualSiteNcr;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class RaiseManualSiteNcrController extends Controller
{
    private const KEYS = ['target', 'contractId', 'discipline', 'location', 'description', 'severity', 'correctiveAction', 'deadlineAt', 'evidenceFileVersionIds'];

    public function __invoke(Request $request, RaiseManualSiteNcr $raise): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current Resident Engineer authority is required.', 403);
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
            'target.recordType' => ['required', 'in:ncr'], 'target.recordId' => ['required', 'uuid'], 'target.businessVersion' => ['required', 'integer', 'in:1'],
            'contractId' => ['required', 'uuid'], 'discipline' => ['required', 'string', 'min:1', 'max:32'], 'location' => ['required', 'string', 'min:1', 'max:255'],
            'description' => ['required', 'string', 'min:1', 'max:10000'], 'severity' => ['required', 'string', 'min:1', 'max:32'],
            'correctiveAction' => ['required', 'string', 'min:1', 'max:10000'], 'deadlineAt' => ['required', 'date_format:Y-m-d\TH:i:sP'],
            'evidenceFileVersionIds' => ['required', 'array', 'min:1'], 'evidenceFileVersionIds.*' => ['required', 'uuid', 'distinct'],
        ]);
        $commandId = $request->header('Idempotency-Key');
        if ($validator->fails() || ! is_string($commandId) || mb_strlen($commandId) < 3 || mb_strlen($commandId) > 128) {
            return $this->error('VALIDATION_FAILED', 'The request body or Idempotency-Key is invalid.', 400);
        }
        $result = $raise->execute($user, [
            'command_id' => $commandId, 'ncr_id' => $input['target']['recordId'], 'contract_id' => $input['contractId'],
            'discipline' => $input['discipline'], 'location' => $input['location'], 'description' => $input['description'], 'severity' => $input['severity'],
            'corrective_action' => $input['correctiveAction'], 'deadline' => $input['deadlineAt'], 'evidence_file_version_ids' => array_values($input['evidenceFileVersionIds']),
        ]);

        return match ($result['status']) {
            'raised' => response()->json(['data' => $result['result']], 201), 'replayed' => response()->json(['data' => $result['result']], 200),
            'denied' => $this->error('FORBIDDEN', 'A current contract-scoped Resident Engineer grant is required.', 403),
            'source-changed', 'retry-conflict' => $this->error('VERSION_CONFLICT', 'The NCR source, evidence, or idempotency key changed.', 409),
            default => $this->error('NOT_FOUND', 'The requested Site contract cannot be used.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
