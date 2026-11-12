<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\SubmitSiteContractorDrawingDispute;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class SubmitSiteContractorDrawingDisputeController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $reviewId, SubmitSiteContractorDrawingDispute $dispute): JsonResponse
    {
        $user = $request->user();
        $input = $request->all();
        $keys = array_keys($input);
        sort($keys);
        if (! $user instanceof User || $keys !== ['evidenceFileVersionIds', 'reason']) {
            return $this->error('VALIDATION_FAILED', 'A reason and exact evidence FileVersion IDs are required.', 400);
        }
        $validator = Validator::make($input, [
            'reason' => ['required', 'string', 'min:1', 'max:10000'],
            'evidenceFileVersionIds' => ['required', 'array', 'min:1', 'max:20'],
            'evidenceFileVersionIds.*' => ['required', 'uuid', 'distinct'],
        ]);
        $commandId = $request->header('Idempotency-Key');
        if ($validator->fails() || trim((string) ($input['reason'] ?? '')) === '' || ! is_string($commandId) || mb_strlen($commandId) < 3 || mb_strlen($commandId) > 128) {
            return $this->error('VALIDATION_FAILED', 'The request body or Idempotency-Key is invalid.', 400);
        }

        $result = $dispute->execute($user, [
            'command_id' => $commandId,
            'contract_id' => $contractId,
            'review_id' => $reviewId,
            'review_business_version' => 1,
            'reason' => $input['reason'],
            'evidence_file_version_ids' => array_values($input['evidenceFileVersionIds']),
        ]);

        return match ($result['status']) {
            'submitted' => response()->json(['data' => $result['result']], 201),
            'replayed' => response()->json(['data' => $result['result']], 200),
            'denied' => $this->error('FORBIDDEN', 'Current awarded Contractor Site authority is required.', 403),
            'source-changed', 'retry-conflict' => $this->error('VERSION_CONFLICT', 'The review, evidence, or idempotency key changed.', 409),
            'already-disputed' => $this->error('DISPUTE_EXISTS', 'A dispute was already submitted for this exact review.', 409),
            default => $this->error('NOT_FOUND', 'The rejected or returned drawing review is unavailable.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
