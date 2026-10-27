<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignTransmittalService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class CreateDesignTransmittalController extends Controller
{
    public function __invoke(Request $request, string $projectId, DesignTransmittalService $service): JsonResponse
    {
        $unknownKeys = array_diff(array_keys($request->all()), ['commandId', 'includedRevisionIds']);
        $input = $request->validate([
            'commandId' => ['required', 'uuid'],
            'includedRevisionIds' => ['required', 'array', 'min:1', 'max:100'],
            'includedRevisionIds.*' => ['required', 'uuid', 'distinct'],
        ]);
        if ($unknownKeys !== []) {
            return $this->error('INVALID_REQUEST', 'Unknown request fields are not accepted.', 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        $outcome = $service->createDraft($user, $projectId, [
            'command_id' => $input['commandId'],
            'included_revision_ids' => $input['includedRevisionIds'],
        ]);

        return match ($outcome['status']) {
            'created' => $this->record($outcome['record'], 201),
            'replayed' => $this->record($outcome['record'], 200),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 'The command ID was already used with different input.', 409),
            'invalid' => $this->error('INVALID_TRANSMITTAL_PACKAGE', 'A draft requires a nonempty, unique revision list.', 422),
            'inaccessible', 'denied' => $this->error('PROJECT_NOT_FOUND', 'The project or selected revisions are unavailable.', 404),
            default => $this->error('SOURCE_UNAVAILABLE', 'The transmittal draft could not be created.', 503),
        };
    }

    /** @param array<string, mixed>|null $record */
    private function record(?array $record, int $status): JsonResponse
    {
        return $record === null ? $this->error('SOURCE_UNAVAILABLE', 'The transmittal result is unavailable.', 503)
            : response()->json(['data' => $record, 'meta' => $this->meta()], $status);
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false], 'meta' => $this->meta()], $status);
    }

    /** @return array{correlation_id:string,data_as_of:string,source_version:int} */
    private function meta(): array
    {
        return ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1];
    }
}
