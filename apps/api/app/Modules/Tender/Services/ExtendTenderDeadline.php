<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Services\ProjectNotifications;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class ExtendTenderDeadline
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private ProjectNotifications $notifications,
    ) {}

    /** @param array{command_id:string,expected_concurrency_version:int,business_version:int,deadline_at:string,reason:string} $input
     * @return array<string,mixed>
     */
    public function execute(User $user, string $tenderId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! OwnerTenderCompanyType::accepts($actor->company->company_types)) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($user, $actor, $tenderId, $input): array {
            $currentActor = $this->authority->customerAccountFor($user);
            if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id
                || ! OwnerTenderCompanyType::accepts($currentActor->company->company_types)) {
                return ['status' => 'denied'];
            }
            $actor = $currentActor;

            $package = DB::table('tender_packages')->where('id', $tenderId)->lockForUpdate()->first();
            if ($package === null || $package->state !== 'published' || $package->owner_company_id !== $actor->company_id) {
                return ['status' => 'inaccessible'];
            }
            $roles = $this->access->authorizedRoleIds(new ScopedAccessRequest(
                $actor->id, 'tender.addendum.publish', ScopedGrantScope::tender($package->project_id, $tenderId), AppointmentRequirement::None,
                now(), ['owner-procurement-manager'], phase: 'Tender', recordState: 'published',
            ));
            if ($roles === []) {
                return ['status' => 'denied'];
            }
            $fingerprint = hash('sha256', json_encode(['tender_id' => $tenderId, 'actor_id' => $actor->id, 'input' => $input], JSON_THROW_ON_ERROR));
            $prior = DB::table('tender_bid_deadline_versions')->where('command_id', $input['command_id'])->lockForUpdate()->first();
            if ($prior !== null) {
                return $prior->actor_customer_account_id === $actor->id && hash_equals($prior->command_fingerprint, $fingerprint)
                    ? ['status' => 'replayed', 'record' => ['record_type' => 'tender.bid-deadline', 'record_id' => $prior->id, 'business_version' => (int) $prior->business_version, 'deadline_at' => now()->parse($prior->deadline_at)->toISOString()]]
                    : ['status' => 'retry-conflict'];
            }
            if ((int) $package->business_version !== $input['business_version']) {
                return ['status' => 'stale'];
            }

            $configuration = DB::table('tender_prequalification_configurations')->where('tender_package_id', $tenderId)->first(['bid_deadline']);
            $current = DB::table('tender_bid_deadline_versions')->where('tender_package_id', $tenderId)->orderByDesc('business_version')->lockForUpdate()->first(['business_version', 'deadline_at']);
            $currentVersion = $current === null ? 1 : (int) $current->business_version;
            $currentDeadline = $current->deadline_at ?? $configuration?->bid_deadline;
            $newDeadline = now()->parse($input['deadline_at']);
            if ($configuration === null || $currentDeadline === null || (int) ($input['expected_concurrency_version']) !== $currentVersion
                || now()->greaterThanOrEqualTo($currentDeadline) || $newDeadline->lessThanOrEqualTo($currentDeadline)) {
                return ['status' => 'deadline-invalid'];
            }

            $at = now();
            $id = (string) Str::uuid();
            $version = $currentVersion + 1;
            DB::table('tender_bid_deadline_versions')->insert([
                'id' => $id, 'tender_package_id' => $tenderId, 'project_id' => $package->project_id,
                'business_version' => $version, 'deadline_at' => $newDeadline, 'reason' => $input['reason'],
                'actor_customer_account_id' => $actor->id, 'role_reference' => $roles[0],
                'command_id' => $input['command_id'], 'command_fingerprint' => $fingerprint, 'created_at' => $at,
            ]);
            $registrations = DB::table('tender_registrations')->where('tender_package_id', $tenderId)->where('state', 'registered')
                ->orderBy('company_id')->get(['company_id', 'representative_customer_account_id']);
            $audience = $registrations->pluck('company_id')->unique()->values()->all();
            $record = ['record_type' => 'tender.bid-deadline', 'record_id' => $id, 'business_version' => $version, 'deadline_at' => $newDeadline->toISOString()];
            $eventId = (string) Str::uuid();
            $event = ['eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2,
                'producer' => ['name' => 'tender', 'version' => '1.0.0'], 'source' => $record,
                'scope' => ['projectId' => $package->project_id, 'companyId' => $actor->company_id, 'tenderId' => $tenderId],
                'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(),
                'attribution' => ['actorId' => $actor->id, 'organisationId' => $actor->company_id, 'roleReference' => $roles[0]],
                'correlationId' => (string) Str::uuid(), 'causationId' => $input['command_id'],
                'payload' => ['kind' => 'workflow-transition', 'transition' => 'tender.bid-deadline.extend', 'result' => $record, 'audienceCompanyIds' => $audience]];
            DB::table('tender_package_audits')->insert(['id' => (string) Str::uuid(), 'action' => 'tender.bid-deadline.extend', 'actor_customer_account_id' => $actor->id,
                'company_id' => $actor->company_id, 'project_id' => $package->project_id, 'tender_package_id' => $tenderId,
                'metadata' => json_encode(['deadline_ref' => $record, 'audience_company_ids' => $audience, 'reason' => $input['reason']], JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at]);
            DB::table('outbox_messages')->insert(['id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => $event['eventType'], 'schema_version' => 2,
                'aggregate_type' => 'tender.bid-deadline', 'aggregate_id' => $id, 'scope_company_id' => $actor->company_id, 'scope_project_id' => $package->project_id,
                'payload' => json_encode($event, JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at]);

            foreach ($registrations as $registration) {
                $recipientAccountId = $registration->representative_customer_account_id;
                if (! is_string($recipientAccountId) || $recipientAccountId === '') {
                    continue;
                }
                $recipient = DB::table('customer_accounts')->where('id', $recipientAccountId)->where('company_id', $registration->company_id)->exists();
                if ($recipient) {
                    $this->notifications->recordIfCurrent(
                        $eventId,
                        $package->project_id,
                        $recipientAccountId,
                        TenderDeadlineExtensionNoticeResolver::SOURCE_TYPE,
                        $id,
                        $version,
                    );
                }
            }

            return ['status' => 'extended', 'record' => $record];
        }, 3);
    }
}
