<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\TenderPackagePublicationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class PublishTenderPackageController extends Controller
{
    public function __invoke(Request $request, string $projectId, TenderPackagePublicationService $service): JsonResponse
    {
        $commandId = $request->header('Idempotency-Key');
        $input = $request->validate([
            'work_field_id' => ['required', 'uuid'],
            'scope.kind' => ['required', 'in:full_project,sections'],
            'scope.section_refs' => ['present', 'array'],
            'scope.section_refs.*' => ['string', 'min:1', 'max:128', 'not_regex:/^\s*$/'],
            'boq_file_version_id' => ['required', 'nullable', 'uuid'],
            'penalty_rules_file_version_id' => ['sometimes', 'nullable', 'uuid'],
            'condition_file_version_ids' => ['present', 'array'],
            'condition_file_version_ids.*' => ['uuid'],
            'specification_file_version_ids' => ['required', 'array', 'min:1'],
            'specification_file_version_ids.*' => ['uuid'],
            'proposed_penalty_text' => ['required', 'string', 'min:1', 'max:10000'],
            'bid_bond_required' => ['required', 'boolean'],
            'bid_bond_requirement_text' => ['nullable', 'string', 'max:10000', 'required_if:bid_bond_required,true'],
            'required_evidence_formats' => ['required', 'array'],
            'required_evidence_formats.*' => ['required', 'array', 'min:1'],
            'required_evidence_formats.*.*' => ['required', 'string', 'min:3', 'max:127'],
            'required_evidence_expiry' => ['required', 'array'],
            'required_evidence_expiry.*' => ['required', 'boolean'],
            'prequalification' => ['required', 'array'],
            'prequalification.initial_deadline' => ['required', 'date_format:Y-m-d\\TH:i:sP'],
            'prequalification.resubmission_deadline' => ['required', 'date_format:Y-m-d\\TH:i:sP'],
            'prequalification.resubmission_rule' => ['required', 'in:not_allowed,after_fail_until_deadline'],
            'prequalification.clarification_deadline' => ['nullable', 'date_format:Y-m-d\\TH:i:sP'],
            'bid_deadline' => ['required', 'date_format:Y-m-d\\TH:i:sP'],
            'opening_at' => ['required', 'date_format:Y-m-d\\TH:i:sP'],
            'alternatives_allowed' => ['sometimes', 'boolean'],
        ]);
        $allowedRootKeys = [
            'work_field_id', 'scope', 'boq_file_version_id', 'penalty_rules_file_version_id', 'condition_file_version_ids',
            'specification_file_version_ids', 'proposed_penalty_text', 'bid_bond_required',
            'bid_bond_requirement_text', 'required_evidence_formats', 'required_evidence_expiry',
            'prequalification', 'bid_deadline', 'opening_at', 'alternatives_allowed',
        ];
        $unknownRootKeys = array_values(array_diff(array_keys($request->all()), $allowedRootKeys));
        if ($unknownRootKeys !== []) {
            return $this->error('INVALID_REQUEST', 'Tender publication request contains unsupported fields.', 422);
        }
        if (! is_string($commandId) || ! preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId)) {
            return $this->error('INVALID_IDEMPOTENCY_KEY', 'A valid Idempotency-Key header is required.', 422);
        }
        $scopeKeys = array_keys($input['scope'] ?? []);
        sort($scopeKeys);
        if ($scopeKeys !== ['kind', 'section_refs']
            || ($input['scope']['kind'] === 'full_project' && $input['scope']['section_refs'] !== [])
            || ($input['scope']['kind'] === 'sections' && count($input['scope']['section_refs']) !== 1)) {
            return $this->error('INVALID_REQUEST', 'Tender scope is invalid.', 422);
        }
        $prequalificationKeys = array_keys($input['prequalification'] ?? []);
        sort($prequalificationKeys);
        if (! in_array($prequalificationKeys, [['initial_deadline', 'resubmission_deadline', 'resubmission_rule'], ['clarification_deadline', 'initial_deadline', 'resubmission_deadline', 'resubmission_rule']], true)) {
            return $this->error('INVALID_REQUEST', 'Prequalification windows are invalid.', 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $outcome = $service->publish($user, $projectId, [
            'command_id' => $commandId,
            'work_field_id' => $input['work_field_id'],
            'scope' => ['kind' => $input['scope']['kind'], 'section_refs' => $input['scope']['section_refs']],
            'boq_file_version_id' => $input['boq_file_version_id'] ?? null,
            'penalty_rules_file_version_id' => $input['penalty_rules_file_version_id'] ?? null,
            'condition_file_version_ids' => $input['condition_file_version_ids'],
            'specification_file_version_ids' => $input['specification_file_version_ids'],
            'proposed_penalty_text' => $input['proposed_penalty_text'] ?? null,
            'bid_bond_required' => (bool) $input['bid_bond_required'],
            'bid_bond_requirement_text' => $input['bid_bond_requirement_text'] ?? null,
            'required_evidence_formats' => $input['required_evidence_formats'],
            'required_evidence_expiry' => $input['required_evidence_expiry'],
            'prequalification' => $input['prequalification'] + ['clarification_deadline' => null],
            'bid_deadline' => $input['bid_deadline'],
            'opening_at' => $input['opening_at'],
            'alternatives_allowed' => (bool) ($input['alternatives_allowed'] ?? false),
        ]);

        return match ($outcome['status']) {
            'published' => response()->json(['data' => $outcome['record']], 201),
            'replayed' => response()->json(['data' => $outcome['record']]),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 'The idempotency key was already used with different input.', 409),
            'blocked' => $this->error('TENDER_GUARD_FAILED', 'Tender publication prerequisites are incomplete.', 422, $outcome['blockers'] ?? []),
            'denied' => $this->error('FORBIDDEN', 'Current scoped tender publication authority is required.', 403),
            'inaccessible' => $this->error('PROJECT_NOT_FOUND', 'Project not found.', 404),
            default => $this->error('SOURCE_UNAVAILABLE', 'Tender publication could not be completed.', 503),
        };
    }

    /** @param list<array<string,mixed>> $blockers */
    private function error(string $code, string $message, int $status, array $blockers = []): JsonResponse
    {
        $error = ['code' => $code, 'message' => $message, 'retryable' => $status === 409];
        if ($blockers !== []) {
            $error['blockers'] = $blockers;
        }

        return response()->json(['error' => $error], $status);
    }
}
