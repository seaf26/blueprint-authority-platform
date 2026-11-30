<?php

namespace App\Modules\Contracts\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\ContractCompletionCommand;
use App\Modules\Contracts\Repositories\Contracts\ContractCompletionRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class ContractCompletionWorkflow
{
    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access, private ContractCompletionRepository $repository) {}

    /** @return array<string,mixed> */
    public function read(User $user, string $contractId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $contract = $this->record($this->repository->contract($contractId));
        if ($actor === null || $contract === null || $this->roles($actor->id, $contract, 'contract.read', ['owner-ceo', 'owner-project-manager', 'contractor-site-manager', 'execution-resident-engineer', 'execution-scheduler']) === []) {
            return ['status' => 'inaccessible'];
        }

        $configuration = $this->record($this->repository->configuration($contractId));
        $latest = $this->record($this->repository->latestCertificate($contractId));
        $approval = $latest === null ? null : $this->record($this->repository->certificateApproval($contractId, $latest->id, (int) $latest->certificate_version));
        $isEffective = $latest !== null && $approval !== null && $configuration?->defects_liability_duration_days !== null;
        $endDate = $isEffective ? Carbon::parse($latest->effective_date)->addDays((int) $configuration->defects_liability_duration_days)->toDateString() : null;
        $history = $this->repository->defectHistory($contractId);
        $correctionsByDefect = [];
        foreach ($history['corrections'] as $correction) {
            $correctionsByDefect[$correction['defect_id']][] = [
                'correction_id' => $correction['id'],
                'correction' => $correction['correction'],
                'evidence_file_version_ids' => json_decode($correction['evidence_file_version_ids'], true, 512, JSON_THROW_ON_ERROR),
                'actor_customer_account_id' => $correction['actor_customer_account_id'],
                'recorded_at' => Carbon::parse($correction['recorded_at'])->toISOString(),
            ];
        }
        $decisionsByDefect = [];
        foreach ($history['decisions'] as $decision) {
            $decisionsByDefect[$decision['defect_id']][] = [
                'decision_id' => $decision['id'],
                'decision' => $decision['decision'],
                'reason' => $decision['reason'],
                'actor_customer_account_id' => $decision['actor_customer_account_id'],
                'role_reference' => $decision['role_reference'],
                'decided_at' => Carbon::parse($decision['decided_at'])->toISOString(),
            ];
        }
        $hasCorrectionAuthority = $this->roles($actor->id, $contract, 'contract.defect.correct', ['owner-ceo', 'owner-project-manager', 'contractor-site-manager', 'execution-resident-engineer']) !== [];
        $canRecordCorrection = $isEffective
            && $hasCorrectionAuthority;
        $defects = [];
        foreach ($history['defects'] as $defect) {
            $defects[] = [
                'defect_id' => $defect['id'],
                'contract_id' => $defect['contract_id'],
                'certificate_id' => $defect['certificate_id'],
                'certificate_version' => (int) $defect['certificate_version'],
                'description' => $defect['description'],
                'responsible_party_reference' => $defect['responsible_party_reference'],
                'evidence_file_version_ids' => json_decode($defect['evidence_file_version_ids'], true, 512, JSON_THROW_ON_ERROR),
                'reported_by_customer_account_id' => $defect['reported_by_customer_account_id'],
                'reported_at' => Carbon::parse($defect['reported_at'])->toISOString(),
                'status' => $defect['status'],
                'can_record_correction' => $this->canRecordCorrection(
                    $actor,
                    (object) $defect,
                    $latest,
                    $isEffective,
                    $hasCorrectionAuthority,
                ),
                'corrections' => $correctionsByDefect[$defect['id']] ?? [],
                'closure_decisions' => $decisionsByDefect[$defect['id']] ?? [],
            ];
        }

        return ['status' => 'ok', 'data' => [
            'project_id' => $contract->project_id,
            'contract_id' => $contractId,
            'versions' => ['contract_business_version' => (int) $contract->business_version, 'contract_record_version' => (int) $contract->record_version, 'certificate_version' => $latest === null ? null : (int) $latest->certificate_version],
            'configuration' => $configuration === null ? null : ['defects_liability_duration_days' => $configuration->defects_liability_duration_days === null ? null : (int) $configuration->defects_liability_duration_days, 'defect_closure_authority_role_id' => $configuration->defect_closure_authority_role_id, 'record_version' => (int) $configuration->record_version],
            'certificate' => $latest === null ? null : [
                'certificate_id' => $latest->id, 'certificate_version' => (int) $latest->certificate_version,
                'contract_record_version' => (int) $latest->contract_record_version,
                'effective_date' => $latest->effective_date,
                'outstanding_items' => json_decode($latest->outstanding_items, true, 512, JSON_THROW_ON_ERROR),
                'evidence_file_version_ids' => json_decode($latest->evidence_file_version_ids, true, 512, JSON_THROW_ON_ERROR),
                'issued_by_customer_account_id' => $latest->issuer_customer_account_id,
                'issuer_role_reference' => $latest->issuer_role_reference,
                'issued_at' => Carbon::parse($latest->issued_at)->toISOString(),
                'owner_ceo_approval' => $approval === null ? null : ['id' => $approval->id, 'certificate_id' => $approval->certificate_id, 'certificate_version' => (int) $approval->certificate_version, 'actor_customer_account_id' => $approval->actor_customer_account_id, 'role_reference' => $approval->role_reference, 'approved_at' => Carbon::parse($approval->approved_at)->toISOString()],
                'effective' => $isEffective, 'defects_liability_end_date' => $endDate,
            ],
            'defects' => $defects,
            'capabilities' => [
                'can_configure' => $this->roles($actor->id, $contract, 'contract.completion.configure', ['owner-ceo']) !== [],
                'can_issue_certificate' => $this->roles($actor->id, $contract, 'contract.completion.issue', ['execution-resident-engineer'], true) !== [],
                'can_countersign' => $this->roles($actor->id, $contract, 'contract.completion.countersign', ['owner-ceo']) !== [] && $latest !== null && $approval === null,
                'can_report_defect' => $isEffective && $this->withinDlp($latest->effective_date, $endDate) && $this->roles($actor->id, $contract, 'contract.defect.report', ['owner-ceo', 'owner-project-manager', 'contractor-site-manager', 'execution-resident-engineer']) !== [],
                'can_record_correction' => $canRecordCorrection,
                'can_decide_closure' => $configuration?->defect_closure_authority_role_id !== null && $this->roles($actor->id, $contract, 'contract.defect.close', [$configuration->defect_closure_authority_role_id]) !== [],
            ],
        ]];
    }

    /** @return array<string,mixed> */
    public function execute(User $user, string $contractId, string $commandId, ContractCompletionCommand $command): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }

        $action = $command->action();
        $input = $command->facts();

        return DB::transaction(function () use ($user, $actor, $contractId, $action, $commandId, $input): array {
            $current = $this->authority->customerAccountFor($user);
            $contract = $this->record($this->repository->contractForUpdate($contractId));
            if ($current === null || $current->id !== $actor->id || $current->company_id !== $actor->company_id) {
                return ['status' => 'denied'];
            }
            if ($contract === null) {
                return ['status' => 'inaccessible'];
            }
            if ($contract->state !== 'Active') {
                return ['status' => 'contract-inactive'];
            }

            $roles = match ($action) {
                'configure' => $this->roles($actor->id, $contract, 'contract.completion.configure', ['owner-ceo']),
                'issue' => $this->roles($actor->id, $contract, 'contract.completion.issue', ['execution-resident-engineer'], true),
                'countersign' => $this->roles($actor->id, $contract, 'contract.completion.countersign', ['owner-ceo']),
                'report' => $this->roles($actor->id, $contract, 'contract.defect.report', ['owner-ceo', 'owner-project-manager', 'contractor-site-manager', 'execution-resident-engineer']),
                'correct' => $this->roles($actor->id, $contract, 'contract.defect.correct', ['owner-ceo', 'owner-project-manager', 'contractor-site-manager', 'execution-resident-engineer']),
                'close' => $this->configuredClosureRoles($actor->id, $contract),
                default => [],
            };
            if ($roles === []) {
                $configuration = $this->repository->configuration($contractId);

                return $action === 'close' && ($configuration === null || $configuration['defect_closure_authority_role_id'] === null)
                    ? ['status' => 'configuration-required'] : ['status' => 'denied'];
            }

            $prior = $this->record($this->repository->commandForUpdate($commandId));
            $fingerprint = hash('sha256', json_encode([$contractId, $action, $input], JSON_THROW_ON_ERROR));
            if ($prior !== null) {
                return $prior->actor_customer_account_id === $actor->id && $prior->action === $action && hash_equals($prior->command_fingerprint, $fingerprint)
                    ? ['status' => 'replayed', 'data' => json_decode($prior->result, true, 512, JSON_THROW_ON_ERROR)] : ['status' => 'retry-conflict'];
            }

            $now = now();
            $id = (string) Str::uuid();
            $data = match ($action) {
                'configure' => $this->configure($contract, $actor, $input, $now),
                'issue' => $this->issue($contract, $actor, $roles[0], $input, $id, $now),
                'countersign' => $this->countersign($contract, $actor, $roles[0], $input, $now),
                'report' => $this->report($contract, $actor, $input, $id, $now),
                'correct' => $this->correct($contract, $actor, true, $input, $id, $now),
                'close' => $this->close($contract, $actor, $roles[0], $input, $id, $now),
            };
            // Action helpers signal refusal with a status-only array. Successful defect
            // results also carry the defect's own `status` (open/closed), so test the shape.
            if (array_keys($data) === ['status']) {
                return $data;
            }

            $this->repository->createCommandReceipt([
                'command_id' => $commandId, 'contract_id' => $contractId, 'actor_customer_account_id' => $actor->id,
                'action' => $action, 'command_fingerprint' => $fingerprint, 'result' => json_encode($data, JSON_THROW_ON_ERROR), 'created_at' => $now,
            ]);
            $eventId = (string) Str::uuid();
            $auditRecordType = match ($action) {
                'configure' => 'contracts.completion-configuration',
                'issue', 'countersign' => 'contracts.practical-completion-certificate',
                'report' => 'contracts.defect',
                'correct' => 'contracts.defect-correction',
                'close' => 'contracts.defect-closure-decision',
            };
            $auditRecordId = match ($action) {
                'configure' => $contractId,
                'issue', 'countersign' => $data['certificate_id'],
                'report' => $data['defect_id'],
                'correct' => $data['correction_id'],
                'close' => $data['decision_id'],
            };
            $this->repository->createAudit([
                'id' => (string) Str::uuid(), 'event_id' => $eventId, 'command_id' => $commandId,
                'contract_id' => $contractId, 'project_id' => $contract->project_id,
                'actor_customer_account_id' => $actor->id, 'company_id' => $actor->company_id,
                'action' => 'contracts.completion.'.$action, 'role_reference' => $roles[0],
                'record_type' => $auditRecordType, 'record_id' => $auditRecordId,
                'source_facts' => json_encode($this->auditSourceFacts($action, $input, $data, $commandId), JSON_THROW_ON_ERROR),
                'occurred_at' => $now, 'created_at' => $now,
            ]);
            $this->repository->createOutboxMessage([
                'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'contracts.completion.'.$action,
                'schema_version' => 1, 'aggregate_type' => 'contract', 'aggregate_id' => $contractId,
                'scope_company_id' => $actor->company_id, 'scope_project_id' => $contract->project_id,
                'payload' => json_encode(['result' => $data, 'attribution' => ['actorId' => $actor->id, 'roleReference' => $roles[0]]], JSON_THROW_ON_ERROR),
                'occurred_at' => $now, 'available_at' => $now, 'created_at' => $now, 'updated_at' => $now,
            ]);

            return ['status' => 'committed', 'data' => $data];
        }, 3);
    }

    /**
     * @param  array<string,mixed>  $input
     * @param  array<string,mixed>  $result
     * @return array<string,mixed>
     */
    private function auditSourceFacts(string $action, array $input, array $result, string $commandId): array
    {
        $facts = ['commandId' => $commandId];

        return $facts + match ($action) {
            'configure' => [
                'recordVersion' => $result['record_version'],
                'expectedRecordVersion' => $input['expected_configuration_record_version'],
                'defectsLiabilityDurationDays' => $input['defects_liability_duration_days'],
                'defectClosureAuthorityRoleId' => $input['defect_closure_authority_role_id'],
            ],
            'issue' => [
                'certificateId' => $result['certificate_id'],
                'certificateVersion' => $result['certificate_version'],
                'contractRecordVersion' => $input['expected_contract_record_version'],
                'effectiveDate' => $input['effective_date'],
                'evidenceFileVersionIds' => $input['evidence_file_version_ids'],
            ],
            'countersign' => [
                'certificateId' => $result['certificate_id'],
                'certificateVersion' => $result['certificate_version'],
                'approvalId' => $result['approval_id'],
            ],
            'report' => [
                'defectId' => $result['defect_id'],
                'certificateId' => $result['certificate_id'],
                'certificateVersion' => $result['certificate_version'],
                'responsiblePartyReference' => $input['responsible_party_reference'],
                'evidenceFileVersionIds' => $input['evidence_file_version_ids'],
            ],
            'correct' => [
                'defectId' => $result['defect_id'],
                'correctionId' => $result['correction_id'],
                'correctionSha256' => hash('sha256', $input['correction']),
                'evidenceFileVersionIds' => $input['evidence_file_version_ids'],
            ],
            'close' => [
                'defectId' => $result['defect_id'],
                'decisionId' => $result['decision_id'],
                'decision' => $input['decision'],
                'reasonSha256' => hash('sha256', $input['reason']),
            ],
            default => throw new \LogicException('Unsupported contract completion audit action.'),
        };
    }

    /**
     * @param  array<string,mixed>  $input
     * @return array<string,mixed>
     */
    private function configure(object $contract, object $actor, array $input, Carbon $now): array
    {
        $current = $this->record($this->repository->configurationForUpdate($contract->id));
        $currentVersion = $current === null ? 0 : (int) $current->record_version;
        if ($currentVersion !== $input['expected_configuration_record_version']) {
            return ['status' => 'version-conflict'];
        }

        return $this->repository->saveConfiguration($contract->id, [
            'defects_liability_duration_days' => $input['defects_liability_duration_days'],
            'defect_closure_authority_role_id' => $input['defect_closure_authority_role_id'],
            'updated_by_customer_account_id' => $actor->id, 'updated_at' => $now,
        ]);
    }

    /**
     * @param  array<string,mixed>  $input
     * @return array<string,mixed>
     */
    private function issue(object $contract, object $actor, string $role, array $input, string $id, Carbon $now): array
    {
        if ((int) $contract->record_version !== $input['expected_contract_record_version']) {
            return ['status' => 'version-conflict'];
        }
        if (! $this->evidenceScoped($contract->id, $input['evidence_file_version_ids'])) {
            return ['status' => 'invalid-evidence'];
        }
        $previous = $this->repository->latestCertificate($contract->id);
        $version = ($previous === null ? 0 : (int) $previous['certificate_version']) + 1;
        $this->repository->createCertificate([
            'id' => $id, 'contract_id' => $contract->id, 'project_id' => $contract->project_id, 'certificate_version' => $version,
            'contract_record_version' => $input['expected_contract_record_version'], 'effective_date' => $input['effective_date'],
            'outstanding_items' => json_encode($input['outstanding_items'], JSON_THROW_ON_ERROR), 'evidence_file_version_ids' => json_encode($input['evidence_file_version_ids'], JSON_THROW_ON_ERROR),
            'issuer_customer_account_id' => $actor->id, 'issuer_role_reference' => $role, 'issued_at' => $now,
        ]);

        return ['certificate_id' => $id, 'certificate_version' => $version, 'effective' => false];
    }

    /**
     * @param  array<string,mixed>  $input
     * @return array<string,mixed>
     */
    private function countersign(object $contract, object $actor, string $role, array $input, Carbon $now): array
    {
        $certificate = $this->record($this->repository->certificateForUpdate($contract->id, $input['certificate_id']));
        $latest = $this->record($this->repository->latestCertificate($contract->id));
        if ($certificate === null) {
            return ['status' => 'inaccessible'];
        }
        if ((int) $certificate->certificate_version !== $input['certificate_version'] || (int) ($latest->certificate_version ?? 0) !== $input['certificate_version']) {
            return ['status' => 'version-conflict'];
        }
        if ($this->repository->certificateApproval($contract->id, $certificate->id, (int) $input['certificate_version']) !== null) {
            return ['status' => 'already-approved'];
        }
        $id = (string) Str::uuid();
        $this->repository->createCertificateApproval(['id' => $id, 'certificate_id' => $certificate->id, 'contract_id' => $contract->id, 'certificate_version' => $input['certificate_version'], 'actor_customer_account_id' => $actor->id, 'role_reference' => $role, 'approved_at' => $now]);
        $configuration = $this->repository->configuration($contract->id);

        return ['certificate_id' => $certificate->id, 'certificate_version' => $input['certificate_version'], 'approval_id' => $id, 'effective' => $configuration !== null && $configuration['defects_liability_duration_days'] !== null];
    }

    /**
     * @param  array<string,mixed>  $input
     * @return array<string,mixed>
     */
    private function report(object $contract, object $actor, array $input, string $id, Carbon $now): array
    {
        $certificate = $this->effectiveCertificate($contract->id, $input['certificate_id'], $input['certificate_version']);
        if ($certificate === null) {
            return ['status' => 'configuration-required'];
        }
        $configuration = $this->record($this->repository->configuration($contract->id));
        $end = Carbon::parse($certificate->effective_date)->addDays((int) $configuration->defects_liability_duration_days);
        if (! $this->withinDlp($certificate->effective_date, $end->toDateString(), $now)) {
            return ['status' => 'dlp-closed'];
        }
        $party = $input['responsible_party_reference'];
        $validParty = $this->repository->responsiblePartyIsScoped($contract->id, $party, $contract->owner_company_id, $contract->awarded_company_id);
        if (! $validParty || ! $this->evidenceScoped($contract->id, $input['evidence_file_version_ids'])) {
            return ['status' => 'invalid-reference'];
        }
        $this->repository->createDefect([
            'id' => $id, 'contract_id' => $contract->id, 'project_id' => $contract->project_id, 'certificate_id' => $certificate->id,
            'certificate_version' => $input['certificate_version'], 'description' => $input['description'], 'responsible_party_reference' => $party,
            'evidence_file_version_ids' => json_encode($input['evidence_file_version_ids'], JSON_THROW_ON_ERROR),
            'reported_by_customer_account_id' => $actor->id, 'reported_at' => $now, 'status' => 'open',
        ]);

        return ['defect_id' => $id, 'certificate_id' => $certificate->id, 'certificate_version' => $input['certificate_version'], 'status' => 'open'];
    }

    /**
     * @param  array<string,mixed>  $input
     * @return array<string,mixed>
     */
    private function correct(object $contract, object $actor, bool $hasCorrectionAuthority, array $input, string $id, Carbon $now): array
    {
        $defect = $this->record($this->repository->defectForUpdate($contract->id, $input['defect_id']));
        if ($defect === null) {
            return ['status' => 'inaccessible'];
        }
        $latest = $this->record($this->repository->latestCertificate($contract->id));
        $isEffective = $latest !== null
            && $this->repository->effectiveCertificateExists($contract->id, $latest->id, (int) $latest->certificate_version);
        if (! $this->canRecordCorrection($actor, $defect, $latest, $isEffective, $hasCorrectionAuthority)) {
            return ['status' => 'denied'];
        }
        if (! $this->evidenceScoped($contract->id, $input['evidence_file_version_ids'])) {
            return ['status' => 'invalid-evidence'];
        }
        $this->repository->createCorrection(['id' => $id, 'defect_id' => $defect->id, 'contract_id' => $contract->id, 'evidence_file_version_ids' => json_encode($input['evidence_file_version_ids'], JSON_THROW_ON_ERROR), 'correction' => $input['correction'], 'actor_customer_account_id' => $actor->id, 'recorded_at' => $now]);

        return ['correction_id' => $id, 'defect_id' => $defect->id, 'recorded_at' => $now->toISOString()];
    }

    private function canRecordCorrection(object $actor, object $defect, ?object $latestCertificate, bool $isEffective, bool $hasCorrectionAuthority): bool
    {
        return $isEffective
            && $hasCorrectionAuthority
            && $latestCertificate !== null
            && $defect->certificate_id === $latestCertificate->id
            && (int) $defect->certificate_version === (int) $latestCertificate->certificate_version
            && $defect->status === 'open'
            && $actor->company_id === $defect->responsible_party_reference;
    }

    /**
     * @param  array<string,mixed>  $input
     * @return array<string,mixed>
     */
    private function close(object $contract, object $actor, string $role, array $input, string $id, Carbon $now): array
    {
        $defect = $this->record($this->repository->defectForUpdate($contract->id, $input['defect_id']));
        if ($defect === null) {
            return ['status' => 'inaccessible'];
        }
        if ($defect->status !== 'open') {
            return ['status' => 'already-closed'];
        }
        if ($input['decision'] === 'accept' && ! $this->repository->hasCorrection($contract->id, $defect->id)) {
            return ['status' => 'correction-required'];
        }
        $this->repository->createClosureDecision(['id' => $id, 'defect_id' => $defect->id, 'contract_id' => $contract->id, 'decision' => $input['decision'], 'reason' => $input['reason'], 'actor_customer_account_id' => $actor->id, 'role_reference' => $role, 'decided_at' => $now]);
        if ($input['decision'] === 'accept') {
            $this->repository->markDefectClosed($contract->id, $defect->id);
        }

        return ['decision_id' => $id, 'defect_id' => $defect->id, 'decision' => $input['decision'], 'status' => $input['decision'] === 'accept' ? 'closed' : 'open'];
    }

    private function effectiveCertificate(string $contractId, string $certificateId, int $version): ?object
    {
        if (! $this->repository->effectiveCertificateExists($contractId, $certificateId, $version)) {
            return null;
        }

        return $this->record($this->repository->certificate($contractId, $certificateId, $version));
    }

    private function withinDlp(string $start, ?string $end, ?Carbon $at = null): bool
    {
        if ($end === null) {
            return false;
        }
        $date = ($at ?? now())->toDateString();

        return $date >= $start && $date <= $end;
    }

    /** @param list<string> $ids */
    private function evidenceScoped(string $contractId, array $ids): bool
    {
        return $this->repository->evidenceIsScoped($contractId, $ids);
    }

    /**
     * @param  list<string>  $allowed
     * @return list<string>
     */
    private function roles(string $actorId, object $contract, string $permission, array $allowed, bool $requiresExecution = false): array
    {
        $actor = $this->authority->activeCustomerAccountForId($actorId);
        if ($actor === null) {
            return [];
        }
        $appointment = $requiresExecution && in_array('execution-resident-engineer', $allowed, true) ? AppointmentRequirement::Execution : AppointmentRequirement::None;

        return $this->access->authorizedRoleIds(new ScopedAccessRequest($actorId, $permission, ScopedGrantScope::contract($contract->project_id, $contract->id), $appointment, now(), $allowed, phase: 'Contracts', recordState: $contract->state));
    }

    /** @return list<string> */
    private function configuredClosureRoles(string $actorId, object $contract): array
    {
        $configuration = $this->repository->configuration($contract->id);
        $role = $configuration['defect_closure_authority_role_id'] ?? null;

        return is_string($role) && $role !== '' ? $this->roles($actorId, $contract, 'contract.defect.close', [$role]) : [];
    }

    /** @param array<string,mixed>|null $record */
    private function record(?array $record): ?object
    {
        return $record === null ? null : (object) $record;
    }
}
