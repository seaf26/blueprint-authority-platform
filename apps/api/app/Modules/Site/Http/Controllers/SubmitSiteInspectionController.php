<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\SubmitSiteInspection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class SubmitSiteInspectionController extends Controller
{
    /** @var list<string> */
    private const KEYS = [
        'target', 'contractId', 'evidenceFileVersionIds', 'workItemRef', 'locationGrid', 'activity', 'discipline', 'inspectionType', 'drawingRef',
    ];

    public function __invoke(Request $request, SubmitSiteInspection $submit): JsonResponse
    {
        return $this->submit($request, $submit);
    }

    public function submit(Request $request, SubmitSiteInspection $submit, ?string $requiredContractId = null, ?string $requiredRfiAnswerId = null): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current contractor authority is required.', 403);
        }

        $input = $request->all();
        $provided = array_keys($input);
        sort($provided);
        $expected = self::KEYS;
        sort($expected);
        $acceptedKeys = [];
        foreach ([[], ['ncrRef'], ['rfiAnswerRef'], ['ncrRef', 'rfiAnswerRef']] as $sourceRefs) {
            $acceptedKeys[] = [...$expected, ...$sourceRefs];
            $acceptedKeys[] = [...$expected, ...$sourceRefs, 'inspectionWindow'];
        }
        foreach ($acceptedKeys as &$keys) {
            sort($keys);
        }
        unset($keys);
        if (! in_array($provided, $acceptedKeys, true)) {
            return $this->error('VALIDATION_FAILED', 'The request body contains unsupported or missing fields.', 400);
        }

        $validator = Validator::make($input, [
            'target' => ['required', 'array:recordType,recordId,businessVersion'],
            'target.recordType' => ['required', 'in:inspection-request'],
            'target.recordId' => ['required', 'uuid'],
            'target.businessVersion' => ['required', 'integer', 'in:1'],
            'contractId' => ['required', 'uuid'],
            'evidenceFileVersionIds' => ['required', 'array', 'min:1'],
            'evidenceFileVersionIds.*' => ['required', 'uuid', 'distinct'],
            'workItemRef' => ['required', 'string', 'max:255'],
            'locationGrid' => ['required', 'string', 'max:128'],
            'activity' => ['required', 'string', 'max:255'],
            'discipline' => ['required', 'in:Architectural,Structural,Mechanical,Electrical,Plumbing'],
            'inspectionType' => ['required', 'in:standard,complex'],
            'inspectionWindow' => ['sometimes', 'required', 'array:startDate,endDate'],
            'inspectionWindow.startDate' => ['required_with:inspectionWindow', 'date_format:Y-m-d'],
            'inspectionWindow.endDate' => ['required_with:inspectionWindow', 'date_format:Y-m-d', 'after_or_equal:inspectionWindow.startDate'],
            'drawingRef' => ['required', 'array:recordType,recordId,businessVersion'],
            'drawingRef.recordType' => ['required', 'in:shop-drawing'],
            'drawingRef.recordId' => ['required', 'uuid'],
            'drawingRef.businessVersion' => ['required', 'integer', 'min:1'],
            'ncrRef' => ['sometimes', 'array:recordType,recordId,businessVersion'],
            'ncrRef.recordType' => ['required_with:ncrRef', 'in:ncr'],
            'ncrRef.recordId' => ['required_with:ncrRef', 'uuid'],
            'ncrRef.businessVersion' => ['required_with:ncrRef', 'integer', 'min:1'],
            'rfiAnswerRef' => ['sometimes', 'array:recordType,recordId,businessVersion'],
            'rfiAnswerRef.recordType' => ['required_with:rfiAnswerRef', 'in:site-rfi-answer'],
            'rfiAnswerRef.recordId' => ['required_with:rfiAnswerRef', 'uuid'],
            'rfiAnswerRef.businessVersion' => ['required_with:rfiAnswerRef', 'integer', 'min:1'],
        ]);
        if ($validator->fails()) {
            return $this->error('VALIDATION_FAILED', 'The request body is invalid.', 400);
        }
        if ($requiredContractId !== null && ($input['contractId'] !== $requiredContractId
            || ! isset($input['rfiAnswerRef'])
            || $input['rfiAnswerRef']['recordId'] !== $requiredRfiAnswerId)) {
            return $this->error('VALIDATION_FAILED', 'The follow-up must name the exact RFI answer in its route.', 400);
        }

        $commandId = $request->header('Idempotency-Key');
        $ifMatch = $request->header('If-Match');
        if (! is_string($commandId) || mb_strlen($commandId) < 3 || mb_strlen($commandId) > 128
            || ! is_string($ifMatch) || preg_match('/^"([1-9][0-9]*)"$/', $ifMatch, $matches) !== 1
            || (int) $matches[1] !== (int) $input['target']['businessVersion']) {
            return $this->error('VALIDATION_FAILED', 'Idempotency-Key and an exact If-Match business version are required.', 400);
        }

        $result = $submit->execute($user, [
            'command_id' => $commandId,
            'target_id' => $input['target']['recordId'],
            'target_business_version' => (int) $input['target']['businessVersion'],
            'contract_id' => $input['contractId'],
            'evidence_file_version_ids' => array_values($input['evidenceFileVersionIds']),
            'work_item_id' => $input['workItemRef'],
            'location_grid' => $input['locationGrid'],
            'activity' => $input['activity'],
            'discipline' => $input['discipline'],
            'inspection_type' => $input['inspectionType'],
            'inspection_window_start_date' => $input['inspectionWindow']['startDate'] ?? null,
            'inspection_window_end_date' => $input['inspectionWindow']['endDate'] ?? null,
            'drawing_id' => $input['drawingRef']['recordId'],
            'drawing_business_version' => (int) $input['drawingRef']['businessVersion'],
            'ncr_id' => $input['ncrRef']['recordId'] ?? null,
            'ncr_business_version' => isset($input['ncrRef']) ? (int) $input['ncrRef']['businessVersion'] : null,
            'rfi_answer_id' => $input['rfiAnswerRef']['recordId'] ?? null,
            'rfi_answer_business_version' => isset($input['rfiAnswerRef']) ? (int) $input['rfiAnswerRef']['businessVersion'] : null,
            'rfi_reinspection_follow_up' => $requiredRfiAnswerId !== null,
        ]);

        return match ($result['status']) {
            'submitted' => response()->json(['data' => $result['result']], 201),
            'replayed' => response()->json(['data' => $result['result']], 200),
            'denied' => $this->error('FORBIDDEN', 'A current contract-scoped Contractor Site Engineer grant is required.', 403),
            'source-changed', 'retry-conflict', 'target-exists' => $this->error('VERSION_CONFLICT', 'The inspected source, target version, or idempotency key changed.', 409),
            default => $this->error('NOT_FOUND', 'The requested Site inspection cannot be submitted.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
