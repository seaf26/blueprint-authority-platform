<?php

namespace App\Modules\Contracts\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Contracts\Services\UploadContractSiteHandoverAttachment;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class UploadContractSiteHandoverAttachmentController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $handoverId, UploadContractSiteHandoverAttachment $upload): JsonResponse
    {
        $commandId = $request->header('Idempotency-Key');
        if (! is_string($commandId) || strlen($commandId) < 3 || strlen($commandId) > 128) {
            return $this->error('INVALID_REQUEST', 'An Idempotency-Key between 3 and 128 characters is required.', 422);
        }
        $input = $request->all();
        if (array_keys($input) !== ['file']) {
            return $this->error('INVALID_REQUEST', 'Only one attachment file may be uploaded per request.', 422);
        }
        $validator = Validator::make($input, ['file' => ['required', 'file']]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 'A valid attachment file is required.', 422, $validator->errors()->toArray());
        }

        $result = $upload->execute($request->user(), $contractId, $handoverId, $commandId, $validator->validated()['file']);

        return match ($result['status']) {
            'committed' => $this->success($result['result'], 201),
            'replayed' => $this->success($result['result'], 200),
            'denied' => $this->error('FORBIDDEN', 'Current Resident Engineer handover authority is required.', 403),
            'inaccessible' => $this->error('HANDOVER_NOT_FOUND', 'The active handover was not found.', 404),
            'contract-inactive' => $this->error('HANDOVER_PRECONDITION_FAILED', 'An active contract is required.', 422),
            'stale-handover' => $this->error('HANDOVER_VERSION_CONFLICT', 'Refresh the handover and retry with the current version.', 409),
            'signatures-started' => $this->error('HANDOVER_SIGNATURES_STARTED', 'Attachments are locked after the first party signs this version.', 409),
            'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 'The Idempotency-Key was already used for different file content.', 409),
            default => $this->error('ATTACHMENT_UNAVAILABLE', 'The attachment could not be safely recorded.', 503),
        };
    }

    /** @param array<string,mixed> $errors */
    private function error(string $code, string $message, int $status, array $errors = []): JsonResponse
    {
        $body = ['error' => ['code' => $code, 'message' => $message, 'retryable' => false]];
        if ($errors !== []) {
            $body['error']['field_errors'] = $errors;
        }

        return response()->json($body, $status);
    }

    /** @param array<string,mixed> $data */
    private function success(array $data, int $status): JsonResponse
    {
        return response()->json(['data' => $data, 'meta' => ['data_as_of' => now()->toISOString()]], $status);
    }
}
