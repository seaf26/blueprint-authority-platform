<?php

namespace App\Modules\IdentityAccess\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\IdentityAccess\Projects\ProjectReadReference;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\IdentityAccess\Services\PermittedProjectAccess;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class PermittedProjectController extends Controller
{
    public function __invoke(
        Request $request,
        string $projectId,
        CurrentCustomerAuthority $authority,
        PermittedProjectAccess $projectAccess,
        ProjectReadReferenceReader $projects,
    ): JsonResponse {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->unsupportedPrincipal();
        }

        try {
            $selectors = $projectAccess->selectors($request->query(), false);
            if (isset($selectors['error'])) {
                return $this->invalidRequest($selectors['error']);
            }

            if ($authority->customerAccountFor($user) === null) {
                return $this->unsupportedPrincipal();
            }

            $project = $projects->find($projectId);
            if ($project === null || ! $projectAccess->allows($user, $project, $selectors)) {
                return $this->notFound();
            }
        } catch (QueryException) {
            return $this->sourceUnavailable();
        }

        return response()->json([
            'data' => $this->projectData($project, $authority->customerAccountFor($user)->company_id === $project->ownerCompanyId
                && $authority->roleForProjectAction($user, 'project.settings.manage', $projectId, AppointmentRequirement::None, ['owner-ceo', 'owner-project-manager']) !== null),
            'meta' => [
                'correlation_id' => (string) Str::uuid(),
                'data_as_of' => now()->toIso8601String(),
                'source_version' => $project->recordVersion,
            ],
        ]);
    }

    private function unsupportedPrincipal(): JsonResponse
    {
        return response()->json([
            'error' => ['code' => 'UNSUPPORTED_PRINCIPAL', 'message' => 'This principal is not supported.', 'retryable' => false],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1],
        ], 403);
    }

    /** @param array{field:string,code:string} $fieldError */
    private function invalidRequest(array $fieldError): JsonResponse
    {
        return response()->json([
            'error' => [
                'code' => 'INVALID_REQUEST',
                'message' => 'Request is invalid.',
                'retryable' => false,
                'field_errors' => [$fieldError],
            ],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1],
        ], 400);
    }

    private function sourceUnavailable(): JsonResponse
    {
        return response()->json([
            'error' => ['code' => 'SOURCE_UNAVAILABLE', 'message' => 'Required source is unavailable.', 'retryable' => true],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1],
        ], 503);
    }

    private function notFound(): JsonResponse
    {
        return response()->json([
            'error' => [
                'code' => 'PROJECT_NOT_FOUND',
                'message' => 'Project not found.',
                'retryable' => false,
            ],
            'meta' => [
                'correlation_id' => (string) Str::uuid(),
                'data_as_of' => now()->toIso8601String(),
                'source_version' => 1,
            ],
        ], 404);
    }

    /** @return array{id: string, label: string, record_version: int, settings: array{settings_version: int, timezone: ?string, currency: ?string, ui_locale: ?string, country: ?string, can_manage: bool}} */
    private function projectData(ProjectReadReference $project, bool $canManage): array
    {
        return [
            'id' => $project->id,
            'label' => $project->label,
            'record_version' => $project->recordVersion,
            'settings' => [
                'settings_version' => $project->settingsVersion,
                'timezone' => $project->timezone,
                'currency' => $project->currency,
                'ui_locale' => $project->uiLocale,
                'country' => $project->country,
                'can_manage' => $canManage,
            ],
        ];
    }
}
