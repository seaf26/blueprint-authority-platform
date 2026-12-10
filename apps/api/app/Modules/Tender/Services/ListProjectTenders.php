<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Repositories\Contracts\TenderStatusRepository;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * The tenders of one project, for people of the owner company. It widens no access: a tender appears only to someone
 * whose role on it already opens one of its pages, and bid counts only to whoever may read its status.
 */
final readonly class ListProjectTenders
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private TenderStatusRepository $status,
    ) {}

    /** @return array<string,mixed> */
    public function execute(User $user, string $projectId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $ownerCompanyId = DB::table('projects')->where('id', $projectId)->value('owner_company_id');
        if ($actor === null || $ownerCompanyId !== $actor->company_id
            || ! OwnerTenderCompanyType::accepts($actor->company->company_types)) {
            return ['status' => 'inaccessible'];
        }

        $items = [];
        $packages = DB::table('tender_packages')->where('project_id', $projectId)
            ->where('owner_company_id', $actor->company_id)->orderByDesc('issued_at')->orderBy('id')
            ->get(['id', 'package_number', 'state', 'business_version', 'issued_at']);
        foreach ($packages as $package) {
            $id = (string) $package->id;
            $state = (string) $package->state;
            $allows = fn (string $permission, string $role): bool => $this->access->allows(new ScopedAccessRequest(
                $actor->id, $permission, ScopedGrantScope::tender($projectId, $id), AppointmentRequirement::None, now(),
                [$role], phase: 'Tender', recordState: $state,
            ));

            $readsStatus = $allows('tender.status.read', 'owner-procurement-manager');
            $opensSession = $allows('tender.opening.configure', 'owner-procurement-manager')
                || $allows('tender.award.approve', 'owner-ceo')
                || $allows('tender.opening.attend', 'owner-tender-committee-chair')
                || $allows('tender.opening.attend', 'owner-tender-committee-member');
            $publishesAddenda = $allows('tender.addendum.publish', 'owner-procurement-manager');
            if (! $readsStatus && ! $opensSession && ! $publishesAddenda) {
                continue;
            }

            $deadlines = $this->status->packageStatus($id);
            $projection = $readsStatus ? $this->status->ownerStatus($id, (string) $package->business_version) : null;
            $letter = DB::table('tender_letters_of_award')->where('tender_package_id', $id)->orderByDesc('created_at')->value('state');

            $items[] = [
                'tenderId' => $id,
                'packageNumber' => (string) $package->package_number,
                'state' => $state,
                'issuedAt' => $this->date($package->issued_at),
                'bidDeadline' => $this->date($deadlines['bid_deadline'] ?? null),
                'openingAt' => $this->date($deadlines['opening_deadline'] ?? null),
                'openedAt' => $this->date(DB::table('tender_opening_sessions')->where('tender_package_id', $id)->value('opened_at')),
                'awardState' => $letter === null ? null : (string) $letter,
                'counts' => $projection === null ? null : [
                    'registered' => $projection['registered'],
                    'qualified' => $projection['qualified'],
                    'bidSubmitted' => $projection['bidSubmitted'],
                ],
                'links' => ['status' => $readsStatus, 'openingSession' => $opensSession, 'addenda' => $publishesAddenda],
            ];
        }

        $canCreate = $this->authority->roleForProjectAction(
            $user, 'tender.publish', $projectId, AppointmentRequirement::None, ['owner-procurement-manager'], phase: 'Tender',
        ) === 'owner-procurement-manager';

        return ['status' => 'ready', 'data' => ['projectId' => $projectId, 'canCreate' => $canCreate, 'items' => $items]];
    }

    private function date(mixed $value): ?string
    {
        return is_string($value) && $value !== '' ? CarbonImmutable::parse($value, 'UTC')->utc()->toISOString() : null;
    }
}
