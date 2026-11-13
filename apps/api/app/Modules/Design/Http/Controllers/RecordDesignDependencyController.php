<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignDependencyService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

final class RecordDesignDependencyController extends Controller
{
    private const DISCIPLINES = ['architectural', 'structural', 'mep', 'low-current', 'civil'];

    public function __invoke(Request $request, string $projectId, DesignDependencyService $dependencies): JsonResponse
    {
        if (array_diff(array_keys($request->all()), [
            'command_id', 'upstream_discipline', 'blocked_discipline', 'reason', 'responsible_customer_account_id',
        ]) !== []) {
            return $this->error('INVALID_DEPENDENCY', 422);
        }
        $input = $request->validate([
            'command_id' => ['required', 'uuid'],
            'upstream_discipline' => ['required', 'string', Rule::in(self::DISCIPLINES)],
            'blocked_discipline' => ['required', 'string', Rule::in(self::DISCIPLINES)],
            'reason' => ['required', 'string', 'min:1', 'max:2000'],
            'responsible_customer_account_id' => ['required', 'uuid'],
        ]);
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('PROJECT_NOT_FOUND', 404);
        }

        $result = $dependencies->record($user, $projectId, $input);

        return match ($result['status']) {
            'recorded' => response()->json(['data' => $result['record'], 'meta' => $this->meta()], 201),
            'replayed' => response()->json(['data' => $result['record'], 'meta' => $this->meta()]),
            'denied' => $this->error('PROJECT_NOT_FOUND', 404),
            'responsible-ineligible' => $this->error('DEPENDENCY_OWNER_NOT_ELIGIBLE', 403),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 409),
            default => $this->error('INVALID_DEPENDENCY', 422),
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
