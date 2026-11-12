<?php

namespace App\Modules\Contracts\Repositories\Eloquent;

use App\Modules\Contracts\Repositories\Contracts\ContractSiteHandoverRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class EloquentContractSiteHandoverRepository implements ContractSiteHandoverRepository
{
    public function contract(string $contractId): ?array
    {
        $row = DB::table('contracts')->where('id', $contractId)->first();

        return $row === null ? null : (array) $row;
    }

    public function contractForUpdate(string $contractId): ?array
    {
        $row = DB::table('contracts')->where('id', $contractId)->lockForUpdate()->first();

        return $row === null ? null : (array) $row;
    }

    public function commandForUpdate(string $commandId): ?array
    {
        $row = DB::table('contract_site_handover_commands')->where('command_id', $commandId)->lockForUpdate()->first();

        return $row === null ? null : [
            'fingerprint' => $row->command_fingerprint,
            'actor_id' => $row->actor_customer_account_id,
            'result' => json_decode($row->result, true, 512, JSON_THROW_ON_ERROR),
        ];
    }

    public function handoverForUpdate(string $contractId, string $handoverId): ?array
    {
        $row = DB::table('contract_site_handover_revisions')
            ->where('contract_id', $contractId)
            ->where('handover_id', $handoverId)
            ->orderByDesc('business_version')
            ->lockForUpdate()
            ->first();

        return $row === null ? null : (array) $row;
    }

    public function currentHandover(string $contractId): ?array
    {
        $contract = DB::table('contracts')->where('id', $contractId)->first(['required_handover_ref']);
        if ($contract === null || $contract->required_handover_ref === null) {
            return null;
        }
        $reference = is_string($contract->required_handover_ref)
            ? json_decode($contract->required_handover_ref, true, 512, JSON_THROW_ON_ERROR)
            : (array) $contract->required_handover_ref;
        if (! is_array($reference) || ($reference['recordType'] ?? null) !== 'site-handover'
            || ! is_string($reference['recordId'] ?? null) || ! is_numeric($reference['businessVersion'] ?? null)) {
            return null;
        }
        $row = DB::table('contract_site_handover_revisions')
            ->where('contract_id', $contractId)
            ->where('handover_id', $reference['recordId'])
            ->where('business_version', (int) $reference['businessVersion'])
            ->first();

        return $row === null ? null : (array) $row;
    }

    public function signatureRoles(string $handoverRevisionId): array
    {
        return DB::table('contract_site_handover_signatures')
            ->where('handover_revision_id', $handoverRevisionId)
            ->orderBy('role_id')
            ->pluck('role_id')
            ->all();
    }

    public function hasEligibleCurrentAttachment(string $revisionId, string $contractId, string $projectId, string $handoverId, int $businessVersion): bool
    {
        return DB::table('contract_site_handover_attachments as attachment')
            ->join('controlled_file_versions as file_version', 'file_version.file_version_id', '=', 'attachment.file_version_id')
            ->where('attachment.handover_revision_id', $revisionId)
            ->where('attachment.contract_id', $contractId)
            ->where('attachment.project_id', $projectId)
            ->where('attachment.handover_id', $handoverId)
            ->where('attachment.business_version', $businessVersion)
            ->where('file_version.project_id', $projectId)
            ->where('file_version.scope_contract_id', $contractId)
            ->where('file_version.owning_record_type', 'site-handover')
            ->where('file_version.owning_record_id', $handoverId)
            ->where('file_version.owning_business_version', $businessVersion)
            ->exists();
    }

    public function signatures(string $handoverRevisionId): array
    {
        return DB::table('contract_site_handover_signatures')
            ->where('handover_revision_id', $handoverRevisionId)
            ->orderBy('recorded_at')
            ->get(['role_id', 'actor_customer_account_id', 'recorded_at'])
            ->map(static fn (object $row): array => [
                'role_id' => $row->role_id,
                'actor_customer_account_id' => $row->actor_customer_account_id,
                'recorded_at' => (string) $row->recorded_at,
            ])
            ->all();
    }

    public function attachments(string $handoverRevisionId): array
    {
        return DB::table('contract_site_handover_attachments as attachment')
            ->join('controlled_file_versions as file_version', 'file_version.file_version_id', '=', 'attachment.file_version_id')
            ->where('attachment.handover_revision_id', $handoverRevisionId)
            ->orderBy('attachment.recorded_at')
            ->orderBy('attachment.id')
            ->get([
                'attachment.file_version_id', 'file_version.filename', 'file_version.media_type',
                'attachment.uploaded_by_customer_account_id as uploader_customer_account_id', 'attachment.recorded_at',
            ])
            ->map(static fn (object $row): array => [
                'file_version_id' => $row->file_version_id,
                'filename' => $row->filename,
                'media_type' => $row->media_type,
                'uploader_customer_account_id' => $row->uploader_customer_account_id,
                'recorded_at' => (string) $row->recorded_at,
            ])
            ->all();
    }

    public function currentAttachment(string $revisionId, string $contractId, string $handoverId, int $businessVersion, string $fileVersionId): ?array
    {
        $row = DB::table('contract_site_handover_attachments as attachment')
            ->join('controlled_file_versions as file_version', 'file_version.file_version_id', '=', 'attachment.file_version_id')
            ->where('attachment.handover_revision_id', $revisionId)
            ->where('attachment.contract_id', $contractId)
            ->where('attachment.handover_id', $handoverId)
            ->where('attachment.business_version', $businessVersion)
            ->where('attachment.file_version_id', $fileVersionId)
            ->first([
                'attachment.project_id',
                'attachment.uploaded_by_customer_account_id',
                'file_version.uploader_company_id',
            ]);

        return $row === null ? null : [
            'project_id' => $row->project_id,
            'uploader_company_id' => $row->uploader_company_id,
            'uploaded_by_customer_account_id' => $row->uploaded_by_customer_account_id,
        ];
    }

    public function recordAttachmentDeliveryStarted(string $deliveryId, string $fileVersionId, array $context): void
    {
        $this->recordAttachmentDelivery($deliveryId, $fileVersionId, $context, 'started', null);
    }

    public function recordAttachmentDeliveryCompleted(string $deliveryId, string $fileVersionId, array $context, int $bytesSent): void
    {
        $this->recordAttachmentDelivery($deliveryId, $fileVersionId, $context, 'completed', $bytesSent);
    }

    /** @param array<string,mixed> $context */
    private function recordAttachmentDelivery(string $deliveryId, string $fileVersionId, array $context, string $event, ?int $bytesSent): void
    {
        $at = now();
        DB::table('contract_site_handover_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => 'contracts.site-handover.attachment-download-'.$event,
            'actor_customer_account_id' => $context['actor_customer_account_id'],
            'company_id' => $context['company_id'],
            'project_id' => $context['project_id'],
            'record_id' => $context['handover_id'],
            'metadata' => json_encode([
                'deliveryId' => $deliveryId,
                'fileVersionId' => $fileVersionId,
                'contractId' => $context['contract_id'],
                'businessVersion' => $context['business_version'],
                'actorUserId' => $context['actor_user_id'],
                'event' => $event,
                'bytesSent' => $bytesSent,
            ], JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
        ]);
    }

    public function createHandover(array $facts): array
    {
        $at = now();
        $handoverId = (string) Str::uuid();
        $revisionId = (string) Str::uuid();
        $eventId = (string) Str::uuid();
        $recordRef = ['recordType' => 'site-handover', 'recordId' => $handoverId, 'businessVersion' => 1];
        $missing = $this->missingRoles([]);
        $result = $this->result($facts, $handoverId, 1, $missing, 'Locked', $eventId);

        DB::table('contract_site_handover_revisions')->insert([
            'id' => $revisionId,
            'handover_id' => $handoverId,
            'contract_id' => $facts['contract_id'],
            'project_id' => $facts['project_id'],
            'business_version' => 1,
            'contract_business_version' => $facts['contract_business_version'],
            'inspection_date' => $facts['inspection_date'],
            'effective_date' => $facts['effective_date'],
            'site_conditions' => $facts['site_conditions'],
            'constraints' => $facts['constraints'],
            'observations' => $facts['observations'],
            'designated_owner_project_manager_id' => $facts['owner_pm_id'],
            'designated_contractor_site_manager_id' => $facts['contractor_sm_id'],
            'created_by_customer_account_id' => $facts['actor_id'],
            'attachment_evidence_refs' => json_encode([], JSON_THROW_ON_ERROR),
            'command_id' => $facts['command_id'],
            'command_fingerprint' => $facts['fingerprint'],
            'created_at' => $at,
        ]);

        DB::table('contracts')->where('id', $facts['contract_id'])->update([
            'required_handover_ref' => json_encode($recordRef, JSON_THROW_ON_ERROR),
            'record_version' => $facts['expected_contract_record_version'] + 1,
            'updated_at' => $at,
        ]);

        $this->auditAndOutbox($facts, $handoverId, $eventId, 'contracts.site-handover.created', $result, [
            'recordRef' => $recordRef,
            'effectiveDate' => $facts['effective_date'],
            'inspectionDate' => $facts['inspection_date'],
            'missingRoles' => $missing,
        ], [
            'recordRef' => $recordRef,
            'effectiveDate' => $facts['effective_date'],
        ]);
        $this->storeCommand($facts, 'create', $result, $at);

        return $result;
    }

    public function createRevision(array $facts): array
    {
        $at = now();
        $revisionId = (string) Str::uuid();
        $eventId = (string) Str::uuid();
        $newVersion = (int) $facts['current_handover']['business_version'] + 1;
        $recordRef = ['recordType' => 'site-handover', 'recordId' => $facts['handover_id'], 'businessVersion' => $newVersion];
        $missing = $this->missingRoles([]);
        $result = $this->result($facts, $facts['handover_id'], $newVersion, $missing, 'Locked', $eventId);

        DB::table('contract_site_handover_revisions')->insert([
            'id' => $revisionId,
            'handover_id' => $facts['handover_id'],
            'contract_id' => $facts['contract_id'],
            'project_id' => $facts['project_id'],
            'business_version' => $newVersion,
            'contract_business_version' => $facts['contract_business_version'],
            'inspection_date' => $facts['inspection_date'],
            'effective_date' => $facts['effective_date'],
            'site_conditions' => $facts['site_conditions'],
            'constraints' => $facts['constraints'],
            'observations' => $facts['observations'],
            'designated_owner_project_manager_id' => $facts['current_handover']['designated_owner_project_manager_id'],
            'designated_contractor_site_manager_id' => $facts['current_handover']['designated_contractor_site_manager_id'],
            'created_by_customer_account_id' => $facts['current_handover']['created_by_customer_account_id'],
            'attachment_evidence_refs' => json_encode([], JSON_THROW_ON_ERROR),
            'command_id' => $facts['command_id'],
            'command_fingerprint' => $facts['fingerprint'],
            'created_at' => $at,
        ]);

        DB::table('contracts')->where('id', $facts['contract_id'])->update([
            'required_handover_ref' => json_encode($recordRef, JSON_THROW_ON_ERROR),
            'site_activation' => 'Locked',
            'record_version' => $facts['expected_contract_record_version'] + 1,
            'updated_at' => $at,
        ]);
        $this->auditAndOutbox($facts, $facts['handover_id'], $eventId, 'contracts.site-handover.revised', $result, [
            'previousRef' => ['recordType' => 'site-handover', 'recordId' => $facts['handover_id'], 'businessVersion' => (int) $facts['current_handover']['business_version']],
            'recordRef' => $recordRef,
            'effectiveDate' => $facts['effective_date'],
            'missingRoles' => $missing,
            'siteActivation' => 'Locked',
        ], [
            'recordRef' => $recordRef,
            'effectiveDate' => $facts['effective_date'],
        ]);
        $this->storeCommand($facts, 'revise', $result, $at);

        return $result;
    }

    public function recordSignature(array $facts): array
    {
        if (! $this->hasEligibleCurrentAttachment(
            $facts['handover_revision_id'],
            $facts['contract_id'],
            $facts['project_id'],
            $facts['handover']['handover_id'],
            (int) $facts['handover']['business_version'],
        )) {
            throw new \LogicException('A current contract-scoped handover attachment is required before sign-off.');
        }

        $at = now();
        $eventId = (string) Str::uuid();
        $this->insertSignature($facts, $at);
        $roles = $this->signatureRoles($facts['handover_revision_id']);
        $missing = $this->missingRoles($roles);
        $siteActivation = $missing === [] ? 'Available' : 'Locked';
        $handover = $facts['handover'];
        $result = $this->result(
            $facts,
            $handover['handover_id'],
            (int) $handover['business_version'],
            $missing,
            $siteActivation,
            $eventId,
        );

        if ($missing === []) {
            DB::table('contracts')->where('id', $facts['contract_id'])->update([
                'site_activation' => 'Available',
                'record_version' => $facts['contract_record_version'] + 1,
                'updated_at' => $at,
            ]);
        } else {
            DB::table('contracts')->where('id', $facts['contract_id'])->increment('record_version', 1, ['updated_at' => $at]);
        }

        $this->auditAndOutbox($facts, $handover['handover_id'], $eventId, 'contracts.site-handover.signature-recorded', $result, [
            'handoverVersion' => (int) $handover['business_version'],
            'role' => $facts['role_id'],
            'missingRoles' => $missing,
            'siteActivation' => $siteActivation,
        ]);
        $this->storeCommand($facts, 'sign', $result, $at);

        return $result;
    }

    public function recordAttachment(array $facts): array
    {
        $at = now();
        $id = (string) Str::uuid();
        $eventId = (string) Str::uuid();
        DB::table('contract_site_handover_attachments')->insert([
            'id' => $id,
            'handover_revision_id' => $facts['handover_revision_id'],
            'handover_id' => $facts['handover_id'],
            'contract_id' => $facts['contract_id'],
            'project_id' => $facts['project_id'],
            'business_version' => $facts['business_version'],
            'file_version_id' => $facts['file_version_id'],
            'uploaded_by_customer_account_id' => $facts['actor_id'],
            'command_id' => $facts['command_id'],
            'recorded_at' => $at,
        ]);
        DB::table('contracts')->where('id', $facts['contract_id'])->update([
            'record_version' => $facts['contract_record_version'] + 1,
            'updated_at' => $at,
        ]);

        $result = [
            'record_id' => $facts['handover_id'],
            'business_version' => $facts['business_version'],
            'file_version_id' => $facts['file_version_id'],
            'filename' => $facts['filename'],
            'media_type' => $facts['media_type'],
            'recorded_at' => $at->toISOString(),
        ];
        $this->auditAndOutbox($facts, $facts['handover_id'], $eventId, 'contracts.site-handover.attachment-added', $result, [
            'handoverVersion' => $facts['business_version'],
            'fileVersionId' => $facts['file_version_id'],
            'evidenceRefs' => $facts['evidence_refs'],
        ]);

        return $result + ['event_id' => $eventId];
    }

    /** @param array<string,mixed> $facts */
    private function insertSignature(array $facts, mixed $at): void
    {
        DB::table('contract_site_handover_signatures')->insert([
            'id' => (string) Str::uuid(),
            'handover_revision_id' => $facts['handover_revision_id'],
            'handover_business_version' => $facts['handover']['business_version'],
            'actor_customer_account_id' => $facts['actor_id'],
            'company_id' => $facts['company_id'],
            'role_id' => $facts['role_id'],
            'recorded_at' => $at,
            'command_id' => $facts['command_id'],
            'command_fingerprint' => $facts['fingerprint'],
            'created_at' => $at,
            'updated_at' => $at,
        ]);
    }

    /** @param array<string,mixed> $facts
     * @param  array<string,mixed>  $result
     * @param  array<string,mixed>  $metadata
     * @param  array<string,mixed>  $handoverFacts
     */
    private function auditAndOutbox(
        array $facts,
        string $handoverId,
        string $eventId,
        string $eventType,
        array $result,
        array $metadata,
        array $handoverFacts = [],
    ): void {
        $at = now();
        DB::table('contract_site_handover_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => $facts['command_type'],
            'actor_customer_account_id' => $facts['actor_id'],
            'company_id' => $facts['company_id'],
            'project_id' => $facts['project_id'],
            'record_id' => $handoverId,
            'metadata' => json_encode($metadata, JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
        ]);

        $payload = [
            'kind' => 'workflow-transition',
            'transition' => $facts['command_type'],
            'result' => $result,
            'evidenceRefs' => $facts['evidence_refs'] ?? [],
            'attribution' => ['actorId' => $facts['actor_id'], 'roleReference' => $facts['role_id']],
        ];
        if ($handoverFacts !== []) {
            $payload['handoverFacts'] = $handoverFacts;
        }

        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(),
            'event_id' => $eventId,
            'event_type' => $eventType,
            'schema_version' => 1,
            'aggregate_type' => 'contract.site-handover',
            'aggregate_id' => $handoverId,
            'scope_company_id' => $facts['company_id'],
            'scope_project_id' => $facts['project_id'],
            'payload' => json_encode($payload, JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ]);
    }

    /** @param array<string,mixed> $facts
     * @param  array<string,mixed>  $result
     */
    private function storeCommand(array $facts, string $type, array $result, mixed $at): void
    {
        DB::table('contract_site_handover_commands')->insert([
            'command_id' => $facts['command_id'],
            'contract_id' => $facts['contract_id'],
            'actor_customer_account_id' => $facts['actor_id'],
            'command_type' => $type,
            'command_fingerprint' => $facts['fingerprint'],
            'result' => json_encode($result, JSON_THROW_ON_ERROR),
            'created_at' => $at,
        ]);
    }

    /** @param array<string,mixed> $facts
     * @param  list<string>  $missing
     * @return array<string,mixed>
     */
    private function result(array $facts, string $handoverId, int $version, array $missing, string $siteActivation, string $eventId): array
    {
        $recordRef = ['record_type' => 'site-handover', 'record_id' => $handoverId, 'business_version' => $version];

        return [
            'outcome' => 'committed',
            'result_id' => $handoverId,
            'event_id' => $eventId,
            'record_ref' => $recordRef,
            'state' => $missing === [] ? 'active' : 'pending',
            'missing_roles' => $missing,
            'site_activation' => $siteActivation,
            'programme_status' => $facts['programme_status'],
        ];
    }

    /** @param list<string> $recorded
     * @return list<string>
     */
    private function missingRoles(array $recorded): array
    {
        $required = ['owner-project-manager', 'contractor-site-manager', 'execution-resident-engineer'];

        return array_values(array_diff($required, $recorded));
    }
}
