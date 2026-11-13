<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\SubmitSiteContractorDrawing;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class SubmitSiteContractorDrawingController extends Controller
{
    /** @var list<string> */
    private const KEYS = ['target', 'contractId', 'designRevisionRef', 'fileVersionId', 'discipline', 'drawingNumber', 'title'];

    public function __invoke(Request $request, SubmitSiteContractorDrawing $submit): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current Contractor authority is required.', 403);
        }
        $input = $request->all();
        $provided = array_keys($input);
        sort($provided);
        $expected = self::KEYS;
        if (array_key_exists('parentReviewRef', $input)) {
            $expected[] = 'parentReviewRef';
        }
        sort($expected);
        if ($provided !== $expected) {
            return $this->error('VALIDATION_FAILED', 'The request body contains unsupported or missing fields.', 400);
        }
        $validator = Validator::make($input, [
            'target' => ['required', 'array:recordType,recordId,businessVersion'],
            'target.recordType' => ['required', 'in:shop-drawing'],
            'target.recordId' => ['required', 'uuid'],
            'target.businessVersion' => ['required', 'integer', 'in:1'],
            'contractId' => ['required', 'uuid'],
            'designRevisionRef' => ['required', 'array:recordType,recordId,businessVersion'],
            'designRevisionRef.recordType' => ['required', 'in:design-drawing-revision'],
            'designRevisionRef.recordId' => ['required', 'uuid'],
            'designRevisionRef.businessVersion' => ['required', 'integer', 'min:1'],
            'fileVersionId' => ['required', 'uuid'],
            'discipline' => ['required', 'in:Architectural,Structural,Mechanical,Electrical,Plumbing'],
            'drawingNumber' => ['required', 'string', 'max:128'],
            'title' => ['required', 'string', 'max:255'],
            'parentReviewRef' => ['sometimes', 'array:recordType,recordId,businessVersion'],
            'parentReviewRef.recordType' => ['required_with:parentReviewRef', 'in:site-contractor-drawing-review'],
            'parentReviewRef.recordId' => ['required_with:parentReviewRef', 'uuid'],
            'parentReviewRef.businessVersion' => ['required_with:parentReviewRef', 'integer', 'in:1'],
        ]);
        if ($validator->fails()) {
            return $this->error('VALIDATION_FAILED', 'The request body is invalid.', 400);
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
            'design_revision_id' => $input['designRevisionRef']['recordId'],
            'design_revision_business_version' => (int) $input['designRevisionRef']['businessVersion'],
            'file_version_id' => $input['fileVersionId'],
            'discipline' => $input['discipline'],
            'drawing_number' => $input['drawingNumber'],
            'title' => $input['title'],
            'parent_review_id' => $input['parentReviewRef']['recordId'] ?? null,
            'parent_review_business_version' => isset($input['parentReviewRef']) ? (int) $input['parentReviewRef']['businessVersion'] : null,
        ]);

        return match ($result['status']) {
            'submitted' => response()->json(['data' => $result['result']], 201),
            'replayed' => response()->json(['data' => $result['result']], 200),
            'denied' => $this->error('FORBIDDEN', 'A current contract-scoped Contractor Site Engineer grant is required.', 403),
            'selected-source-changed' => $this->conflict('VERSION_CONFLICT', 'The selected Design source or its staged evidence is stale. Refresh current sources and select a different source.', 'stale-selected-source'),
            'retry-conflict' => $this->conflict('IDEMPOTENCY_CONFLICT', 'The idempotency key was already used with different submission input.', 'idempotency-key-reused'),
            'target-exists' => $this->conflict('TARGET_EXISTS', 'The requested drawing target already exists. Start a new submission.', 'target-already-exists'),
            'contract-or-handover-changed' => $this->conflict('VERSION_CONFLICT', 'The active Contract or handover changed. Reload the Contract before submitting.', 'contract-or-handover-changed'),
            'target-series-changed' => $this->conflict('VERSION_CONFLICT', 'The drawing series or resubmission target changed. Reload drawing history before submitting.', 'target-series-changed'),
            default => $this->error('NOT_FOUND', 'The requested Site drawing cannot be submitted.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }

    private function conflict(string $code, string $message, string $reason): JsonResponse
    {
        return response()->json([
            'error' => [
                'code' => $code,
                'message' => $message,
                'retryable' => false,
                'conflict_reason' => $reason,
            ],
        ], 409);
    }
}
