<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Owner request 19 Dec 2026: the owner's procurement manager moves the question deadline. Unlike the bid deadline it
 * may be reopened after it has passed, while bids are still open, and it never runs past the bid deadline.
 */
final readonly class ExtendTenderQuestionDeadline
{
    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access) {}

    /** @param array{command_id:string,deadline_at:string,reason:string} $input @return array{status:string,record?:array<string,mixed>} */
    public function execute(User $user, string $tenderId, array $input): array
    {
        return DB::transaction(function () use ($user, $tenderId, $input): array {
            $actor = $this->authority->customerAccountFor($user);
            if ($actor === null || ! OwnerTenderCompanyType::accepts($actor->company->company_types)) {
                return ['status' => 'denied'];
            }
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
            $prior = DB::table('tender_clarification_deadline_versions')->where('command_id', $input['command_id'])->first();
            if ($prior !== null) {
                return hash_equals($prior->command_fingerprint, $fingerprint)
                    ? ['status' => 'replayed', 'record' => $this->record($prior->id, $prior->deadline_at)]
                    : ['status' => 'retry-conflict'];
            }

            $bidDeadline = DB::table('tender_bid_deadline_versions')->where('tender_package_id', $tenderId)->orderByDesc('business_version')->value('deadline_at')
                ?? DB::table('tender_prequalification_configurations')->where('tender_package_id', $tenderId)->value('bid_deadline');
            $current = TenderQuestionDeadline::current($tenderId);
            $new = now()->parse($input['deadline_at'])->utc();
            if ($bidDeadline === null || now()->greaterThanOrEqualTo($bidDeadline) || $new->lessThanOrEqualTo(now())
                || ($current !== null && $new->lessThanOrEqualTo($current)) || $new->greaterThan($bidDeadline)) {
                return ['status' => 'deadline-invalid'];
            }

            $at = now();
            $id = (string) Str::uuid();
            DB::table('tender_clarification_deadline_versions')->insert([
                'id' => $id, 'tender_package_id' => $tenderId, 'project_id' => $package->project_id, 'deadline_at' => $new,
                'reason' => $input['reason'], 'actor_customer_account_id' => $actor->id, 'role_reference' => $roles[0],
                'command_id' => $input['command_id'], 'command_fingerprint' => $fingerprint, 'created_at' => $at,
            ]);
            $record = $this->record($id, $new);
            DB::table('tender_package_audits')->insert(['id' => (string) Str::uuid(), 'action' => 'tender.clarification-deadline.extend',
                'actor_customer_account_id' => $actor->id, 'company_id' => $actor->company_id, 'project_id' => $package->project_id,
                'tender_package_id' => $tenderId, 'metadata' => json_encode(['deadline_ref' => $record, 'reason' => $input['reason']], JSON_THROW_ON_ERROR),
                'occurred_at' => $at, 'created_at' => $at]);

            return ['status' => 'extended', 'record' => $record];
        }, 3);
    }

    /** @return array{record_type:string,record_id:string,deadline_at:string} */
    private function record(string $id, mixed $deadline): array
    {
        return ['record_type' => 'tender.clarification-deadline', 'record_id' => $id, 'deadline_at' => now()->parse($deadline)->toISOString()];
    }
}
