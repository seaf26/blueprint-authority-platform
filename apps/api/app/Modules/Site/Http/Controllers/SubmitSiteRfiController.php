<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\SubmitSiteRfi;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class SubmitSiteRfiController extends Controller
{
    /** @var list<string> */
    private const KEYS = ['target', 'contractId', 'subject', 'question', 'drawingRefs', 'attachmentFileVersionIds'];

    public function __invoke(Request $request, SubmitSiteRfi $submit): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current contractor authority is required.', 403);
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
            'target' => ['required', 'array:recordType,recordId,businessVersion'], 'target.recordType' => ['required', 'in:site-rfi'], 'target.recordId' => ['required', 'uuid'], 'target.businessVersion' => ['required', 'integer', 'in:1'],
            'contractId' => ['required', 'uuid'], 'subject' => ['required', 'string', 'min:1', 'max:255'], 'question' => ['required', 'string', 'min:1', 'max:10000'],
            'drawingRefs' => ['required', 'array', 'min:1'], 'drawingRefs.*' => ['required', 'array:recordType,recordId,businessVersion'], 'drawingRefs.*.recordType' => ['required', 'in:shop-drawing'], 'drawingRefs.*.recordId' => ['required', 'uuid', 'distinct'], 'drawingRefs.*.businessVersion' => ['required', 'integer', 'min:1'],
            'attachmentFileVersionIds' => ['array'], 'attachmentFileVersionIds.*' => ['required', 'uuid', 'distinct'],
        ]);
        $commandId = $request->header('Idempotency-Key');
        $ifMatch = $request->header('If-Match');
        if ($validator->fails() || ! is_string($commandId) || mb_strlen($commandId) < 3 || mb_strlen($commandId) > 128
            || ! is_string($ifMatch) || preg_match('/^"1"$/', $ifMatch) !== 1) {
            return $this->error('VALIDATION_FAILED', 'The request body, Idempotency-Key, or exact If-Match business version is invalid.', 400);
        }
        $result = $submit->execute($user, ['command_id' => $commandId, 'rfi_id' => $input['target']['recordId'], 'contract_id' => $input['contractId'], 'subject' => $input['subject'], 'question' => $input['question'], 'drawing_refs' => array_values($input['drawingRefs']), 'attachment_file_version_ids' => array_values($input['attachmentFileVersionIds'])]);

        return match ($result['status']) {
            'submitted' => response()->json(['data' => $result['result']], 201), 'replayed' => response()->json(['data' => $result['result']], 200),
            'denied' => $this->error('FORBIDDEN', 'A current contract-scoped Contractor Site Engineer grant is required.', 403),
            'source-changed', 'retry-conflict' => $this->error('VERSION_CONFLICT', 'The RFI source, target version, attachment, or idempotency key changed.', 409),
            default => $this->error('NOT_FOUND', 'The requested Site RFI cannot be submitted.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
