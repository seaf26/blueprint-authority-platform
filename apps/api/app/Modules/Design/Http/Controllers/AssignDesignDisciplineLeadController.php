<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignDisciplineLeadAssignmentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class AssignDesignDisciplineLeadController extends Controller
{
    private const DISCIPLINES = ['architectural', 'structural', 'mep', 'low-current', 'civil'];

    public function __invoke(Request $request, string $projectId, string $discipline, DesignDisciplineLeadAssignmentService $assigner): JsonResponse
    {
        if (! in_array($discipline, self::DISCIPLINES, true)) {
            return $this->error('INVALID_REQUEST', 'The requested discipline is invalid.', 422);
        }

        $unknownKeys = array_diff(array_keys($request->all()), ['lead_customer_account_id', 'command_id', 'expected_record_version']);
        $validated = $request->validate([
            'lead_customer_account_id' => ['required', 'uuid'],
            'command_id' => ['required', 'uuid'],
            'expected_record_version' => ['required', 'integer', 'min:0'],
        ]);
        if ($unknownKeys !== []) {
            return $this->error('INVALID_REQUEST', 'Unknown request fields are not accepted.', 422);
        }

        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        $result = $assigner->assign($user, $projectId, $discipline, [
            'lead_customer_account_id' => $validated['lead_customer_account_id'],
            'command_id' => $validated['command_id'],
            'expected_record_version' => (int) $validated['expected_record_version'],
        ]);

        return match ($result['status']) {
            'assigned' => $this->record($result['record'], 201),
            'replayed' => $this->record($result['record'], 200),
            'lead-ineligible' => $this->error('LEAD_NOT_ELIGIBLE', 'The selected lead needs an active Design grant and appointment.', 403),
            'version-conflict' => $this->error('VERSION_CONFLICT', 'The discipline register changed; reload before retrying.', 409),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 'The command ID was used with different input.', 409),
            'frozen' => $this->error('DISCIPLINE_FROZEN', 'A frozen discipline cannot be reconfigured.', 409),
            default => $this->error('PROJECT_NOT_FOUND', 'Project not found.', 404),
        };
    }

    /** @param array<string, mixed>|null $record */
    private function record(?array $record, int $status): JsonResponse
    {
        if ($record === null) {
            return $this->error('SOURCE_UNAVAILABLE', 'The discipline configuration is unavailable.', 503);
        }

        return response()->json([
            'data' => [
                'id' => $record['id'],
                'project_id' => $record['project_id'],
                'discipline' => $record['discipline'],
                'lead_customer_account_id' => $record['lead_customer_account_id'],
                'state' => $record['state'],
                'record_version' => (int) $record['record_version'],
                'business_revision' => (int) $record['business_revision'],
            ],
            'meta' => [
                'correlation_id' => (string) Str::uuid(),
                'data_as_of' => now()->toIso8601String(),
                'source_version' => (int) $record['record_version'],
            ],
        ], $status);
    }

    /** @param array<string, mixed> $details */
    private function error(string $code, string $message, int $status, array $details = []): JsonResponse
    {
        return response()->json([
            'error' => array_merge(['code' => $code, 'message' => $message, 'retryable' => false], $details),
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1],
        ], $status);
    }
}
