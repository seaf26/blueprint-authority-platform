<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignDisciplineFreezeService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class UnfreezeDesignDisciplineController extends Controller
{
    public function __invoke(Request $request, string $projectId, string $discipline, DesignDisciplineFreezeService $service): JsonResponse
    {
        $unknownKeys = array_diff(array_keys($request->all()), ['commandId', 'commandType', 'target', 'expectedConcurrencyVersion', 'fileVersionIds', 'reason']);
        $input = $request->validate([
            'commandId' => ['required', 'uuid'],
            'commandType' => ['required', 'in:design.discipline.unfreeze'],
            'target.recordType' => ['required', 'in:design.discipline-package'],
            'target.recordId' => ['required', 'uuid'],
            'target.businessVersion' => ['required', 'integer', 'min:1'],
            'expectedConcurrencyVersion' => ['required', 'integer', 'min:1'],
            'fileVersionIds' => ['present', 'array', 'size:0'],
            'reason' => ['required', 'string', 'min:1', 'max:2000', 'regex:/\\S/'],
        ]);
        $targetKeys = array_keys($input['target'] ?? []);
        sort($targetKeys);
        if ($unknownKeys !== [] || $targetKeys !== ['businessVersion', 'recordId', 'recordType']) {
            return $this->error('INVALID_REQUEST', 'The discipline unfreeze target is invalid.', 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        $outcome = $service->unfreeze($user, $projectId, $discipline, [
            'command_id' => $input['commandId'],
            'target_record_id' => $input['target']['recordId'],
            'target_business_version' => (int) $input['target']['businessVersion'],
            'expected_record_version' => (int) $input['expectedConcurrencyVersion'],
            'reason' => trim($input['reason']),
        ]);

        return match ($outcome['status']) {
            'unfrozen' => $this->record($outcome['record'], 201),
            'replayed' => $this->record($outcome['record'], 200),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 'The command ID was already used with different input.', 409),
            'stale' => $this->error('VERSION_CONFLICT', 'The discipline package changed after it was read.', 409),
            'not-frozen' => $this->error('DISCIPLINE_NOT_FROZEN', 'The discipline package is not currently frozen.', 409),
            'target-mismatch' => $this->error('INVALID_REQUEST', 'The package does not match the requested discipline.', 422),
            'denied' => $this->error('FORBIDDEN', 'A current Owner CEO grant scoped to this project is required.', 403),
            'inaccessible' => $this->error('NOT_FOUND', 'The discipline package is unavailable.', 404),
            default => $this->error('SOURCE_UNAVAILABLE', 'The discipline package could not be unfrozen.', 503),
        };
    }

    /** @param array<string,mixed>|null $record */
    private function record(?array $record, int $status): JsonResponse
    {
        return $record === null
            ? $this->error('SOURCE_UNAVAILABLE', 'The discipline unfreeze result is unavailable.', 503)
            : response()->json(['data' => $record], $status);
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => $status === 409]], $status);
    }
}
