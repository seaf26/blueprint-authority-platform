<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\SubmitTenderPrequalification;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class SubmitTenderPrequalificationController extends Controller
{
    public function __invoke(Request $request, string $tenderId, SubmitTenderPrequalification $submission): JsonResponse
    {
        if (array_diff(array_keys($request->all()), ['expected_concurrency_version', 'business_version', 'evidence_file_version_ids']) !== []) {
            return $this->error('INVALID_REQUEST', 'Request contains unsupported fields.', 400);
        }
        $input = $request->validate([
            'expected_concurrency_version' => ['required', 'integer', 'min:1'],
            'business_version' => ['required', 'integer', 'min:1'],
            'evidence_file_version_ids' => ['required', 'array', 'min:6', 'max:7'],
            'evidence_file_version_ids.*' => ['required', 'uuid', 'distinct:strict'],
        ]);
        $commandId = $request->header('Idempotency-Key');
        if (! is_string($commandId) || ! preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId)) {
            return $this->error('INVALID_REQUEST', 'A valid Idempotency-Key header is required.', 400);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        $outcome = $submission->execute(
            $user,
            $tenderId,
            $commandId,
            (int) $input['expected_concurrency_version'],
            (int) $input['business_version'],
            $input['evidence_file_version_ids'],
        );

        return match ($outcome['status']) {
            'committed', 'replayed' => $this->record($outcome['result'] ?? [], 202),
            'late', 'late-replayed' => $this->error('PREQUALIFICATION_SUBMISSION_LATE', 'The configured prequalification window has closed.', 422),
            'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 'The idempotency key was used with different input.', 409),
            'stale-business-version', 'stale-concurrency-version' => $this->error('VERSION_CONFLICT', 'The Tender or registration changed; reload its current version before retrying.', 409),
            'evidence-expiry-required' => $this->error('PREQUALIFICATION_EVIDENCE_EXPIRY_REQUIRED', 'One or more selected evidence categories require an expiry date.', 422),
            'evidence-expired' => $this->error('PREQUALIFICATION_EVIDENCE_EXPIRED', 'One or more selected evidence versions are explicitly expired.', 422),
            'evidence-incomplete' => $this->error('PREQUALIFICATION_EVIDENCE_INCOMPLETE', 'The exact required evidence versions are missing, duplicated, mismatched, or outside this registration.', 422),
            'attempt-limit', 'resubmission-not-permitted' => $this->error('PREQUALIFICATION_ATTEMPT_NOT_PERMITTED', 'A further attempt is not permitted for the current qualification state.', 422),
            'denied' => $this->error('FORBIDDEN', 'Current Contractor registration and Tender authority are required.', 403),
            'inaccessible' => $this->error('TENDER_REGISTRATION_NOT_FOUND', 'Tender registration not found.', 404),
            default => $this->error('TENDER_REQUIREMENTS_UNAVAILABLE', 'Tender prequalification requirements are unavailable.', 503),
        };
    }

    /** @param array<string,mixed> $data */
    private function record(array $data, int $status): JsonResponse
    {
        return response()->json(['data' => $data, 'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()]], $status);
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'message' => $message, 'retryable' => $status === 409],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
        ], $status);
    }
}
