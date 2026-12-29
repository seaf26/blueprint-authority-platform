<?php

namespace App\Modules\IdentityAccess\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\IdentityAccess\Authorisation\TeamJobCatalogue;
use App\Modules\IdentityAccess\Services\CompanyTeams;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/** Spec 369 part 1: the Your team page — a company's team size and who does each job. */
final class CompanyTeamController extends Controller
{
    public function show(Request $request, CompanyTeams $teams): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $result = $teams->readOwn($user);

        return $result['status'] === 'available' ? $this->ok($result['team']) : $this->error('NOT_FOUND', 'No active company account.', 404);
    }

    public function update(Request $request, CompanyTeams $teams): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $input = $request->json()->all();
        $keys = array_keys($input);
        sort($keys);
        $type = $input['company_type'] ?? null;
        $size = $input['team_size'] ?? null;
        $version = $input['record_version'] ?? null;
        $assignments = $input['assignments'] ?? null;
        if ($keys !== ['assignments', 'company_type', 'record_version', 'team_size'] || ! is_string($type)
            || ! in_array($size, TeamJobCatalogue::SIZES, true) || ! is_int($version) || $version < 0
            || ! is_array($assignments) || ($assignments !== [] && array_is_list($assignments))) {
            return $this->error('VALIDATION_FAILED', 'Send company_type, record_version, team_size and assignments.', 422);
        }
        foreach ($assignments as $ids) {
            if (! is_array($ids) || ! array_is_list($ids) || array_filter($ids, static fn ($id): bool => ! is_string($id) || ! Str::isUuid($id)) !== []) {
                return $this->error('VALIDATION_FAILED', 'Each job takes a list of account ids.', 422);
            }
        }

        $result = $teams->save($user, $type, $size, $assignments, $version);

        return match ($result['status']) {
            'updated' => $this->ok($result['team'] + ['access_changes' => $result['access']]),
            'conflict' => $this->error('VERSION_CONFLICT', 'The team changed. Reload and try again.', 409),
            'invalid' => $this->error('VALIDATION_FAILED', 'Unknown job for this team size, or a person who is not in the company.', 422),
            default => $this->error('FORBIDDEN', 'A current company administrator account is required.', 403),
        };
    }

    /** @param array<string,mixed> $data */
    private function ok(array $data): JsonResponse
    {
        return response()->json([
            'data' => $data,
            'meta' => ['correlationId' => (string) Str::uuid(), 'dataAsOf' => now()->toISOString()],
        ])->header('Cache-Control', 'private, no-store');
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
