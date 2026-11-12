<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\UploadTenderPrequalificationEvidence;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Str;

final class UploadTenderPrequalificationEvidenceController extends Controller
{
    public function __invoke(
        Request $request,
        string $tenderId,
        string $registrationId,
        UploadTenderPrequalificationEvidence $upload,
    ): JsonResponse {
        $providedKeys = array_merge(array_keys($request->input()), array_keys($request->allFiles()));
        if (array_diff($providedKeys, ['evidence_kind', 'expires_at', 'file']) !== []) {
            return $this->error('INVALID_REQUEST', 'Request contains unsupported fields.', 400);
        }

        $input = $request->validate([
            'evidence_kind' => ['required', 'string', 'max:64'],
            'expires_at' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'file' => ['required', 'file'],
        ]);
        $commandId = $request->header('Idempotency-Key');
        if (! is_string($commandId) || ! preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId)) {
            return $this->error('INVALID_REQUEST', 'A valid Idempotency-Key header is required.', 400);
        }

        $user = $request->user();
        $file = $request->file('file');
        if (! $user instanceof User || ! $file instanceof UploadedFile) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        $outcome = $upload->execute(
            $user,
            $tenderId,
            $registrationId,
            $commandId,
            $input['evidence_kind'],
            $input['expires_at'] ?? null,
            $file,
        );

        return match ($outcome['status']) {
            'created' => $this->record($outcome['record'] ?? [], 201),
            'replayed' => $this->record($outcome['record'] ?? [], 200),
            'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 'The idempotency key was used with different input.', 409),
            'category-not-required' => $this->error('EVIDENCE_CATEGORY_NOT_REQUIRED', 'This evidence category is not required by the Tender package.', 422),
            'format-not-allowed' => $this->error('EVIDENCE_FORMAT_NOT_ALLOWED', 'The file format is not accepted for this evidence category.', 422),
            'expiry-required' => $this->error('EVIDENCE_EXPIRY_REQUIRED', 'This Tender evidence category requires an expiry date.', 422),
            'expired' => $this->error('EVIDENCE_EXPIRED', 'Tender evidence cannot already be expired.', 422),
            'denied' => $this->error('FORBIDDEN', 'Current registration and Tender authority are required.', 403),
            'inaccessible' => $this->error('REGISTRATION_NOT_FOUND', 'Tender registration not found.', 404),
            default => $this->error('SOURCE_UNAVAILABLE', 'Tender evidence requirements are unavailable.', 503),
        };
    }

    /** @param array<string,mixed> $record */
    private function record(array $record, int $status): JsonResponse
    {
        return response()->json([
            'data' => $record,
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
        ], $status);
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'message' => $message, 'retryable' => $status === 409],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
        ], $status);
    }
}
