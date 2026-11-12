<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignTransmittalService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class IssueDesignTransmittalController extends Controller
{
    public function __invoke(Request $request, string $projectId, string $transmittalId, DesignTransmittalService $service): JsonResponse
    {
        $unknownKeys = array_diff(array_keys($request->all()), ['commandId', 'commandType', 'target', 'expectedConcurrencyVersion', 'fileVersionIds']);
        $input = $request->validate([
            'commandId' => ['required', 'uuid'],
            'commandType' => ['required', 'in:design.transmittal.issue'],
            'target.recordType' => ['required', 'in:design.transmittal'],
            'target.recordId' => ['required', 'uuid'],
            'target.businessVersion' => ['required', 'integer', 'min:1'],
            'expectedConcurrencyVersion' => ['required', 'integer', 'min:1'],
            'fileVersionIds' => ['required', 'array', 'min:1', 'max:100'],
            'fileVersionIds.*' => ['required', 'uuid', 'distinct'],
        ]);
        $targetKeys = array_keys($input['target'] ?? []);
        sort($targetKeys);
        if ($unknownKeys !== [] || $targetKeys !== ['businessVersion', 'recordId', 'recordType']
            || $input['target']['recordId'] !== $transmittalId || (int) $input['target']['businessVersion'] !== 1) {
            return $this->error('INVALID_REQUEST', 'The issue command target is invalid.', 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        $outcome = $service->issue($user, $projectId, $transmittalId, [
            'command_id' => $input['commandId'],
            'expected_record_version' => $input['expectedConcurrencyVersion'],
            'file_version_ids' => $input['fileVersionIds'],
        ]);

        return match ($outcome['status']) {
            'issued' => $this->record($outcome['record'], 201),
            'replayed' => $this->record($outcome['record'], 200),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 'The command ID was already used with different input.', 409),
            'stale' => $this->error('VERSION_CONFLICT', 'The draft changed after it was read.', 409),
            'concept-gate-unconfigured' => $this->error('CONCEPT_GATE_UNCONFIGURED', 'Configure the project Architectural concept gate before formal issue.', 409),
            'concept-approval-required' => $this->error('CONCEPT_APPROVAL_REQUIRED', 'An approved Architectural concept is required before formal issue.', 409),
            'invalid' => $this->error('TRANSMITTAL_PACKAGE_INVALID', 'A cover letter and the exact nonempty draft revision set are required.', 422),
            'inaccessible', 'denied' => $this->error('TRANSMITTAL_NOT_AVAILABLE', 'The transmittal is unavailable or inaccessible.', 404),
            default => $this->error('SOURCE_UNAVAILABLE', 'The issue command could not be completed.', 503),
        };
    }

    /** @param array<string, mixed>|null $record */
    private function record(?array $record, int $status): JsonResponse
    {
        return $record === null ? $this->error('SOURCE_UNAVAILABLE', 'The transmittal result is unavailable.', 503)
            : response()->json(['data' => $record], $status);
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
