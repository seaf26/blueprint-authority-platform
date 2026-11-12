<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\ReviewGradeDSiteNcr;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class ReviewGradeDSiteNcrController extends Controller
{
    private const KEYS = ['target', 'contractId', 'responseRef', 'decisionRef', 'decision', 'reason', 'furtherInstructions'];

    public function __invoke(Request $request, string $ncrId, ReviewGradeDSiteNcr $review): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current appointed Consultant Site Engineer authority is required.', 403);
        }
        $input = $request->all();
        $provided = array_keys($input);
        $expected = self::KEYS;
        sort($provided);
        sort($expected);
        $withRedoInspection = in_array('redoInspectionRef', $provided, true);
        if ($provided !== $expected && ! ($withRedoInspection && array_diff($provided, [...$expected, 'redoInspectionRef']) === [] && array_diff($expected, $provided) === [])) {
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
            'decisionRef' => ['required', 'array:recordType,recordId,businessVersion'],
            'decisionRef.recordType' => ['required', 'in:ncr-decision'],
            'decisionRef.recordId' => ['required', 'uuid'],
            'decisionRef.businessVersion' => ['required', 'integer', 'min:1'],
            'decision' => ['required', 'in:further-instructions,closed'],
            'reason' => ['required', 'string', 'min:1', 'max:10000', 'regex:/\S/'],
            'furtherInstructions' => ['present', 'nullable', 'string', 'max:10000'],
            'redoInspectionRef' => ['sometimes', 'required', 'array:recordType,recordId,businessVersion'],
            'redoInspectionRef.recordType' => ['required_with:redoInspectionRef', 'in:inspection-request'],
            'redoInspectionRef.recordId' => ['required_with:redoInspectionRef', 'uuid'],
            'redoInspectionRef.businessVersion' => ['required_with:redoInspectionRef', 'integer', 'min:1'],
        ]);
        $commandId = $request->header('Idempotency-Key');
        $ifMatch = $request->header('If-Match');
        $decision = $input['decision'] ?? null;
        $decisionShapeValid = $decision === 'further-instructions'
            ? trim((string) ($input['furtherInstructions'] ?? '')) !== '' && ! $withRedoInspection
            : $decision === 'closed' && $withRedoInspection && trim((string) ($input['furtherInstructions'] ?? '')) === '';
        if ($validator->fails() || ! $decisionShapeValid || ! is_string($commandId) || mb_strlen($commandId) < 3 || mb_strlen($commandId) > 128
            || ! is_string($ifMatch) || preg_match('/^"([1-9][0-9]*)"$/', $ifMatch, $matches) !== 1
            || (int) $matches[1] !== (int) $input['target']['businessVersion']) {
            return $this->error('VALIDATION_FAILED', 'The request body, Idempotency-Key, or exact If-Match version is invalid.', 400);
        }
        $result = $review->execute($user, [
            'command_id' => $commandId,
            'ncr_id' => $ncrId,
            'contract_id' => $input['contractId'],
            'business_version' => (int) $input['target']['businessVersion'],
            'decision_id' => $input['decisionRef']['recordId'],
            'decision_business_version' => (int) $input['decisionRef']['businessVersion'],
            'response_id' => $input['responseRef']['recordId'],
            'response_business_version' => (int) $input['responseRef']['businessVersion'],
            'decision' => $input['decision'],
            'reason' => $input['reason'],
            'further_instructions' => $input['furtherInstructions'],
            'redo_inspection_id' => $input['redoInspectionRef']['recordId'] ?? null,
            'redo_inspection_business_version' => isset($input['redoInspectionRef']) ? (int) $input['redoInspectionRef']['businessVersion'] : null,
        ]);

        return match ($result['status']) {
            'reviewed' => response()->json(['data' => $result['result']], 201),
            'replayed' => response()->json(['data' => $result['result']], 200),
            'denied' => $this->error('FORBIDDEN', 'A current contract-scoped Site Engineer grant is required.', 403),
            'source-changed', 'retry-conflict' => $this->error('VERSION_CONFLICT', 'The NCR, response, decision version, or idempotency key changed.', 409),
            default => $this->error('NOT_FOUND', 'The requested Grade D NCR cannot be reviewed.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
