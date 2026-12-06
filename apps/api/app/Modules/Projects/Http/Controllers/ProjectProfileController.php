<?php

namespace App\Modules\Projects\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Projects\Services\ProjectProfile;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/** Stitch M1 project profile: read it with project access, change it as the Owner CEO or Project Manager. */
final class ProjectProfileController extends Controller
{
    public function show(Request $request, string $projectId, ProjectProfile $profiles): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $result = $profiles->read($user, strtolower($projectId));
        if ($result['status'] !== 'available') {
            return $this->error('PROJECT_NOT_FOUND', 'Project not found.', 404);
        }

        return $this->profile($result['profile'], 200);
    }

    public function update(Request $request, string $projectId, ProjectProfile $profiles): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $input = $request->json()->all();
        $keys = ['expected_profile_version', 'project_type', 'location', 'budget', 'site_area_m2', 'gfa_m2'];
        if (! $request->isJson()
            || array_diff(array_keys($input), $keys) !== [] || array_diff($keys, array_keys($input)) !== []
            || ! is_int($input['expected_profile_version']) || $input['expected_profile_version'] < 1
            || ! ($input['project_type'] === null || (is_string($input['project_type']) && in_array($input['project_type'], ProjectProfile::TYPES, true)))
            || ! ProjectProfile::validLocation($input['location'])
            || ! ProjectProfile::validBudget($input['budget'])
            || ! ProjectProfile::validArea($input['site_area_m2'])
            || ! ProjectProfile::validArea($input['gfa_m2'])) {
            return $this->error('VALIDATION_FAILED', 'The project profile is invalid.', 422);
        }

        $result = $profiles->update($user, strtolower($projectId), $input['expected_profile_version'], [
            'project_type' => $input['project_type'],
            'location' => $input['location'],
            'budget' => $input['budget'],
            'site_area_m2' => $input['site_area_m2'],
            'gfa_m2' => $input['gfa_m2'],
        ], $request->ip());

        return match ($result['status']) {
            'updated' => $this->profile($result['profile'], 200),
            'conflict' => $this->error('PROFILE_VERSION_CONFLICT', 'The profile changed since it was read.', 409),
            'denied' => $this->error('FORBIDDEN', 'You cannot change this project profile.', 403),
            default => $this->error('PROJECT_NOT_FOUND', 'Project not found.', 404),
        };
    }

    /** @param array<string,mixed> $profile */
    private function profile(array $profile, int $status): JsonResponse
    {
        return response()->json(['data' => $profile, 'meta' => ['correlation_id' => (string) Str::uuid()]], $status)
            ->header('Cache-Control', 'private, no-store');
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
