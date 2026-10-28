<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignDisciplineFreezeService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class FreezeDesignDisciplineController extends Controller
{
    public function __invoke(Request $request, string $projectId, string $discipline, DesignDisciplineFreezeService $service): JsonResponse
    {
        $unknownKeys = array_diff(array_keys($request->all()), ['commandId', 'commandType', 'target', 'expectedConcurrencyVersion', 'fileVersionIds']);
        $input = $request->validate([
            'commandId' => ['required', 'uuid'],
            'commandType' => ['required', 'in:design.discipline.freeze'],
            'target.recordType' => ['required', 'in:design.discipline-package'],
            'target.recordId' => ['required', 'uuid'],
            'target.businessVersion' => ['required', 'integer', 'min:1'],
            'expectedConcurrencyVersion' => ['required', 'integer', 'min:1'],
            'fileVersionIds' => ['present', 'array', 'size:0'],
        ]);
        $targetKeys = array_keys($input['target'] ?? []);
        sort($targetKeys);
        if ($unknownKeys !== [] || $targetKeys !== ['businessVersion', 'recordId', 'recordType']) {
            return $this->error('INVALID_REQUEST', 'The discipline freeze target is invalid.', 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        $outcome = $service->freeze($user, $projectId, $discipline, [
            'command_id' => $input['commandId'],
            'target_record_id' => $input['target']['recordId'],
            'target_business_version' => (int) $input['target']['businessVersion'],
            'expected_record_version' => (int) $input['expectedConcurrencyVersion'],
        ]);

        return match ($outcome['status']) {
            'frozen' => $this->record($outcome['record'], 201),
            'replayed' => $this->record($outcome['record'], 200),
            'blocked' => $this->error('GUARD_FAILED', 'The discipline package has unresolved items.', 422, $outcome['blockers'] ?? []),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 'The command ID was already used with different input.', 409),
            'stale' => $this->error('VERSION_CONFLICT', 'The discipline package changed after it was read.', 409),
            'already-frozen' => $this->error('DISCIPLINE_FROZEN', 'The discipline package is already frozen.', 409),
            'target-mismatch' => $this->error('INVALID_REQUEST', 'The package does not match the requested discipline.', 422),
            'denied' => $this->error('FORBIDDEN', 'Current scoped freeze authority is required.', 403),
            'inaccessible' => $this->error('NOT_FOUND', 'The discipline package is unavailable.', 404),
            default => $this->error('SOURCE_UNAVAILABLE', 'The discipline package could not be frozen.', 503),
        };
    }

    /** @param array<string,mixed>|null $record */
    private function record(?array $record, int $status): JsonResponse
    {
        return $record === null
            ? $this->error('SOURCE_UNAVAILABLE', 'The discipline freeze result is unavailable.', 503)
            : response()->json(['data' => $record], $status);
    }

    /** @param list<array<string,mixed>> $blockers */
    private function error(string $code, string $message, int $status, array $blockers = []): JsonResponse
    {
        $error = ['code' => $code, 'message' => $message, 'retryable' => $status === 409];
        if ($blockers !== []) {
            $error['blockers'] = $blockers;
        }

        return response()->json(['error' => $error], $status);
    }
}
