<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignTransmittalService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ReceiveDesignTransmittalController extends Controller
{
    public function __invoke(Request $request, string $projectId, string $transmittalId, DesignTransmittalService $service): JsonResponse
    {
        $unknownKeys = array_diff(array_keys($request->all()), [
            'commandId', 'commandType', 'target', 'expectedConcurrencyVersion', 'fileVersionIds', 'reviewerCustomerAccountIds',
        ]);
        $input = $request->validate([
            'commandId' => ['required', 'uuid'],
            'commandType' => ['required', 'in:design.transmittal.receive'],
            'target.recordType' => ['required', 'in:design.transmittal'],
            'target.recordId' => ['required', 'uuid'],
            'target.businessVersion' => ['required', 'integer', 'min:1'],
            'expectedConcurrencyVersion' => ['required', 'integer', 'min:1'],
            'fileVersionIds' => ['present', 'array', 'size:0'],
            'reviewerCustomerAccountIds' => ['required', 'array', 'min:1'],
            'reviewerCustomerAccountIds.*' => ['required', 'uuid', 'distinct'],
        ]);
        $targetKeys = array_keys($input['target'] ?? []);
        sort($targetKeys);
        if ($unknownKeys !== [] || $targetKeys !== ['businessVersion', 'recordId', 'recordType']
            || $input['target']['recordId'] !== $transmittalId) {
            return $this->error('INVALID_REQUEST', 'The receipt command target is invalid.', 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        $outcome = $service->receive($user, $projectId, $transmittalId, [
            'command_id' => $input['commandId'],
            'target_business_version' => (int) $input['target']['businessVersion'],
            'expected_record_version' => (int) $input['expectedConcurrencyVersion'],
            'reviewer_account_ids' => $input['reviewerCustomerAccountIds'],
        ]);

        return match ($outcome['status']) {
            'received' => $this->record($outcome['record'], 201),
            'replayed' => $this->record($outcome['record'], 200),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 'The command ID was already used with different input.', 409),
            'already-received' => $this->error('TRANSMITTAL_ALREADY_RECEIVED', 'This issued transmittal already has a receipt.', 409),
            'stale' => $this->error('VERSION_CONFLICT', 'The issued transmittal changed after it was read.', 409),
            'invalid', 'reviewer-ineligible' => $this->error('REVIEWER_NOT_ELIGIBLE', 'One or more selected reviewers do not have current Owner review access.', 422),
            'denied' => $this->error('FORBIDDEN', 'Current Owner Document Controller authority is required.', 403),
            'inaccessible' => $this->error('NOT_FOUND', 'The issued transmittal is unavailable.', 404),
            default => $this->error('SOURCE_UNAVAILABLE', 'The receipt command could not be completed.', 503),
        };
    }

    /** @param array<string,mixed>|null $record */
    private function record(?array $record, int $status): JsonResponse
    {
        return $record === null
            ? $this->error('SOURCE_UNAVAILABLE', 'The receipt result is unavailable.', 503)
            : response()->json(['data' => $record], $status);
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
