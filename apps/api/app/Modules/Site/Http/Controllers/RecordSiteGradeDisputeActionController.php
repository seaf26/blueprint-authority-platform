<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\RecordSiteGradeDisputeAction;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class RecordSiteGradeDisputeActionController extends Controller
{
    public function __invoke(Request $request, string $gradeDisputeId, string $action, RecordSiteGradeDisputeAction $record): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User || ! in_array($action, ['review', 'escalate', 'decide', 'release'], true)) {
            return $this->error('FORBIDDEN', 'Current scoped Site dispute authority is required.', 403);
        }
        $input = $request->all();
        $expected = $action === 'release'
            ? ['target', 'sourceRef', 'dependentInspectionRef', 'reason', 'evidenceFileVersionIds']
            : ['target', 'sourceRef', 'reason', 'evidenceFileVersionIds', ...($action === 'review' || $action === 'decide' ? ['outcome'] : [])];
        $provided = array_keys($input);
        sort($expected);
        sort($provided);
        $dependentRule = $action === 'release' ? 'required' : 'prohibited';
        $validator = Validator::make($input, [
            'target' => ['required', 'array:recordType,recordId,businessVersion'],
            'target.recordType' => ['required', 'in:grade-dispute'],
            'target.recordId' => ['required', 'uuid', 'in:'.$gradeDisputeId],
            'target.businessVersion' => ['required', 'integer', 'min:1'],
            'sourceRef' => ['required', 'array:recordType,recordId,businessVersion'],
            'sourceRef.recordType' => ['required', 'in:inspection-grade,site-grade-dispute-action'],
            'sourceRef.recordId' => ['required', 'uuid'],
            'sourceRef.businessVersion' => ['required', 'integer', 'min:1'],
            'outcome' => ['sometimes', 'required', 'in:upheld,overturned'],
            'dependentInspectionRef' => [$dependentRule, 'array:recordType,recordId,businessVersion'],
            'dependentInspectionRef.recordType' => [$action === 'release' ? 'required' : 'prohibited', 'in:inspection-request'],
            'dependentInspectionRef.recordId' => [$action === 'release' ? 'required' : 'prohibited', 'uuid'],
            'dependentInspectionRef.businessVersion' => [$action === 'release' ? 'required' : 'prohibited', 'integer', 'min:1'],
            'reason' => ['required', 'string', 'max:10000'],
            'evidenceFileVersionIds' => ['required', 'array', 'max:20', ...($action === 'review' || $action === 'decide' ? ['min:1'] : [])],
            'evidenceFileVersionIds.*' => ['required', 'uuid', 'distinct'],
        ]);
        $commandId = $request->header('Idempotency-Key');
        if ($provided !== $expected || $validator->fails() || trim((string) ($input['reason'] ?? '')) === ''
            || ! is_string($commandId) || mb_strlen($commandId) < 3 || mb_strlen($commandId) > 128) {
            return $this->error('VALIDATION_FAILED', 'The request body or Idempotency-Key is invalid.', 400);
        }
        $result = $record->execute($user, $gradeDisputeId, $action, [
            'command_id' => $commandId,
            'target' => $input['target'],
            'sourceRef' => $input['sourceRef'],
            'outcome' => $input['outcome'] ?? null,
            'reason' => $input['reason'],
            'evidence_file_version_ids' => array_values($input['evidenceFileVersionIds']),
            'dependent_record_id' => $input['dependentInspectionRef']['recordId'] ?? null,
            'dependent_business_version' => isset($input['dependentInspectionRef']['businessVersion']) ? (int) $input['dependentInspectionRef']['businessVersion'] : null,
        ]);

        return match ($result['status']) {
            'committed' => response()->json(['data' => $result['result']], 201),
            'replayed' => response()->json(['data' => $result['result']], 200),
            'denied' => $this->error('FORBIDDEN', 'A current scoped Site dispute grant is required.', 403),
            'source-changed', 'retry-conflict' => $this->error('VERSION_CONFLICT', 'The dispute, source version, dependent inspection, or idempotency key changed.', 409),
            'unsupported' => $this->error('UNSUPPORTED_TRANSITION', 'This dispute action is not available in the current recorded history.', 409),
            default => $this->error('NOT_FOUND', 'The scoped Grade C/D dispute was not found.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
