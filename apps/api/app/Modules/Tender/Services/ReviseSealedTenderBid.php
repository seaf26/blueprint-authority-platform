<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Repositories\Contracts\TenderAddendumRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class ReviseSealedTenderBid
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private TenderAddendumRepository $addenda,
        private FileVersionRepository $files,
    ) {}

    /** @param array{command_id:string,expected_concurrency_version:int,business_version:int,current_bid_id:string,current_bid_version:int,package_version:int,technical_file_version_id:string,financial_envelope_id:string} $input
     * @return array<string,mixed>
     */
    public function execute(User $user, string $tenderId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! in_array('Contractor', $actor->company->company_types, true)) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($user, $actor, $tenderId, $input): array {
            $currentActor = $this->authority->customerAccountFor($user);
            if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id
                || ! in_array('Contractor', $currentActor->company->company_types, true)) {
                return ['status' => 'denied'];
            }
            $actor = $currentActor;

            $package = DB::table('tender_packages')->where('id', $tenderId)->lockForUpdate()->first();
            if ($package === null || $package->state !== 'published' || $package->owner_company_id === $actor->company_id) {
                return ['status' => 'inaccessible'];
            }
            $roles = $this->access->authorizedRoleIds(new ScopedAccessRequest(
                $actor->id, 'tender.bid.submit', ScopedGrantScope::tender($package->project_id, $tenderId), AppointmentRequirement::None,
                now(), ['contractor-estimator'], phase: 'Tender', recordState: 'published',
            ));
            if ($roles === []) {
                return ['status' => 'denied'];
            }

            $fingerprint = hash('sha256', json_encode([
                'tender_id' => $tenderId, 'actor_id' => $actor->id, 'input' => $input,
            ], JSON_THROW_ON_ERROR));
            $prior = DB::table('tender_bid_revisions')->where('command_id', $input['command_id'])->lockForUpdate()->first();
            if ($prior !== null) {
                return $prior->submitted_by_customer_account_id === $actor->id && hash_equals($prior->command_fingerprint, $fingerprint)
                    ? ['status' => 'replayed', 'record' => ['record_type' => 'tender.bid', 'record_id' => $prior->base_bid_id, 'business_version' => (int) $prior->business_version, 'server_received_at' => now()->parse($prior->server_received_at)->toISOString()]]
                    : ['status' => 'retry-conflict'];
            }

            if ((int) $package->business_version !== $input['business_version']
                || (int) $package->business_version !== $input['package_version']) {
                return ['status' => 'stale'];
            }

            $configuration = DB::table('tender_prequalification_configurations')->where('tender_package_id', $tenderId)->first(['bid_deadline']);
            $extension = DB::table('tender_bid_deadline_versions')->where('tender_package_id', $tenderId)->orderByDesc('business_version')->first(['deadline_at']);
            $deadline = $extension->deadline_at ?? $configuration?->bid_deadline;
            if ($deadline === null || now()->greaterThanOrEqualTo($deadline)) {
                return ['status' => 'window-closed'];
            }

            $head = DB::table('tender_bid_revision_heads')->where('tender_package_id', $tenderId)->where('company_id', $actor->company_id)->lockForUpdate()->first();
            $base = DB::table('tender_sealed_bids')->where('id', $input['current_bid_id'])->where('tender_package_id', $tenderId)->where('company_id', $actor->company_id)->lockForUpdate()->first();
            if ($base === null || $base->registration_id === null) {
                return ['status' => 'inaccessible'];
            }
            $registration = DB::table('tender_registrations')->where('id', $base->registration_id)->where('tender_package_id', $tenderId)
                ->where('company_id', $actor->company_id)->where('state', 'registered')->lockForUpdate()->first(['id']);
            if ($registration === null) {
                return ['status' => 'inaccessible'];
            }
            $currentVersion = $head === null ? (int) $base->business_version : (int) $head->current_business_version;
            $recordVersion = $head === null ? (int) $base->record_version : (int) $head->record_version;
            $currentBidId = $head === null ? $base->id : $head->base_bid_id;
            if ($currentBidId !== $input['current_bid_id'] || $currentVersion !== $input['current_bid_version'] || $recordVersion !== $input['expected_concurrency_version']) {
                return ['status' => 'stale'];
            }
            if ($this->addenda->hasUnacknowledgedRecipientAddenda($tenderId, $actor->company_id)) {
                return ['status' => 'addenda-unacknowledged'];
            }

            $technical = $this->files->findOriginalVersionForExactTenderOwner(
                $input['technical_file_version_id'],
                $package->project_id,
                $actor->company_id,
                $tenderId,
                'tender.bid',
                $base->id,
                $currentVersion + 1,
                'sealed-bid-revision-technical',
            ) !== null;
            $draft = DB::table('tender_bid_drafts')->where('tender_package_id', $tenderId)
                ->where('project_id', $package->project_id)->where('company_id', $actor->company_id)
                ->where('registration_id', $base->registration_id)->where('status', 'submitted')->first(['id']);
            // Select only envelope identity and scope; never retrieve ciphertext or decrypt financial content.
            $envelope = $draft === null ? false : DB::table('tender_bid_draft_financial_envelopes')->where('id', $input['financial_envelope_id'])
                ->where('tender_package_id', $tenderId)->where('project_id', $package->project_id)
                ->where('company_id', $actor->company_id)->where('registration_id', $base->registration_id)
                ->where('draft_id', $draft->id)
                ->where(function ($query) use ($base): void {
                    $query->whereNull('revision_for_bid_id')->orWhere('revision_for_bid_id', $base->id);
                })->exists();
            if (! $technical || ! $envelope) {
                return ['status' => 'evidence-invalid'];
            }

            $at = now();
            $revisionId = (string) Str::uuid();
            $version = $currentVersion + 1;
            DB::table('tender_bid_revisions')->insert([
                'id' => $revisionId, 'tender_package_id' => $tenderId, 'project_id' => $package->project_id,
                'company_id' => $actor->company_id, 'registration_id' => $base->registration_id, 'base_bid_id' => $base->id,
                'business_version' => $version, 'package_business_version' => (int) $package->business_version,
                'technical_file_version_id' => $input['technical_file_version_id'], 'financial_envelope_id' => $input['financial_envelope_id'],
                'submitted_by_customer_account_id' => $actor->id, 'role_reference' => $roles[0],
                'command_id' => $input['command_id'], 'command_fingerprint' => $fingerprint,
                'server_received_at' => $at, 'created_at' => $at, 'updated_at' => $at,
            ]);
            $headValues = ['id' => (string) Str::uuid(), 'tender_package_id' => $tenderId, 'project_id' => $package->project_id,
                'company_id' => $actor->company_id, 'base_bid_id' => $base->id, 'current_business_version' => $version,
                'current_revision_id' => $revisionId, 'record_version' => $recordVersion + 1, 'created_at' => $at, 'updated_at' => $at];
            if ($head === null) {
                DB::table('tender_bid_revision_heads')->insert($headValues);
            } else {
                DB::table('tender_bid_revision_heads')->where('id', $head->id)->update(collect($headValues)->except(['id', 'created_at'])->all());
            }

            $record = ['record_type' => 'tender.bid', 'record_id' => $base->id, 'business_version' => $version, 'server_received_at' => $at->toISOString()];
            $eventId = (string) Str::uuid();
            $event = ['eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2,
                'producer' => ['name' => 'tender', 'version' => '1.0.0'], 'source' => ['recordType' => 'tender.bid', 'recordId' => $base->id, 'businessVersion' => $version],
                'scope' => ['projectId' => $package->project_id, 'companyId' => $actor->company_id, 'tenderId' => $tenderId],
                'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(),
                'attribution' => ['actorId' => $actor->id, 'organisationId' => $actor->company_id, 'roleReference' => $roles[0]],
                'correlationId' => (string) Str::uuid(), 'causationId' => $input['command_id'],
                'payload' => ['kind' => 'workflow-transition', 'transition' => 'tender.bid.revise', 'result' => $record]];
            DB::table('tender_package_audits')->insert(['id' => (string) Str::uuid(), 'action' => 'tender.bid.revise', 'actor_customer_account_id' => $actor->id,
                'company_id' => $actor->company_id, 'project_id' => $package->project_id, 'tender_package_id' => $tenderId,
                'metadata' => json_encode(['bid_ref' => $record], JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at]);
            DB::table('outbox_messages')->insert(['id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => $event['eventType'],
                'schema_version' => 2, 'aggregate_type' => 'tender.bid', 'aggregate_id' => $base->id,
                'scope_company_id' => $actor->company_id, 'scope_project_id' => $package->project_id,
                'payload' => json_encode($event, JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at]);

            return ['status' => 'revised', 'record' => $record];
        });
    }
}
