<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\TenderAddendumService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class PublishTenderAddendumController extends Controller
{
    public function __invoke(Request $request, string $tenderId, TenderAddendumService $service): JsonResponse
    {
        if (array_diff(array_keys($request->all()), ['expected_concurrency_version', 'business_version', 'source_clarification_id', 'source_response_version', 'affected_file_version_ids', 'supersedes_number']) !== []) {
            return $this->error('INVALID_REQUEST', 'Only declared addendum fields are accepted.', 422);
        }
        $input = $request->validate([
            'expected_concurrency_version' => ['required', 'integer', 'min:1'],
            'business_version' => ['required', 'integer', 'min:1'],
            'source_clarification_id' => ['required', 'uuid'],
            'source_response_version' => ['required', 'integer', 'min:1'],
            'affected_file_version_ids' => ['required', 'array', 'min:1', 'max:30'],
            'affected_file_version_ids.*' => ['required', 'uuid', 'distinct'],
            'supersedes_number' => ['sometimes', 'nullable', 'integer', 'min:1'],
        ]);
        $input['supersedes_number'] = isset($input['supersedes_number']) ? (int) $input['supersedes_number'] : null;
        $user = $request->user();
        $commandId = $request->header('Idempotency-Key');
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        if (! is_string($commandId) || ! preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId)) {
            return $this->error('INVALID_IDEMPOTENCY_KEY', 'A valid Idempotency-Key header is required.', 422);
        }
        $outcome = $service->publish($user, $tenderId, $input + ['command_id' => $commandId]);

        return match ($outcome['status']) {
            'published' => response()->json(['data' => $outcome['record']], 202),
            'replayed' => response()->json(['data' => $outcome['record']]),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 'The idempotency key conflicts with the stored addendum result or its source history.', 409),
            'stale' => $this->error('VERSION_CONFLICT', 'The Tender package has changed; refresh it before issuing an addendum.', 409),
            'window-closed' => $this->error('TENDER_WINDOW_CLOSED', 'Addenda can only be issued before the bid deadline.', 422),
            'source-not-publishable' => $this->error('ADDENDUM_SOURCE_INVALID', 'The selected scope change response cannot be issued as an addendum.', 422),
            'predecessor-invalid' => $this->error('ADDENDUM_PREDECESSOR_INVALID', 'The selected predecessor does not exist for this Tender or has already been superseded.', 422),
            'documents-invalid' => $this->error('PROJECT_DOCUMENT_VERSION_INVALID', 'Every affected version must be a current project document version not already issued.', 422),
            'denied' => $this->error('FORBIDDEN', 'Current Owner Tender addendum authority is required.', 403),
            'inaccessible' => $this->error('TENDER_NOT_FOUND', 'Tender not found.', 404),
            default => $this->error('SOURCE_UNAVAILABLE', 'The addendum could not be issued.', 503),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => $status === 409]], $status);
    }
}
