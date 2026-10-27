<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignDecisionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class DecideDesignRevisionAsCeoController extends Controller
{
    public function __invoke(Request $request, string $projectId, string $drawingId, string $decision, DesignDecisionService $service): JsonResponse
    {
        if (! in_array($decision, ['approve', 'reject'], true)) {
            return $this->error('INVALID_REQUEST', 'The CEO decision is invalid.', 422);
        }
        $isReject = $decision === 'reject';
        $allowedKeys = ['commandId', 'commandType', 'target', 'expectedConcurrencyVersion', 'fileVersionIds', 'revisionId'];
        if ($isReject) {
            $allowedKeys[] = 'reason';
        }
        $unknownKeys = array_diff(array_keys($request->all()), $allowedKeys);
        $commandType = $isReject ? 'design.ceo.reject' : 'design.ceo.approve';
        $rules = [
            'commandId' => ['required', 'uuid'],
            'commandType' => ['required', 'in:'.$commandType],
            'target.recordType' => ['required', 'in:design.drawing-revision'],
            'target.recordId' => ['required', 'uuid'],
            'target.businessVersion' => ['required', 'integer', 'min:1'],
            'expectedConcurrencyVersion' => ['required', 'integer', 'min:1'],
            'fileVersionIds' => ['present', 'array', 'size:0'],
            'revisionId' => ['required', 'uuid'],
        ];
        if ($isReject) {
            $rules['reason'] = ['required', 'string', 'min:1', 'max:2000', 'regex:/\S/'];
        }
        $input = $request->validate($rules);
        $targetKeys = array_keys($input['target'] ?? []);
        sort($targetKeys);
        if ($unknownKeys !== [] || $targetKeys !== ['businessVersion', 'recordId', 'recordType']
            || $input['target']['recordId'] !== $input['revisionId']) {
            return $this->error('INVALID_REQUEST', 'The CEO decision target is invalid.', 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        $outcome = $service->decideAsCeo($user, $projectId, $drawingId, [
            'command_id' => $input['commandId'],
            'revision_id' => $input['revisionId'],
            'target_business_version' => (int) $input['target']['businessVersion'],
            'expected_record_version' => (int) $input['expectedConcurrencyVersion'],
            'decision' => $isReject ? 'rejected' : 'approved',
            'reason' => $isReject ? trim($input['reason']) : null,
        ]);

        return match ($outcome['status']) {
            'decided' => $this->record($outcome['record'], 201),
            'replayed' => $this->record($outcome['record'], 200),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 'The command ID was already used with different input.', 409),
            'stale' => $this->error('VERSION_CONFLICT', 'The revision changed after it was read.', 409),
            'already-decided' => $this->error('REVISION_ALREADY_DECIDED', 'This revision already has a CEO decision.', 409),
            'signoff-required' => $this->error('TECHNICAL_SIGNOFF_REQUIRED', 'A separate technical sign-off is required first.', 422),
            'separation-denied' => $this->error('SEPARATION_OF_DUTIES', 'The technical signer cannot make the CEO decision.', 403),
            'denied' => $this->error('FORBIDDEN', 'Current Owner CEO authority is required.', 403),
            'inaccessible' => $this->error('NOT_FOUND', 'The exact signed-off revision is unavailable.', 404),
            default => $this->error('SOURCE_UNAVAILABLE', 'The CEO decision could not be completed.', 503),
        };
    }

    /** @param array<string,mixed>|null $record */
    private function record(?array $record, int $status): JsonResponse
    {
        return $record === null
            ? $this->error('SOURCE_UNAVAILABLE', 'The CEO decision result is unavailable.', 503)
            : response()->json(['data' => $record], $status);
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => $status === 409]], $status);
    }
}
