<?php

namespace App\Modules\Tender\Repositories\Eloquent;

use App\Modules\ControlledEvidence\Services\FileVersionMetadata;
use App\Modules\Tender\Repositories\Contracts\TenderSealedBidRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class EloquentTenderSealedBidRepository implements TenderSealedBidRepository
{
    /** @return array<string,mixed>|null */
    public function packageForUpdate(string $tenderId): ?array
    {
        $row = DB::table('tender_packages')->where('id', $tenderId)->lockForUpdate()->first();

        return $row === null ? null : (array) $row;
    }

    /** @return array<string,mixed>|null */
    public function packageById(string $tenderId): ?array
    {
        $row = DB::table('tender_packages')->where('id', $tenderId)->first();

        return $row === null ? null : (array) $row;
    }

    /** @return array<string,mixed>|null */
    public function commandForUpdate(string $commandId): ?array
    {
        $row = DB::table('tender_sealed_bids')->where('command_id', $commandId)->lockForUpdate()->first();

        return $row === null ? null : (array) $row;
    }

    /** @return array<string,mixed>|null */
    public function bidForCompanyForUpdate(string $tenderId, string $companyId): ?array
    {
        $row = DB::table('tender_sealed_bids')->where('tender_package_id', $tenderId)->where('company_id', $companyId)->lockForUpdate()->first();

        return $row === null ? null : (array) $row;
    }

    /** @return array<string,mixed>|null */
    public function draftForCompanyForUpdate(string $tenderId, string $companyId): ?array
    {
        $row = DB::table('tender_bid_drafts')->where('tender_package_id', $tenderId)->where('company_id', $companyId)->lockForUpdate()->first();

        return $row === null ? null : (array) $row;
    }

    /** @return array<string,mixed>|null */
    public function draftForCompany(string $tenderId, string $companyId): ?array
    {
        $row = DB::table('tender_bid_drafts')->where('tender_package_id', $tenderId)->where('company_id', $companyId)->first();

        return $row === null ? null : (array) $row;
    }

    /** @return array<string,mixed>|null */
    public function bidForCompany(string $tenderId, string $companyId): ?array
    {
        $row = DB::table('tender_sealed_bids')->where('tender_package_id', $tenderId)->where('company_id', $companyId)->first();

        return $row === null ? null : (array) $row;
    }

    public function currentBidVersion(string $tenderId, string $companyId): ?array
    {
        $bid = $this->bidForCompany($tenderId, $companyId);
        if ($bid === null) {
            return null;
        }
        $head = DB::table('tender_bid_revision_heads as head')
            ->leftJoin('tender_bid_revisions as revision', 'revision.id', '=', 'head.current_revision_id')
            ->where('head.tender_package_id', $tenderId)->where('head.company_id', $companyId)
            ->first(['head.base_bid_id', 'head.current_business_version', 'head.record_version', 'revision.technical_file_version_id', 'revision.financial_envelope_id']);
        $technicalFileVersionId = $head->technical_file_version_id ?? DB::table('tender_sealed_bid_evidence')
            ->where('sealed_bid_id', $bid['id'])->where('envelope', 'technical')->value('file_version_id');
        $financialEnvelopeId = $head->financial_envelope_id ?? $bid['financial_envelope_id'] ?? null;
        if (! is_string($technicalFileVersionId)) {
            return null;
        }

        return [
            'bid_id' => (string) $bid['id'],
            'business_version' => (int) ($head->current_business_version ?? $bid['business_version']),
            'record_version' => (int) ($head->record_version ?? $bid['record_version']),
            'technical_file_version_id' => $technicalFileVersionId,
            'financial_envelope_id' => is_string($financialEnvelopeId) ? $financialEnvelopeId : null,
        ];
    }

    public function currentBidDeadlineVersion(string $tenderId): ?array
    {
        $version = DB::table('tender_bid_deadline_versions')->where('tender_package_id', $tenderId)
            ->orderByDesc('business_version')->first(['deadline_at', 'business_version']);
        if ($version !== null) {
            return ['deadline_at' => (string) $version->deadline_at, 'business_version' => (int) $version->business_version];
        }
        $deadline = DB::table('tender_prequalification_configurations')->where('tender_package_id', $tenderId)->value('bid_deadline');

        return is_string($deadline) ? ['deadline_at' => $deadline, 'business_version' => 1] : null;
    }

    public function bidTeamMembers(string $bidId): array
    {
        return DB::table('tender_bid_team_members')->where('sealed_bid_id', $bidId)->orderBy('id')->get()->map(static fn ($row): array => (array) $row)->all();
    }

    public function recordDraftTeamMember(string $draftId, string $memberId, string $name, string $role, string $fileVersionId, string $commandId): void
    {
        DB::table('tender_bid_draft_team_members')->insert(['id' => $memberId, 'draft_id' => $draftId, 'name' => trim($name), 'role' => trim($role), 'cv_file_version_id' => $fileVersionId, 'cv_version' => 1, 'command_id' => $commandId, 'created_at' => now()]);
    }

    public function draftTeamMember(string $draftId, string $memberId): ?array
    {
        $row = DB::table('tender_bid_draft_team_members')->where('draft_id', $draftId)->where('id', $memberId)->first();

        return $row === null ? null : (array) $row;
    }

    public function draftTeamMembers(string $draftId): array
    {
        return DB::table('tender_bid_draft_team_members')->where('draft_id', $draftId)->orderBy('created_at')->orderBy('id')->get()
            ->map(static fn (object $row): array => (array) $row)->all();
    }

    /** @return array<string,array<string,mixed>> keyed by envelope */
    public function draftEvidence(string $draftId): array
    {
        return DB::table('tender_bid_draft_evidence')->where('draft_id', $draftId)->get()
            ->mapWithKeys(static fn (object $row): array => [$row->envelope => (array) $row])->all();
    }

    /** @param array<string,mixed> $facts
     * @return array<string,mixed>
     */
    public function createDraft(array $facts): array
    {
        $at = now();
        $draft = [
            'id' => (string) Str::uuid(), 'tender_package_id' => $facts['tender_id'], 'project_id' => $facts['project_id'],
            'company_id' => $facts['company_id'], 'registration_id' => $facts['registration_id'],
            'created_by_customer_account_id' => $facts['actor_id'], 'package_business_version' => $facts['package_business_version'],
            'status' => 'open', 'submitted_at' => null, 'created_at' => $at, 'updated_at' => $at,
        ];
        DB::table('tender_bid_drafts')->insert($draft);

        return $draft;
    }

    /** @return array<string,array<string,mixed>> keyed by envelope */
    public function draftEvidenceForUpdate(string $draftId): array
    {
        return DB::table('tender_bid_draft_evidence')->where('draft_id', $draftId)->lockForUpdate()->get()
            ->mapWithKeys(static fn (object $row): array => [$row->envelope => (array) $row])->all();
    }

    public function financialEnvelopeForDraft(string $draftId): ?array
    {
        $row = DB::table('tender_bid_draft_financial_envelopes')->where('draft_id', $draftId)->first([
            'id', 'draft_id', 'revision_for_bid_id', 'tender_package_id', 'project_id', 'company_id', 'registration_id',
            'created_by_customer_account_id', 'command_id', 'content_sha256', 'created_at',
        ]);

        return $row === null ? null : (array) $row;
    }

    public function financialEnvelopeIdForDraft(string $draftId): ?string
    {
        /** @var string|null $id */
        $id = DB::table('tender_bid_draft_financial_envelopes')->where('draft_id', $draftId)->orderByDesc('created_at')->orderByDesc('id')->value('id');

        return $id;
    }

    public function financialEnvelopeForDraftForUpdate(string $draftId): ?array
    {
        $row = DB::table('tender_bid_draft_financial_envelopes')->where('draft_id', $draftId)->lockForUpdate()->first(['id']);

        return $row === null ? null : (array) $row;
    }

    public function financialEnvelopeForDraftIdForUpdate(string $draftId, string $envelopeId): ?array
    {
        // Submission needs only the opaque selector and its ownership tuple. Never load sealed bytes here.
        $row = DB::table('tender_bid_draft_financial_envelopes')->where('draft_id', $draftId)->where('id', $envelopeId)->lockForUpdate()->first([
            'id', 'draft_id', 'revision_for_bid_id', 'tender_package_id', 'project_id', 'company_id', 'registration_id',
        ]);

        return $row === null ? null : (array) $row;
    }

    public function financialEnvelopeByCommandForUpdate(string $commandId): ?array
    {
        $row = DB::table('tender_bid_draft_financial_envelopes')->where('command_id', $commandId)->lockForUpdate()->first([
            'id', 'draft_id', 'revision_for_bid_id', 'tender_package_id', 'project_id', 'company_id', 'registration_id',
            'created_by_customer_account_id', 'command_id', 'content_sha256',
        ]);

        return $row === null ? null : (array) $row;
    }

    public function recordFinancialDraftEnvelope(array $facts): array
    {
        $at = now();
        $transition = ($facts['revision_bid_id'] ?? null) === null
            ? 'tender.bid.financial-envelope-upload'
            : 'tender.bid.revision-financial-envelope-upload';
        $row = [
            'id' => (string) Str::uuid(), 'draft_id' => $facts['draft_id'], 'revision_for_bid_id' => $facts['revision_bid_id'] ?? null,
            'tender_package_id' => $facts['tender_id'],
            'project_id' => $facts['project_id'], 'company_id' => $facts['company_id'], 'registration_id' => $facts['registration_id'],
            'created_by_customer_account_id' => $facts['actor_id'], 'command_id' => $facts['command_id'],
            'content_sha256' => $facts['content_sha256'], 'ciphertext' => $facts['ciphertext'], 'nonce' => $facts['nonce'], 'authentication_tag' => $facts['authentication_tag'], 'created_at' => $at,
        ];
        DB::table('tender_bid_draft_financial_envelopes')->insert($row);
        DB::table('tender_package_audits')->insert([
            'id' => (string) Str::uuid(), 'action' => $transition, 'actor_customer_account_id' => $facts['actor_id'],
            'company_id' => $facts['company_id'], 'project_id' => $facts['project_id'], 'tender_package_id' => $facts['tender_id'],
            'metadata' => json_encode(['draftId' => $facts['draft_id'], 'financialEnvelopeId' => $row['id'], 'revisionForBidId' => $facts['revision_bid_id'] ?? null], JSON_THROW_ON_ERROR),
            'occurred_at' => $at, 'created_at' => $at,
        ]);
        $eventId = (string) Str::uuid();
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2,
            'aggregate_type' => 'tender.bid-draft', 'aggregate_id' => $facts['draft_id'],
            'payload' => json_encode([
                'eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2,
                'producer' => ['name' => 'tender', 'version' => '1.0.0'],
                'source' => ['recordType' => 'tender.bid-draft', 'recordId' => $facts['draft_id'], 'businessVersion' => 1],
                'scope' => ['projectId' => $facts['project_id'], 'companyId' => $facts['company_id'], 'tenderId' => $facts['tender_id']],
                'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(),
                'attribution' => ['actorId' => $facts['actor_id'], 'organisationId' => $facts['company_id'], 'roleReference' => 'contractor-estimator'],
                'correlationId' => (string) Str::uuid(), 'causationId' => $facts['command_id'],
                'payload' => ['kind' => 'workflow-transition', 'transition' => $transition, 'result' => ['recordType' => 'tender.bid-draft', 'recordId' => $facts['draft_id'], 'businessVersion' => 1]],
            ], JSON_THROW_ON_ERROR),
            'occurred_at' => $at, 'created_at' => $at,
        ]);

        return $row;
    }

    public function recordDraftEvidence(
        string $draftId,
        string $envelope,
        string $actorId,
        string $companyId,
        string $projectId,
        string $tenderId,
        string $commandId,
        FileVersionMetadata $metadata,
    ): void {
        $at = now();
        DB::table('tender_bid_draft_evidence')->insert([
            'id' => (string) Str::uuid(), 'draft_id' => $draftId, 'file_version_id' => $metadata->id,
            'envelope' => $envelope, 'command_id' => $commandId,
            'evidence_ref' => json_encode($metadata->evidenceRef, JSON_THROW_ON_ERROR), 'created_at' => $at,
        ]);
        DB::table('tender_package_audits')->insert([
            'id' => (string) Str::uuid(), 'action' => 'tender.bid.evidence-upload', 'actor_customer_account_id' => $actorId,
            'company_id' => $companyId, 'project_id' => $projectId, 'tender_package_id' => $tenderId,
            'metadata' => json_encode(['draftId' => $draftId, 'envelope' => $envelope, 'evidenceRef' => $metadata->evidenceRef], JSON_THROW_ON_ERROR),
            'occurred_at' => $at, 'created_at' => $at,
        ]);
        $eventId = (string) Str::uuid();
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2,
            'aggregate_type' => 'tender.bid-draft', 'aggregate_id' => $draftId,
            'payload' => json_encode([
                'eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2,
                'producer' => ['name' => 'tender', 'version' => '1.0.0'],
                'source' => ['recordType' => 'tender.bid-draft', 'recordId' => $draftId, 'businessVersion' => 1],
                'scope' => ['projectId' => $projectId, 'companyId' => $companyId, 'tenderId' => $tenderId],
                'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(),
                'attribution' => ['actorId' => $actorId, 'organisationId' => $companyId, 'roleReference' => 'contractor-estimator'],
                'correlationId' => (string) Str::uuid(), 'causationId' => $commandId,
                'payload' => ['kind' => 'workflow-transition', 'transition' => 'tender.bid.evidence-upload', 'result' => ['recordType' => 'tender.bid-draft', 'recordId' => $draftId, 'businessVersion' => 1], 'evidenceRefs' => [$metadata->evidenceRef], 'envelope' => $envelope],
            ], JSON_THROW_ON_ERROR),
            'occurred_at' => $at, 'created_at' => $at,
        ]);
    }

    public function bidEvidenceForCompany(string $tenderId, string $projectId, string $companyId, array $fileVersionIds): array
    {
        $rows = DB::table('controlled_file_versions')
            ->whereIn('file_version_id', $fileVersionIds)
            ->where('project_id', $projectId)
            ->where('scope_company_id', $companyId)
            ->where('scope_tender_id', $tenderId)
            ->where('lifecycle', 'original')
            ->whereNull('replaces_file_version_id')
            ->get(['file_version_id', 'file_id', 'object_version_id', 'checksum_sha256', 'project_id', 'scope_company_id', 'scope_tender_id', 'owning_record_type', 'owning_record_id', 'owning_business_version']);
        $pins = [];
        foreach ($rows as $row) {
            $pin = (array) $row;
            $id = (string) $row->file_version_id;
            $pin['evidence_ref'] = [
                'fileVersionId' => $id,
                'fileId' => $pin['file_id'],
                'objectVersionId' => $pin['object_version_id'],
                'checksumSha256' => $pin['checksum_sha256'],
                'scope' => ['projectId' => $pin['project_id'], 'tenderId' => $pin['scope_tender_id'], 'companyId' => $pin['scope_company_id']],
                'owningBusinessVersion' => ['recordType' => $pin['owning_record_type'], 'recordId' => $pin['owning_record_id'], 'businessVersion' => (int) $pin['owning_business_version']],
            ];

            $pins[$id] = $pin;
        }

        return $pins;
    }

    /** @param array<string, mixed> $facts
     * @param  array<string, mixed>  $evidence
     * @return array<string, mixed>
     */
    public function record(array $facts, array $evidence): array
    {
        $at = now()->startOfSecond();
        $bidId = $evidence['draft_id'];
        $result = ['record_type' => 'tender.bid', 'record_id' => $bidId, 'business_version' => 1, 'server_received_at' => $at->toISOString()];
        DB::table('tender_sealed_bids')->insert([
            'id' => $bidId, 'tender_package_id' => $facts['tender_id'], 'project_id' => $facts['project_id'],
            'company_id' => $facts['company_id'], 'registration_id' => $facts['registration_id'], 'financial_envelope_id' => $evidence['financial_envelope_id'],
            'submitted_by_customer_account_id' => $facts['actor_id'], 'package_business_version' => $facts['package_business_version'],
            'business_version' => 1, 'record_version' => 1, 'server_received_at' => $at,
            'command_id' => $facts['command_id'], 'command_fingerprint' => $facts['fingerprint'], 'created_at' => $at, 'updated_at' => $at,
        ]);
        foreach (['technical' => $evidence['technical_file_version_id']] as $envelope => $fileVersionId) {
            $pin = $evidence['pins'][$fileVersionId];
            DB::table('tender_sealed_bid_evidence')->insert([
                'id' => (string) Str::uuid(), 'sealed_bid_id' => $bidId, 'file_version_id' => $fileVersionId,
                'envelope' => $envelope, 'evidence_ref' => json_encode($pin['evidence_ref'], JSON_THROW_ON_ERROR), 'created_at' => $at,
            ]);
        }
        foreach ($evidence['team_members'] ?? [] as $member) {
            DB::table('tender_bid_team_members')->insert([
                'id' => $member['member_id'], 'sealed_bid_id' => $bidId, 'tender_package_id' => $facts['tender_id'],
                'project_id' => $facts['project_id'], 'company_id' => $facts['company_id'], 'bid_version' => 1,
                'name' => trim($member['name']), 'role' => trim($member['role']), 'cv_file_version_id' => $member['cv_file_version_id'],
                'cv_version' => $member['cv_version'], 'created_at' => $at,
            ]);
        }
        DB::table('tender_bid_drafts')->where('id', $bidId)->update(['status' => 'submitted', 'submitted_at' => $at, 'updated_at' => $at]);
        DB::table('tender_package_audits')->insert([
            'id' => (string) Str::uuid(), 'action' => 'tender.bid.submit', 'actor_customer_account_id' => $facts['actor_id'],
            'company_id' => $facts['company_id'], 'project_id' => $facts['project_id'], 'tender_package_id' => $facts['tender_id'],
            'metadata' => json_encode(['sealedBidRef' => $result, 'packageBusinessVersion' => $facts['package_business_version'], 'serverReceivedAt' => $at->toISOString(), 'teamMemberRefs' => array_map(static fn (array $member): array => ['memberId' => $member['member_id'], 'bidVersion' => 1, 'cvFileVersionId' => $member['cv_file_version_id'], 'cvVersion' => $member['cv_version']], $evidence['team_members'] ?? [])], JSON_THROW_ON_ERROR),
            'occurred_at' => $at, 'created_at' => $at,
        ]);
        $eventId = (string) Str::uuid();
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2,
            'aggregate_type' => 'tender.bid', 'aggregate_id' => $bidId,
            'payload' => json_encode([
                'eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2,
                'producer' => ['name' => 'tender', 'version' => '1.0.0'],
                'source' => ['recordType' => 'tender.bid', 'recordId' => $bidId, 'businessVersion' => 1],
                'scope' => ['projectId' => $facts['project_id'], 'companyId' => $facts['company_id'], 'tenderId' => $facts['tender_id']],
                'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(),
                'attribution' => ['actorId' => $facts['actor_id'], 'organisationId' => $facts['company_id'], 'roleReference' => $facts['role_reference']],
                'correlationId' => (string) Str::uuid(), 'causationId' => $facts['command_id'],
                'payload' => ['kind' => 'workflow-transition', 'transition' => 'tender.bid.submit', 'result' => $result,
                    'evidenceRefs' => [$evidence['pins'][$evidence['technical_file_version_id']]['evidence_ref'], ...$this->teamMemberEvidenceRefs($evidence['team_members'] ?? [])],
                ],
            ], JSON_THROW_ON_ERROR),
            'occurred_at' => $at, 'created_at' => $at,
        ]);

        return $result;
    }

    /** @param list<array<string,mixed>> $members
     * @return list<array<string,mixed>>
     */
    private function teamMemberEvidenceRefs(array $members): array
    {
        $ids = array_column($members, 'cv_file_version_id');
        if ($ids === []) {
            return [];
        }

        return DB::table('controlled_file_versions')->whereIn('file_version_id', $ids)->orderBy('file_version_id')->get()->map(static fn (object $row): array => [
            'fileVersionId' => $row->file_version_id,
            'fileId' => $row->file_id,
            'objectVersionId' => $row->object_version_id,
            'checksumSha256' => $row->checksum_sha256,
            'scope' => ['projectId' => $row->project_id, 'companyId' => $row->scope_company_id, 'tenderId' => $row->scope_tender_id],
            'owningBusinessVersion' => ['recordType' => $row->owning_record_type, 'recordId' => $row->owning_record_id, 'businessVersion' => (int) $row->owning_business_version],
        ])->all();
    }
}
