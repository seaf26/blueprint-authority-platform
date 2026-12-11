<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Facades\DB;

/**
 * Owner request 11 Dec 2026 (UX plan step 1): the consultant's project director answers bidder questions on the tender's
 * documents page, but nothing led there. This lists the published tenders whose questions this person may answer, with
 * how many still wait. It widens no access: each tender passes the same check as the question list itself
 * (ListTenderClarifications).
 */
final readonly class ListMyTenderClarificationsToAnswer
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
    ) {}

    /** @return array{status:string,data?:list<array<string,mixed>>} */
    public function execute(User $user): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! in_array('Consultant', $actor->company->company_types, true)) {
            return ['status' => 'denied'];
        }

        // Only projects where the person holds a project director grant at all; the policy below decides the rest.
        $grants = DB::table('scoped_access_grants')
            ->where('customer_account_id', $actor->id)
            ->where('role_id', 'design-project-director')
            ->get(['scope_project_id']);
        if ($grants->isEmpty()) {
            return ['status' => 'ready', 'data' => []];
        }
        $query = DB::table('tender_packages')->where('state', 'published');
        if ($grants->every(fn (object $grant): bool => $grant->scope_project_id !== null)) {
            $query->whereIn('project_id', $grants->pluck('scope_project_id')->unique()->all());
        }

        $tenders = [];
        foreach ($query->orderBy('package_number')->limit(50)->get(['id', 'project_id', 'package_number']) as $package) {
            $allowed = $this->access->allows(new ScopedAccessRequest(
                $actor->id,
                'tender.clarification.answer',
                ScopedGrantScope::tender((string) $package->project_id, (string) $package->id),
                AppointmentRequirement::Design,
                now(),
                ['design-project-director'],
                phase: 'Tender',
                recordState: 'published',
            ));
            if (! $allowed) {
                continue;
            }
            $counts = DB::table('tender_clarifications')->where('tender_package_id', $package->id)
                ->selectRaw("COUNT(*) as total, SUM(CASE WHEN status = 'submitted' THEN 1 ELSE 0 END) as waiting, MIN(CASE WHEN status = 'submitted' THEN asked_at END) as oldest_waiting_at")
                ->first();
            $tenders[] = [
                'tender_id' => (string) $package->id,
                'project_id' => (string) $package->project_id,
                'package_number' => (string) $package->package_number,
                'questions' => (int) ($counts->total ?? 0),
                'waiting' => (int) ($counts->waiting ?? 0),
                'oldest_waiting_at' => $counts->oldest_waiting_at === null ? null : (string) $counts->oldest_waiting_at,
            ];
        }

        return ['status' => 'ready', 'data' => $tenders];
    }
}
