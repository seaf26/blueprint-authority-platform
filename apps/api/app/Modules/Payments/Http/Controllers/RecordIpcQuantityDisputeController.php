<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\RecordIpcQuantityDispute;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class RecordIpcQuantityDisputeController extends Controller
{
    public function submit(Request $request, string $contractId, RecordIpcQuantityDispute $record): JsonResponse
    {
        $input = $request->all();
        $commandId = $request->header('Idempotency-Key');
        if (! $this->keys($input, ['claimId', 'claimLineId', 'expectedBusinessVersion', 'evidenceFileVersionIds'])
            || ! is_string($commandId) || ! preg_match('/^[0-9a-f-]{36}$/i', $commandId)
            || Validator::make($input, ['claimId' => ['required', 'uuid'], 'claimLineId' => ['required', 'uuid'], 'expectedBusinessVersion' => ['required', 'integer', 'min:1'], 'evidenceFileVersionIds' => ['required', 'array', 'min:1', 'max:20'], 'evidenceFileVersionIds.*' => ['required', 'uuid', 'distinct']])->fails()) {
            return $this->error('VALIDATION_FAILED', 'The request body is invalid.', 400);
        }

        return $this->execute($request, $record, [
            'action' => 'submit', 'command_id' => $commandId, 'contract_id' => $contractId, 'claim_id' => $input['claimId'], 'claim_line_id' => $input['claimLineId'],
            'expected_business_version' => (int) $input['expectedBusinessVersion'], 'evidence_file_version_ids' => $input['evidenceFileVersionIds'],
        ]);
    }

    public function review(Request $request, string $contractId, string $disputeId, RecordIpcQuantityDispute $record): JsonResponse
    {
        $input = $request->all();
        $commandId = $request->header('Idempotency-Key');
        if (! $this->keys($input, ['expectedBusinessVersion', 'supportedQuantity', 'rationale', 'evidenceFileVersionIds']) || ! is_string($commandId) || ! preg_match('/^[0-9a-f-]{36}$/i', $commandId)
            || Validator::make($input, ['expectedBusinessVersion' => ['required', 'integer', 'min:1'], 'supportedQuantity' => ['required', 'string', 'regex:/^(?:0|[1-9][0-9]{0,20})\.[0-9]{9}$/'], 'rationale' => ['required', 'string', 'min:1', 'max:4000'], 'evidenceFileVersionIds' => ['required', 'array', 'min:1', 'max:20'], 'evidenceFileVersionIds.*' => ['required', 'uuid', 'distinct']])->fails()) {
            return $this->error('VALIDATION_FAILED', 'The request body is invalid.', 400);
        }

        return $this->execute($request, $record, ['action' => 're-review', 'command_id' => $commandId, 'contract_id' => $contractId, 'dispute_id' => $disputeId, 'expected_business_version' => (int) $input['expectedBusinessVersion'], 'supported_quantity' => $input['supportedQuantity'], 'rationale' => trim($input['rationale']), 'evidence_file_version_ids' => $input['evidenceFileVersionIds']]);
    }

    public function escalate(Request $request, string $contractId, string $disputeId, RecordIpcQuantityDispute $record): JsonResponse
    {
        $input = $request->all();
        $commandId = $request->header('Idempotency-Key');
        if (! $this->keys($input, ['expectedBusinessVersion']) || ! is_string($commandId) || ! preg_match('/^[0-9a-f-]{36}$/i', $commandId) || Validator::make($input, ['expectedBusinessVersion' => ['required', 'integer', 'min:1']])->fails()) {
            return $this->error('VALIDATION_FAILED', 'The request body is invalid.', 400);
        }

        return $this->execute($request, $record, ['action' => 'escalate', 'command_id' => $commandId, 'contract_id' => $contractId, 'dispute_id' => $disputeId, 'expected_business_version' => (int) $input['expectedBusinessVersion']]);
    }

    public function resolve(Request $request, string $contractId, string $disputeId, RecordIpcQuantityDispute $record): JsonResponse
    {
        $input = $request->all();
        $commandId = $request->header('Idempotency-Key');
        if (! $this->keys($input, ['expectedBusinessVersion', 'supportedQuantity', 'rationale'])
            || ! is_string($commandId) || ! preg_match('/^[0-9a-f-]{36}$/i', $commandId)
            || Validator::make($input, ['expectedBusinessVersion' => ['required', 'integer', 'min:1'], 'supportedQuantity' => ['required', 'string', 'regex:/^(?:0|[1-9][0-9]{0,20})\\.[0-9]{9}$/'], 'rationale' => ['required', 'string', 'min:1', 'max:4000']])->fails()) {
            return $this->error('VALIDATION_FAILED', 'The request body is invalid.', 400);
        }

        return $this->execute($request, $record, ['action' => 'owner-resolve', 'command_id' => $commandId, 'contract_id' => $contractId, 'dispute_id' => $disputeId, 'expected_business_version' => (int) $input['expectedBusinessVersion'], 'supported_quantity' => $input['supportedQuantity'], 'rationale' => trim($input['rationale'])]);
    }

    /** @param array<string,mixed> $input */
    private function execute(Request $request, RecordIpcQuantityDispute $record, array $input): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current Contract-scoped payment dispute authority is required.', 403);
        }
        $result = $record->execute($user, $input);

        return match ($result['status']) {
            'submitted', 'decided', 'escalated' => response()->json(['data' => $result['data']], 201)->header('Cache-Control', 'private, no-store'),
            'replayed' => response()->json(['data' => $result['data']], 200)->header('Cache-Control', 'private, no-store'),
            'idempotency-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 'The Idempotency-Key belongs to a different command.', 409),
            'denied' => $this->error('FORBIDDEN', 'The current exact Contract grant or unset capability gate does not permit this action.', 403),
            'configuration-unavailable' => $this->error('CONFIGURATION_UNAVAILABLE', 'The Contract review window or RE capability is not configured.', 409),
            'window-expired' => $this->error('REVIEW_WINDOW_EXPIRED', 'The configured RE review window has elapsed.', 409),
            'source-changed', 'already-disputed', 'already-decided', 'already-escalated' => $this->error('VERSION_CONFLICT', 'The exact IPC version or dispute history changed.', 409),
            'evidence-required', 'evidence-mismatch', 'qs-reduction-required', 'quantity-invalid', 'not-escalatable' => $this->error('DISPUTE_ACTION_BLOCKED', 'The required exact line, evidence, or preceding decision is unavailable.', 422),
            default => $this->error('NOT_FOUND', 'The requested Contract IPC dispute is unavailable.', 404),
        };
    }

    /**
     * @param  array<string,mixed>  $input
     * @param  list<string>  $expected
     */
    private function keys(array $input, array $expected): bool
    {
        $keys = array_keys($input);
        sort($keys);
        sort($expected);

        return $keys === $expected;
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status)->header('Cache-Control', 'private, no-store');
    }
}
