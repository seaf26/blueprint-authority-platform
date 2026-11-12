<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignProjectConceptGateService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

final class ConfigureDesignProjectConceptGateController extends Controller
{
    public function __invoke(Request $request, string $projectId, DesignProjectConceptGateService $service): JsonResponse
    {
        $unknownKeys = array_diff(array_keys($request->all()), ['enabled', 'expected_settings_version', 'command_id']);
        $enabled = $request->input('enabled');
        if (! is_bool($enabled) && $enabled !== null) {
            return $this->error('INVALID_REQUEST', 'The enabled field must be a JSON boolean or null.', 422);
        }
        $validator = Validator::make($request->all(), [
            'enabled' => ['present', 'nullable'],
            'expected_settings_version' => ['required', 'integer', 'min:0'],
            'command_id' => ['required', 'uuid'],
        ]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 'The concept gate command is invalid.', 422);
        }
        if ($unknownKeys !== []) {
            return $this->error('INVALID_REQUEST', 'Unknown request fields are not accepted.', 422);
        }
        $input = $validator->validated();

        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        $result = $service->configure($user, $projectId, [
            'enabled' => $input['enabled'],
            'expected_settings_version' => (int) $input['expected_settings_version'],
            'command_id' => $input['command_id'],
        ]);

        return match ($result['status']) {
            'created' => $this->record($result['record'], 201),
            'updated', 'replayed' => $this->record($result['record'], 200),
            'version-conflict' => $this->error('VERSION_CONFLICT', 'The project concept gate changed; reload before retrying.', 409),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 'The command ID was used with different input.', 409),
            default => $this->error('PROJECT_NOT_FOUND', 'Project not found.', 404),
        };
    }

    /** @param array<string, mixed>|null $record */
    private function record(?array $record, int $status): JsonResponse
    {
        if ($record === null) {
            return $this->error('SOURCE_UNAVAILABLE', 'The concept gate result is unavailable.', 503);
        }

        return response()->json([
            'data' => $record,
            'meta' => [
                'correlation_id' => (string) Str::uuid(),
                'data_as_of' => now()->toIso8601String(),
                'source_version' => (int) ($record['settings_version'] ?? 1),
            ],
        ], $status, ['Cache-Control' => 'private, no-store, max-age=0', 'Pragma' => 'no-cache']);
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'message' => $message, 'retryable' => false],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1],
        ], $status, ['Cache-Control' => 'private, no-store, max-age=0', 'Pragma' => 'no-cache']);
    }
}
