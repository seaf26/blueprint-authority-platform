<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignDependencyService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

final class ListDesignDependencyResponsiblesController extends Controller
{
    private const DISCIPLINES = ['architectural', 'structural', 'mep', 'low-current', 'civil'];

    public function __invoke(Request $request, string $projectId, DesignDependencyService $dependencies): JsonResponse
    {
        if (array_diff(array_keys($request->query()), ['upstream_discipline', 'blocked_discipline']) !== []) {
            return $this->error('INVALID_DEPENDENCY_QUERY', 422);
        }
        $input = $request->validate([
            'upstream_discipline' => ['required', 'string', Rule::in(self::DISCIPLINES)],
            'blocked_discipline' => ['required', 'string', Rule::in(self::DISCIPLINES)],
        ]);
        if ($input['upstream_discipline'] === $input['blocked_discipline']) {
            return $this->error('INVALID_DEPENDENCY_QUERY', 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('PROJECT_NOT_FOUND', 404);
        }

        $result = $dependencies->eligibleResponsibles(
            $user,
            $projectId,
            $input['upstream_discipline'],
            $input['blocked_discipline'],
        );
        if ($result['status'] !== 'available') {
            return $this->error('PROJECT_NOT_FOUND', 404);
        }

        return response()->json([
            'data' => ['project_id' => $projectId, 'items' => $result['items']],
            'meta' => $this->meta(),
        ]);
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
