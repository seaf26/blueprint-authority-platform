<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Repositories\Contracts\DesignProjectDisciplineRepository;
use App\Modules\Design\Services\DesignDisciplineCatalog;
use App\Modules\Design\Services\DesignWorkspaceAccess;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class DesignProjectDisciplineRegisterController extends Controller
{
    public function __invoke(
        Request $request,
        string $projectId,
        DesignWorkspaceAccess $access,
        DesignDisciplineCatalog $catalog,
        DesignProjectDisciplineRepository $disciplines,
    ): JsonResponse {
        $user = $request->user();
        $visibleDisciplines = $user instanceof User ? $access->visibleDisciplinesForCurrentUser($user, $projectId) : [];
        if ($visibleDisciplines === []) {
            return response()->json([
                'error' => ['code' => 'PROJECT_NOT_FOUND', 'message' => 'Project not found.', 'retryable' => false],
                'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1],
            ], 404);
        }

        $configured = $disciplines->listForProject($projectId)->keyBy('discipline');
        // The lead's display name, so everyone who sees the register sees who leads, not only the director.
        $leadIds = $configured->pluck('lead_customer_account_id')->filter()->unique()->values()->all();
        $leadLabels = $leadIds === [] ? [] : DB::table('customer_accounts')->whereIn('id', $leadIds)->pluck('label', 'id')->all();
        $items = array_map(function (array $item) use ($configured, $leadLabels): array {
            $row = $configured->get($item['code']);

            return [
                'discipline' => $item['code'],
                'configuration_state' => $row === null || $row->lead_customer_account_id === null ? 'not_configured' : 'configured',
                'lead_customer_account_id' => $row?->lead_customer_account_id,
                'lead_label' => $row?->lead_customer_account_id === null ? null : ($leadLabels[$row->lead_customer_account_id] ?? null),
                'state' => $row?->state,
                'record_version' => $row === null ? null : (int) $row->record_version,
                'mep_children' => $item['children'] ?? [],
            ];
        }, array_values(array_filter(
            $catalog->all(),
            static fn (array $item): bool => in_array($item['code'], $visibleDisciplines, true),
        )));

        return response()->json([
            'data' => [
                'kind' => 'project-register',
                'project_id' => $projectId,
                'configuration_state' => count(array_filter($items, fn (array $item): bool => $item['configuration_state'] !== 'configured')) === 0 ? 'configured' : 'incomplete',
                'disciplines' => $items,
            ],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1],
        ]);
    }
}
