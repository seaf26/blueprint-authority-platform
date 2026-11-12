<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\ConfigureDesignProjectTransmittalReviewSla;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

final class ConfigureDesignProjectTransmittalReviewSlaController extends Controller
{
    public function __invoke(Request $request, string $projectId, ConfigureDesignProjectTransmittalReviewSla $service): JsonResponse
    {
        $unknownKeys = array_diff(array_keys($request->all()), ['commandId', 'expectedSettingsVersion', 'reviewDurationSeconds']);
        $validator = Validator::make($request->all(), [
            'commandId' => ['required', 'uuid'],
            'expectedSettingsVersion' => ['required', 'integer', 'min:0'],
            'reviewDurationSeconds' => ['present', 'nullable', 'integer', 'min:1', 'max:4294967295'],
        ]);
        if ($validator->fails() || $unknownKeys !== []) {
            return $this->error('INVALID_REQUEST', 'The Design review SLA configuration command is invalid.', 422);
        }
        $input = $validator->validated();
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        $result = $service->handle($user, $projectId, [
            'command_id' => $input['commandId'],
            'expected_settings_version' => (int) $input['expectedSettingsVersion'],
            'review_duration_seconds' => $input['reviewDurationSeconds'] === null ? null : (int) $input['reviewDurationSeconds'],
        ]);

        return match ($result['status']) {
            'created' => $this->record($result['record'], 201),
            'updated', 'replayed' => $this->record($result['record'], 200),
            'version-conflict' => $this->error('VERSION_CONFLICT', 'The project review SLA changed; reload before retrying.', 409),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 'The command ID was used with different input.', 409),
            'denied' => $this->error('FORBIDDEN', 'A current project-scoped Design review SLA configuration grant is required.', 403),
            'inaccessible' => $this->error('NOT_FOUND', 'Project not found.', 404),
            default => $this->error('SOURCE_UNAVAILABLE', 'The Design review SLA could not be configured.', 503),
        };
    }

    /** @param array<string,mixed>|null $record */
    private function record(?array $record, int $status): JsonResponse
    {
        if ($record === null) {
            return $this->error('SOURCE_UNAVAILABLE', 'The Design review SLA result is unavailable.', 503);
        }

        return response()->json([
            'data' => $record,
            'meta' => [
                'correlationId' => (string) Str::uuid(),
                'dataAsOf' => now()->toISOString(),
                'sourceVersion' => (int) $record['settingsVersion'],
            ],
        ], $status, ['Cache-Control' => 'private, no-store, max-age=0', 'Pragma' => 'no-cache']);
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'message' => $message, 'retryable' => false],
            'meta' => ['correlationId' => (string) Str::uuid(), 'dataAsOf' => now()->toISOString(), 'sourceVersion' => 1],
        ], $status, ['Cache-Control' => 'private, no-store, max-age=0', 'Pragma' => 'no-cache']);
    }
}
