<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\RecordGradeABDecision;
use App\Modules\Site\Services\RecordGradeCCorrection;
use App\Modules\Site\Services\RecordGradeDNcr;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class RecordGradeCCorrectionController extends Controller
{
    public function __invoke(Request $request, string $inspectionRequestId, RecordGradeCCorrection $record, RecordGradeDNcr $gradeD, RecordGradeABDecision $gradeAB): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current Consultant authority is required.', 403);
        }
        $input = $request->all();
        $provided = array_keys($input);
        $grade = $input['grade'] ?? null;
        $expected = ['target', 'contractId', 'drawingRef', 'inspectionPhotoFileVersionIds', 'grade'];
        if (in_array($grade, ['B', 'C', 'D'], true)) {
            $expected[] = 'reason';
        }
        if (in_array($grade, ['A', 'B'], true)) {
            $expected[] = 'verifiedQuantity';
        }
        sort($provided);
        sort($expected);
        if ($provided !== $expected) {
            return $this->error('VALIDATION_FAILED', 'The request body contains unsupported or missing fields.', 400);
        }
        $validator = Validator::make($input, [
            'target' => ['required', 'array:recordType,recordId,businessVersion'], 'target.recordType' => ['required', 'in:inspection-request'], 'target.recordId' => ['required', 'uuid', 'in:'.$inspectionRequestId], 'target.businessVersion' => ['required', 'integer', 'min:1'],
            'contractId' => ['required', 'uuid'], 'drawingRef' => ['required', 'array:recordType,recordId,businessVersion'], 'drawingRef.recordType' => ['required', 'in:shop-drawing'], 'drawingRef.recordId' => ['required', 'uuid'], 'drawingRef.businessVersion' => ['required', 'integer', 'min:1'],
            'inspectionPhotoFileVersionIds' => ['required', 'array', 'min:1'], 'inspectionPhotoFileVersionIds.*' => ['required', 'uuid', 'distinct'],
            'grade' => ['required', 'in:A,B,C,D'],
            'reason' => [$grade === 'A' ? 'sometimes' : 'required', 'string', 'min:1', 'max:10000'],
            'verifiedQuantity' => [in_array($grade, ['A', 'B'], true) ? 'required' : 'prohibited', 'numeric', 'gt:0', 'regex:/^\d{1,21}(?:\.\d{1,9})?$/'],
        ]);
        $commandId = $request->header('Idempotency-Key');
        $ifMatch = $request->header('If-Match');
        if ($validator->fails() || ! is_string($commandId) || mb_strlen($commandId) < 3 || mb_strlen($commandId) > 128 || ! is_string($ifMatch) || preg_match('/^"([1-9][0-9]*)"$/', $ifMatch, $matches) !== 1 || (int) $matches[1] !== (int) $input['target']['businessVersion']) {
            return $this->error('VALIDATION_FAILED', 'The request body, Idempotency-Key, or exact If-Match business version is invalid.', 400);
        }
        $service = match ($input['grade']) {
            'A', 'B' => $gradeAB,
            'D' => $gradeD,
            default => $record,
        };
        $command = ['command_id' => $commandId, 'inspection_id' => $inspectionRequestId, 'inspection_business_version' => (int) $input['target']['businessVersion'], 'contract_id' => $input['contractId'], 'drawing_id' => $input['drawingRef']['recordId'], 'drawing_business_version' => (int) $input['drawingRef']['businessVersion'], 'photo_file_version_ids' => array_values($input['inspectionPhotoFileVersionIds'])];
        if (in_array($input['grade'], ['A', 'B'], true)) {
            $command['grade'] = $input['grade'];
            $command['verified_quantity'] = (string) $input['verifiedQuantity'];
            if ($input['grade'] === 'B') {
                $command['reason'] = $input['reason'];
            }
        } else {
            $command['reason'] = $input['reason'];
        }
        $result = $service->execute($user, $command);

        return match ($result['status']) {
            'committed' => response()->json(['data' => $result['result']], 201), 'replayed' => response()->json(['data' => $result['result']], 200),
            'denied' => $this->error('FORBIDDEN', 'The assigned Consultant Site Engineer must hold a current scoped grant and appointment.', 403),
            'quantity-exceeded' => $this->error('QUANTITY_LIMIT_EXCEEDED', 'The accepted quantity would exceed the signed Contract item quantity.', 409),
            'release-required' => $this->error('INSPECTION_RELEASE_REQUIRED', 'The predecessor dispute has no recorded authorized release for this dependent inspection.', 409),
            'source-changed', 'retry-conflict' => $this->error('VERSION_CONFLICT', 'The inspection, drawing, source, or idempotency key changed.', 409),
            default => $this->error('NOT_FOUND', 'The claimed inspection request was not found.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
