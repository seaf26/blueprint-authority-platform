<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignDependencyService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class CloseDesignDependencyController extends Controller
{
    public function __invoke(Request $request, string $projectId, string $dependencyId, DesignDependencyService $dependencies): JsonResponse
    {
        if (array_diff(array_keys($request->all()), ['command_id', 'expected_record_version', 'resolution']) !== []) {
            return $this->error('INVALID_DEPENDENCY_CLOSURE', 422);
        }
        $input = $request->validate([
            'command_id' => ['required', 'uuid'],
            'expected_record_version' => ['required', 'integer', 'min:1'],
            'resolution' => ['required', 'string', 'min:1', 'max:2000'],
        ]);
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('PROJECT_NOT_FOUND', 404);
        }

        $result = $dependencies->close($user, $projectId, $dependencyId, $input);

        return match ($result['status']) {
            'closed', 'replayed' => response()->json(['data' => $result['record'], 'meta' => $this->meta()]),
            'denied' => $this->error('PROJECT_NOT_FOUND', 404),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 409),
            'version-conflict' => $this->error('VERSION_CONFLICT', 409),
            default => $this->error('INVALID_DEPENDENCY_CLOSURE', 422),
        };
    }

    /** @return array<string, mixed> */
    private function meta(): array
    {
        return ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1];
    }

    private function error(string $code, int $status): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'message' => 'The requested Design dependency operation is unavailable.', 'retryable' => false],
            'meta' => $this->meta(),
        ], $status);
    }
}
