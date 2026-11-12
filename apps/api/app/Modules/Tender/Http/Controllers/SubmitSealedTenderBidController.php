<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\SubmitSealedTenderBid;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class SubmitSealedTenderBidController extends Controller
{
    public function __invoke(Request $request, string $tenderId, SubmitSealedTenderBid $service): JsonResponse
    {
        $allowed = ['expected_concurrency_version', 'business_version', 'package_version', 'technical_file_version_id', 'financial_envelope_id', 'team_members'];
        if (array_diff(array_keys($request->all()), $allowed) !== []) {
            return $this->error('INVALID_REQUEST', 'Only declared sealed-bid fields are accepted.', 422);
        }
        $input = $request->validate([
            'expected_concurrency_version' => ['required', 'integer', 'min:1'],
            'business_version' => ['required', 'integer', 'min:1'],
            'package_version' => ['required', 'integer', 'min:1'],
            'technical_file_version_id' => ['required', 'uuid'],
            'financial_envelope_id' => ['required', 'uuid', 'different:technical_file_version_id'],
            'team_members' => ['sometimes', 'array', 'max:100'],
            'team_members.*' => ['required', 'array:member_id,name,role,cv_file_version_id,cv_version'],
            'team_members.*.member_id' => ['required', 'uuid', 'distinct'],
            'team_members.*.name' => ['required', 'string', 'min:1', 'max:240'],
            'team_members.*.role' => ['required', 'string', 'min:1', 'max:120'],
            'team_members.*.cv_file_version_id' => ['required', 'uuid', 'distinct'],
            'team_members.*.cv_version' => ['required', 'integer', 'min:1'],
        ]);
        $user = $request->user();
        $commandId = $request->header('Idempotency-Key');
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        if (! is_string($commandId) || ! preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId)) {
            return $this->error('INVALID_IDEMPOTENCY_KEY', 'A valid Idempotency-Key header is required.', 422);
        }
        $outcome = $service->execute($user, $tenderId, $input + ['command_id' => $commandId]);

        return match ($outcome['status']) {
            'submitted' => response()->json(['data' => $outcome['record']], 202),
            'replayed' => response()->json(['data' => $outcome['record']]),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 'The idempotency key was already used with different input.', 409),
            'stale' => $this->error('VERSION_CONFLICT', 'The Tender version has changed; refresh before submitting.', 409),
            'already-submitted' => $this->error('BID_ALREADY_SUBMITTED', 'This company already submitted its sealed bid.', 409),
            'qualification-not-current' => $this->error('QUALIFICATION_NOT_CURRENT', 'A current passing Tender qualification is required at submission time.', 422),
            'window-closed' => $this->error('TENDER_WINDOW_CLOSED', 'Sealed bids must arrive strictly before the bid deadline.', 422),
            'addenda-unacknowledged' => response()->json(['error' => [
                'code' => 'ADDENDA_ACKNOWLEDGEMENT_REQUIRED',
                'message' => 'Acknowledge every addendum issued to this company before submitting a sealed bid.',
                'retryable' => false,
                'missing_addendum_numbers' => $outcome['missing_addendum_numbers'],
                'missing_addendum_ids' => $outcome['missing_addendum_ids'],
            ]], 422),
            'evidence-invalid' => $this->error('BID_EVIDENCE_INVALID', 'Choose the exact technical file and financial envelope scoped to this company and Tender.', 422),
            'denied' => $this->error('FORBIDDEN', 'Current qualified Estimator bid-submission authority is required.', 403),
            'inaccessible' => $this->error('TENDER_NOT_FOUND', 'Tender or bidder registration not found.', 404),
            default => $this->error('SOURCE_UNAVAILABLE', 'The sealed bid could not be recorded.', 503),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => $status === 409]], $status);
    }
}
