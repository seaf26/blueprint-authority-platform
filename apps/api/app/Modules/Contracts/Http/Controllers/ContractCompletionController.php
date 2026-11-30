<?php

namespace App\Modules\Contracts\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Contracts\DTOs\ConfigureContractCompletion;
use App\Modules\Contracts\DTOs\ContractCompletionCommand;
use App\Modules\Contracts\DTOs\CountersignContractCompletionCertificate;
use App\Modules\Contracts\DTOs\DecideContractDefectClosure;
use App\Modules\Contracts\DTOs\IssueContractCompletionCertificate;
use App\Modules\Contracts\DTOs\RecordContractDefectCorrection;
use App\Modules\Contracts\DTOs\ReportContractDefect;
use App\Modules\Contracts\Services\ContractCompletionWorkflow;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

final class ContractCompletionController extends Controller
{
    public function read(Request $request, string $contractId, ContractCompletionWorkflow $workflow): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'UNAUTHENTICATED']], 401);
        }
        $result = $workflow->read($user, $contractId);

        return match ($result['status']) {
            'ok' => response()->json(['data' => $result['data'], 'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toISOString()]]),
            'inaccessible' => response()->json(['error' => ['code' => 'CONTRACT_NOT_FOUND']], 404),
            default => response()->json(['error' => ['code' => 'FORBIDDEN']], 403),
        };
    }

    public function configure(Request $request, string $contractId, ContractCompletionWorkflow $workflow): JsonResponse
    {
        return $this->command($request, $contractId, 'configure', null, [
            'expected_configuration_record_version' => ['required', 'integer', 'min:0'],
            'defects_liability_duration_days' => ['present', 'nullable', 'integer', 'min:1', 'max:36500'],
            'defect_closure_authority_role_id' => ['present', 'nullable', 'string', 'max:96'],
        ], $workflow);
    }

    public function issueCertificate(Request $request, string $contractId, ContractCompletionWorkflow $workflow): JsonResponse
    {
        return $this->command($request, $contractId, 'issue', null, ['expected_contract_record_version' => ['required', 'integer', 'min:1'], 'effective_date' => ['required', 'date_format:Y-m-d'], 'outstanding_items' => ['present', 'array', 'max:100'], 'outstanding_items.*' => ['required', 'string', 'max:2000'], 'evidence_file_version_ids' => ['present', 'array', 'max:30'], 'evidence_file_version_ids.*' => ['required', 'uuid', 'distinct']], $workflow);
    }

    public function countersignCertificate(Request $request, string $contractId, string $certificateId, ContractCompletionWorkflow $workflow): JsonResponse
    {
        return $this->command($request, $contractId, 'countersign', $certificateId, ['certificate_version' => ['required', 'integer', 'min:1']], $workflow);
    }

    public function reportDefect(Request $request, string $contractId, ContractCompletionWorkflow $workflow): JsonResponse
    {
        return $this->command($request, $contractId, 'report', null, ['certificate_id' => ['required', 'uuid'], 'certificate_version' => ['required', 'integer', 'min:1'], 'description' => ['required', 'string', 'max:10000'], 'responsible_party_reference' => ['required', 'uuid'], 'evidence_file_version_ids' => ['present', 'array', 'max:30'], 'evidence_file_version_ids.*' => ['required', 'uuid', 'distinct']], $workflow);
    }

    public function recordCorrection(Request $request, string $contractId, string $defectId, ContractCompletionWorkflow $workflow): JsonResponse
    {
        return $this->command($request, $contractId, 'correct', $defectId, ['correction' => ['required', 'string', 'max:10000'], 'evidence_file_version_ids' => ['present', 'array', 'max:30'], 'evidence_file_version_ids.*' => ['required', 'uuid', 'distinct']], $workflow);
    }

    public function decideClosure(Request $request, string $contractId, string $defectId, ContractCompletionWorkflow $workflow): JsonResponse
    {
        return $this->command($request, $contractId, 'close', $defectId, ['decision' => ['required', 'in:accept,reject'], 'reason' => ['required', 'string', 'max:4000']], $workflow);
    }

    /** @param array<string, array<int, string>> $rules */
    private function command(Request $request, string $contractId, string $action, ?string $resourceId, array $rules, ContractCompletionWorkflow $workflow): JsonResponse
    {
        $input = $request->all();
        $keys = array_keys($input);
        sort($keys);
        // Only top-level fields are request keys; `field.*` entries are element rules.
        $expected = array_values(array_filter(array_keys($rules), static fn (string $field): bool => ! str_contains($field, '.')));
        sort($expected);
        $key = $request->header('Idempotency-Key');
        if ($keys !== $expected || ! is_string($key) || ! Str::isUuid($key)) {
            return response()->json(['error' => ['code' => 'INVALID_REQUEST']], 422);
        }
        $validator = Validator::make($input, $rules);
        if ($validator->fails()) {
            return response()->json(['error' => ['code' => 'INVALID_REQUEST']], 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'UNAUTHENTICATED']], 401);
        }
        $validated = $validator->validated();
        if ($action === 'countersign') {
            $validated['certificate_id'] = $resourceId;
        }
        if (in_array($action, ['correct', 'close'], true)) {
            $validated['defect_id'] = $resourceId;
        }
        $result = $workflow->execute($user, $contractId, $key, $this->commandInput($action, $resourceId, $validated));
        $status = $result['status'];
        $http = match ($status) {
            'committed' => 201, 'replayed' => 200, 'inaccessible' => 404, 'denied' => 403, 'version-conflict', 'retry-conflict', 'already-approved', 'already-closed', 'dlp-closed' => 409, default => 422
        };

        return response()->json(isset($result['data']) ? ['data' => $result['data']] : ['error' => ['code' => strtoupper(str_replace('-', '_', $status))]], $http);
    }

    /** @param array<string,mixed> $input */
    private function commandInput(string $action, ?string $resourceId, array $input): ContractCompletionCommand
    {
        return match ($action) {
            'configure' => new ConfigureContractCompletion(
                (int) $input['expected_configuration_record_version'],
                $input['defects_liability_duration_days'] === null ? null : (int) $input['defects_liability_duration_days'],
                $input['defect_closure_authority_role_id'] === null ? null : (string) $input['defect_closure_authority_role_id'],
            ),
            'issue' => new IssueContractCompletionCertificate(
                (int) $input['expected_contract_record_version'], (string) $input['effective_date'], $input['outstanding_items'], $input['evidence_file_version_ids'],
            ),
            'countersign' => new CountersignContractCompletionCertificate($resourceId ?? '', (int) $input['certificate_version']),
            'report' => new ReportContractDefect(
                (string) $input['certificate_id'], (int) $input['certificate_version'], (string) $input['description'], (string) $input['responsible_party_reference'], $input['evidence_file_version_ids'],
            ),
            'correct' => new RecordContractDefectCorrection($resourceId ?? '', (string) $input['correction'], $input['evidence_file_version_ids']),
            'close' => new DecideContractDefectClosure($resourceId ?? '', (string) $input['decision'], (string) $input['reason']),
            default => throw new \LogicException('Unsupported contract completion command.'),
        };
    }
}
