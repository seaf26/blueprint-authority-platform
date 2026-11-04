<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Lists and acknowledges notifications only while the recipient retains the exact Site authority. */
final readonly class ListSiteNotifications
{
    /** @var list<string> */
    public const CATEGORIES = ['assigned', 'returned', 'approved', 'overdue'];

    /** @var array<string,string> */
    private const SITE_PERMISSION_STATES = [
        'site.rfi.receive' => 'routed',
        'site.rfi.submit' => 'submitted',
        'site.meeting.action.complete' => 'open',
        'site.ir.submit' => 'submitted',
        'site.drawing.submit' => 'draft',
        'site.ncr.respond' => 'open',
        'site.ncr.raise' => 'open',
        'site.meeting.issue' => 'issued',
    ];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
    ) {}

    /**
     * @return array{status:string,items:list<array<string,mixed>>,unreadCount:int,mutedCategories:list<string>}
     *
     * @phpstan-impure
     */
    public function list(User $user, string $contractId, ?string $category = null): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || ! $this->contractIsAvailable($contract) || ! $this->hasAnySiteAuthority($account, $contract)) {
            return ['status' => 'inaccessible', 'items' => [], 'unreadCount' => 0, 'mutedCategories' => []];
        }

        if ($category !== null && ! in_array($category, self::CATEGORIES, true)) {
            return ['status' => 'inaccessible', 'items' => [], 'unreadCount' => 0, 'mutedCategories' => []];
        }
        $muted = $this->mutedCategories($account, $contract);

        $rows = DB::table('site_notifications')
            ->where('recipient_customer_account_id', $account->id)
            ->where('project_id', $contract->projectId)
            ->where('contract_id', $contract->id)
            ->when($category !== null, fn ($query) => $query->where('category', $category))
            ->orderByDesc('occurred_at')
            ->orderByDesc('id')
            ->cursor();

        $visible = [];
        $unreadCount = 0;
        foreach ($rows as $row) {
            if (in_array($row->category, $muted, true) || ! $this->canRead($account, $contract, $row)) {
                continue;
            }
            if ($row->read_at === null) {
                $unreadCount++;
            }
            if (count($visible) >= 50) {
                continue;
            }
            $visible[] = [
                'id' => $row->id,
                'category' => $row->category,
                'title' => $row->title,
                'targetPath' => $row->target_path,
                'readAt' => $row->read_at,
                'occurredAt' => $row->occurred_at,
            ];
        }

        return ['status' => 'ready', 'items' => $visible, 'unreadCount' => $unreadCount, 'mutedCategories' => $muted];
    }

    /** @return array{status:string} */
    public function markRead(User $user, string $contractId, string $notificationId): array
    {
        if (! Str::isUuid($notificationId)) {
            return ['status' => 'inaccessible'];
        }
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || ! $this->contractIsAvailable($contract)) {
            return ['status' => 'inaccessible'];
        }
        $row = DB::table('site_notifications')
            ->where('id', $notificationId)
            ->where('recipient_customer_account_id', $account->id)
            ->where('project_id', $contract->projectId)
            ->where('contract_id', $contract->id)
            ->first();
        if ($row === null || ! $this->canRead($account, $contract, $row)) {
            return ['status' => 'inaccessible'];
        }
        DB::table('site_notifications')->where('id', $row->id)->whereNull('read_at')->update(['read_at' => now(), 'updated_at' => now()]);

        return ['status' => 'ready'];
    }

    /** @return array{status:string,changedCount?:int} */
    public function markAllRead(User $user, string $contractId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || ! $this->contractIsAvailable($contract) || ! $this->hasAnySiteAuthority($account, $contract)) {
            return ['status' => 'inaccessible'];
        }
        $changed = 0;
        foreach (DB::table('site_notifications')->where('recipient_customer_account_id', $account->id)->where('project_id', $contract->projectId)->where('contract_id', $contract->id)->whereNull('read_at')->cursor() as $row) {
            if ($this->canRead($account, $contract, $row)) {
                $changed += DB::table('site_notifications')->where('id', $row->id)->whereNull('read_at')->update(['read_at' => now(), 'updated_at' => now()]);
            }
        }

        return ['status' => 'ready', 'changedCount' => $changed];
    }

    /** @param list<string> $mutedCategories
     * @return array{status:string,mutedCategories?:list<string>}
     */
    public function updatePreferences(User $user, string $contractId, array $mutedCategories): array
    {
        if (count($mutedCategories) !== count(array_unique($mutedCategories)) || array_diff($mutedCategories, self::CATEGORIES) !== []) {
            return ['status' => 'inaccessible'];
        }
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || ! $this->contractIsAvailable($contract) || ! $this->hasAnySiteAuthority($account, $contract)) {
            return ['status' => 'inaccessible'];
        }
        DB::transaction(function () use ($account, $contract, $mutedCategories): void {
            DB::table('site_notification_preferences')->where('customer_account_id', $account->id)->where('project_id', $contract->projectId)->where('contract_id', $contract->id)->delete();
            $at = now();
            foreach ($mutedCategories as $category) {
                DB::table('site_notification_preferences')->insert(['customer_account_id' => $account->id, 'project_id' => $contract->projectId, 'contract_id' => $contract->id, 'category' => $category, 'created_at' => $at, 'updated_at' => $at]);
            }
        });

        return ['status' => 'ready', 'mutedCategories' => $mutedCategories];
    }

    /** @return list<string> */
    private function mutedCategories(CustomerAccount $account, SiteContractSnapshot $contract): array
    {
        return DB::table('site_notification_preferences')->where('customer_account_id', $account->id)->where('project_id', $contract->projectId)->where('contract_id', $contract->id)->orderBy('category')->pluck('category')->filter(fn ($category) => in_array($category, self::CATEGORIES, true))->values()->all();
    }

    private function hasAnySiteAuthority(CustomerAccount $account, SiteContractSnapshot $contract): bool
    {
        foreach (self::SITE_PERMISSION_STATES as $permission => $recordState) {
            if ($this->access->allows(new ScopedAccessRequest(
                $account->id, $permission, ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::None, now(), phase: 'Execution', recordState: $recordState,
            ))) {
                return true;
            }
        }

        return false;
    }

    private function canRead(CustomerAccount $account, SiteContractSnapshot $contract, object $row): bool
    {
        if ((bool) $row->requires_execution_appointment
            && $this->contracts->activeExecutionAppointmentId($account->company_id, $contract->projectId, $contract->id, now()) === null) {
            return false;
        }
        $appointment = (bool) $row->requires_execution_appointment ? AppointmentRequirement::Execution : AppointmentRequirement::None;

        return $this->access->allows(new ScopedAccessRequest(
            $account->id,
            $row->required_permission_id,
            ScopedGrantScope::contract($contract->projectId, $contract->id),
            $appointment,
            now(),
            phase: 'Execution',
            discipline: $row->discipline,
            recordState: self::SITE_PERMISSION_STATES[$row->required_permission_id] ?? null,
        ));
    }

    private function contractIsAvailable(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available';
    }
}
