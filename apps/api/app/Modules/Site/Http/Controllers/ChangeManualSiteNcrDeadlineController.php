<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\ChangeManualSiteNcrDeadline;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class ChangeManualSiteNcrDeadlineController extends Controller
{
    private const KEYS = ['target', 'revisionRef', 'deadlineAt', 'reason'];

    public function __invoke(Request $request, string $contractId, string $ncrId, ChangeManualSiteNcrDeadline $change): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current Owner or appointed Resident Engineer authority is required.', 403);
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
            'revisionRef' => ['required', 'array:recordType,recordId,businessVersion'],
            'revisionRef.recordType' => ['required', 'in:ncr-deadline-revision'],
            'revisionRef.recordId' => ['required', 'uuid'],
            'revisionRef.businessVersion' => ['required', 'integer', 'min:1'],
            'deadlineAt' => ['required', 'date_format:Y-m-d\TH:i:sP'],
            'reason' => ['required', 'string', 'min:1', 'max:10000', 'regex:/\S/'],
        ]);
        $commandId = $request->header('Idempotency-Key');
        $ifMatch = $request->header('If-Match');
        if ($validator->fails() || ! is_string($commandId) || mb_strlen($commandId) < 3 || mb_strlen($commandId) > 128
            || ! is_string($ifMatch) || preg_match('/^"([1-9][0-9]*)"$/', $ifMatch, $matches) !== 1
            || (int) $matches[1] !== (int) ($input['target']['businessVersion'] ?? 0)
            || (int) $input['revisionRef']['businessVersion'] !== (int) $input['target']['businessVersion'] + 1) {
            return $this->error('VALIDATION_FAILED', 'The request, idempotency key, revision, or exact If-Match version is invalid.', 400);
        }
        $result = $change->execute($user, [
            'command_id' => $commandId,
            'ncr_id' => $ncrId,
            'contract_id' => $contractId,
            'business_version' => (int) $input['target']['businessVersion'],
            'revision_id' => $input['revisionRef']['recordId'],
            'revised_deadline_at' => $input['deadlineAt'],
            'reason' => $input['reason'],
        ]);

        return match ($result['status']) {
            'changed' => response()->json(['data' => $result['result']], 201),
            'replayed' => response()->json(['data' => $result['result']], 200),
            'denied' => $this->error('FORBIDDEN', 'A current contract-scoped Owner or appointed Resident Engineer deadline-change grant is required.', 403),
            'source-changed', 'retry-conflict' => $this->error('VERSION_CONFLICT', 'The NCR, revision, or idempotency key changed.', 409),
            default => $this->error('NOT_FOUND', 'The requested Site NCR cannot be changed.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
