<?php

namespace App\Modules\ProjectNotifications\Services;

use App\Models\User;
use App\Modules\Accounting\AccountingOverview;
use App\Modules\CompanyAttendance\AttendanceReminders;
use App\Modules\CompanyLeave\LeaveReminders;
use App\Modules\CompanyLoans\LoanReminders;
use App\Modules\CompanyOvertime\OvertimeReminders;
use App\Modules\CompanyPeople\CompanyPeopleReminders;
use App\Modules\Contracts\Services\ContractTeamChat;
use App\Modules\Contracts\Services\ContractTeamChatReadMarks;
use App\Modules\DailyWorkers\WorkerReminders;
use App\Modules\Design\Services\DesignRecentActivity;
use App\Modules\Equipment\EquipmentBookingNotices;
use App\Modules\Equipment\EquipmentCareNotices;
use App\Modules\Equipment\EquipmentWarnings;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Purchasing\Services\DeliveryNotices;
use App\Modules\Purchasing\Services\MaterialRequestNotices;
use App\Modules\Purchasing\Services\PriceRequestNotices;
use App\Modules\Purchasing\Services\PurchaseOrderNotices;
use App\Modules\Stock\StockReader;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * The navbar bell (owner request 2026-12-16): one list of what is new for a person across all their projects.
 * - project notices (design, payments, tender, site) come from the same reads as the project inbox, so each is
 *   re-checked against the person's current permissions;
 * - "you were added to a project" is read from the person's own active project grants of the last 30 days.
 * Nothing here carries money, bid or comment text: only the notice code, the project name and a fixed link.
 */
final readonly class AccountNotifications
{
    private const ADDED_WINDOW_DAYS = 30;

    private const CHAT_WINDOW_DAYS = 7;

    private const LIMIT_PER_KIND = 15;

    private const PER_PROJECT_LIMIT = 20;

    private const FEED_LIMIT = 50;

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ProjectNotifications $notifications,
        private DesignRecentActivity $design,
        private ContractTeamChat $chat,
        private ContractTeamChatReadMarks $chatReadMarks,
        private MaterialRequestNotices $materialRequests,
        private PriceRequestNotices $priceRequests,
        private PurchaseOrderNotices $purchaseOrders,
        private DeliveryNotices $purchaseDeliveries,
        private EquipmentWarnings $equipment,
        private EquipmentBookingNotices $equipmentBookings,
        private EquipmentCareNotices $equipmentCare,
        private CompanyPeopleReminders $peopleReminders,
        private AttendanceReminders $attendance,
        private StockReader $stock,
        private WorkerReminders $workers,
        private LeaveReminders $leave,
        private OvertimeReminders $overtime,
        private LoanReminders $loans,
        private AccountingOverview $accounting,
    ) {}

    /** @return array{status:'ready',unreadCount:int,items:list<array<string,mixed>>}|array{status:'inaccessible'} */
    public function feed(User $user): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'inaccessible'];
        }

        $accountId = (string) $account->id;
        $items = [];
        $projects = $this->projectLabels($accountId);

        foreach ($projects as $projectId => $label) {
            $result = $this->notifications->list($user, $projectId);
            if ($result['status'] !== 'ready') {
                continue;
            }
            foreach (array_slice($result['items'], 0, self::PER_PROJECT_LIMIT) as $item) {
                $items[] = [
                    'id' => $item['id'],
                    'kind' => 'notice',
                    'code' => $item['code'],
                    'projectId' => $projectId,
                    'projectLabel' => $label,
                    'targetPath' => $item['targetPath'],
                    'readAt' => $item['readAt'],
                    'occurredAt' => $item['occurredAt'],
                ];
            }
        }

        foreach ($this->derivedItems($user, $accountId, $projects) as $item) {
            unset($item['key'], $item['contractId'], $item['chatPostedAt']);
            $items[] = $item;
        }

        usort($items, static fn (array $a, array $b): int => strcmp((string) $b['occurredAt'], (string) $a['occurredAt']));
        // A team chat counts each message the person has not seen (owner request 16 Dec 2026); anything else counts once.
        $unread = array_sum(array_map(
            static fn (array $item): int => $item['readAt'] !== null ? 0 : (int) ($item['unreadMessages'] ?? 1),
            $items,
        ));

        return ['status' => 'ready', 'unreadCount' => $unread, 'items' => array_slice($items, 0, self::FEED_LIMIT)];
    }

    /** @return array{status:'ready',changedCount:int}|array{status:'inaccessible'} */
    public function markAllRead(User $user): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'inaccessible'];
        }

        $accountId = (string) $account->id;
        $changed = 0;
        foreach (array_keys($this->projectLabels($accountId)) as $projectId) {
            $result = $this->notifications->markAllRead($user, $projectId);
            if ($result['status'] === 'ready') {
                $changed += $result['changedCount'];
            }
        }
        foreach ($this->derivedItems($user, $accountId, $this->projectLabels($accountId)) as $item) {
            if ($item['readAt'] === null && $this->markItemRead($accountId, $item)) {
                $changed++;
            }
        }

        return ['status' => 'ready', 'changedCount' => $changed];
    }

    /** @return array{status:'ready'}|array{status:'inaccessible'} */
    public function markRead(User $user, string $itemId): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null || ! Str::isUuid($itemId)) {
            return ['status' => 'inaccessible'];
        }
        $accountId = (string) $account->id;

        $projectId = DB::table('project_notifications')
            ->where('id', $itemId)->where('recipient_customer_account_id', $accountId)->value('project_id');
        if ($projectId !== null) {
            return $this->notifications->markRead($user, (string) $projectId, $itemId)['status'] === 'ready'
                ? ['status' => 'ready']
                : ['status' => 'inaccessible'];
        }

        foreach ($this->derivedItems($user, $accountId, $this->projectLabels($accountId)) as $item) {
            if ($item['id'] === $itemId) {
                $this->markItemRead($accountId, $item);

                return ['status' => 'ready'];
            }
        }

        return ['status' => 'inaccessible'];
    }

    /**
     * Items read straight from the records they describe, with the key their read mark is kept under.
     *
     * @param  array<string,string>  $projects  project id => label
     * @return list<array<string,mixed>>
     */
    private function derivedItems(User $user, string $accountId, array $projects): array
    {
        $items = $this->addedToProject($accountId);
        $since = now()->subDays(self::ADDED_WINDOW_DAYS);
        foreach ($projects as $projectId => $label) {
            foreach ($this->design->forUser($user, $projectId, $since) as $row) {
                $items[] = [
                    'id' => $row['id'],
                    'key' => $row['kind'].':'.$row['id'],
                    'kind' => $row['kind'],
                    'code' => $row['code'],
                    'projectId' => $projectId,
                    'projectLabel' => $label,
                    'drawingNumber' => $row['drawingNumber'],
                    'revisionCode' => $row['revisionCode'],
                    'targetPath' => $row['targetPath'],
                    'readAt' => null,
                    'occurredAt' => $row['occurredAt'],
                ];
            }
        }

        $items = [...$items, ...$this->teamChat($user, $projects), ...$this->accessEnded($accountId, $projects), ...$this->blockerHelp($accountId, $projects),
            ...$this->siteStore($accountId, $projects),
            // Spec 364: the contractor company's own material requests and chosen offers, for the people of that company only.
            ...$this->materialRequests->forAccount($accountId, $projects, $since), ...$this->priceRequests->forAccount($accountId, $projects, $since),
            ...$this->purchaseOrders->forAccount($accountId, $projects, $since), ...$this->purchaseDeliveries->forAccount($accountId, $projects, $since)];
        // Specs 367, 375 and 376: a contractor's own machine papers that are running out, its bookings, breakdowns and services. Spec 368: papers that
        // end soon and correction requests in the person's own company. Spec 371: days to close, absences to explain, corrections.
        // Spec 370: what waits in the company's own books.
        $account = $this->authority->activeCustomerAccountForId($accountId);
        if ($account !== null) {
            $items = [...$items, ...$this->equipment->bellItems($account), ...$this->equipmentBookings->bellItems($account),
                ...$this->equipmentCare->bellItems($account),
                ...$this->peopleReminders->bellItems($account), ...$this->attendance->bellItems($account),
                ...$this->workers->bellItems($account), ...$this->leave->bellItems($account),
                ...$this->overtime->bellItems($account), ...$this->loans->bellItems($account),
                ...$this->accounting->bellItems($account)];
        }

        $read = $items === [] ? collect() : DB::table('account_notification_reads')
            ->where('customer_account_id', $accountId)
            ->whereIn('item_key', array_column($items, 'key'))
            ->pluck('read_at', 'item_key');
        foreach ($items as $index => $item) {
            // A team chat item is read exactly when its chat is (its own read mark); the bell keeps no second mark.
            if ($item['kind'] !== 'team-chat-message' && $item['readAt'] === null && isset($read[$item['key']])) {
                $items[$index]['readAt'] = $read[$item['key']];
            }
        }

        return $items;
    }

    /**
     * One item per contract chat the person can open right now, about the newest message from someone else. Shown while
     * any message is unseen (with how many, owner request 16 Dec 2026), and for 7 days after the newest one once all are
     * seen. Its read state is the chat's own read mark, so the bell, the menu count and the chat page always agree.
     * The message text never leaves the chat.
     *
     * @param  array<string,string>  $projects
     * @return list<array<string,mixed>>
     */
    private function teamChat(User $user, array $projects): array
    {
        if ($projects === []) {
            return [];
        }
        $since = CarbonImmutable::now()->subDays(self::CHAT_WINDOW_DAYS);
        $items = [];
        $contracts = DB::table('contracts')->whereIn('project_id', array_keys($projects))->limit(40)->get(['id', 'project_id']);
        foreach ($contracts as $contract) {
            $summary = $this->chat->bellSummary($user, (string) $contract->id);
            $latest = $summary['latest'] ?? null;
            if ($summary === null || $latest === null) {
                continue;
            }
            $unread = $summary['unread'];
            if ($unread === 0 && CarbonImmutable::parse($latest['postedAt'])->lessThan($since)) {
                continue;
            }
            $projectId = (string) $contract->project_id;
            $items[] = [
                'id' => $latest['id'],
                'key' => 'chat:'.$contract->id,
                'kind' => 'team-chat-message',
                'code' => 'team-chat-new',
                'projectId' => $projectId,
                'projectLabel' => $projects[$projectId],
                'targetPath' => '/dashboard/projects/'.rawurlencode($projectId).'/contracts/'.rawurlencode((string) $contract->id).'/chat',
                'unreadMessages' => $unread,
                'readAt' => $unread > 0 ? null : $latest['postedAt'],
                'occurredAt' => $latest['postedAt'],
                'contractId' => (string) $contract->id,
                'chatPostedAt' => $latest['postedAt'],
            ];
        }

        return $items;
    }

    /**
     * People whose project access ended in the last 30 days, for the person who lost it, for everyone in their company,
     * and for the project owner's company (the owner sees every company's recorded actions; owner decision 2026-12-06).
     *
     * @param  array<string,string>  $projects
     * @return list<array<string,mixed>>
     */
    private function accessEnded(string $accountId, array $projects): array
    {
        $since = now()->subDays(self::ADDED_WINDOW_DAYS);
        $companyId = DB::table('customer_accounts')->where('id', $accountId)->value('company_id');
        $rows = DB::table('scoped_access_grants as grants')
            ->join('projects', 'projects.id', '=', 'grants.scope_project_id')
            ->join('customer_accounts as people', 'people.id', '=', 'grants.customer_account_id')
            ->where('grants.status', 'revoked')
            ->whereNotNull('grants.scope_project_id')
            ->where('grants.revoked_at', '>=', $since)
            ->where(function ($scope) use ($accountId, $companyId, $projects): void {
                $scope->where('grants.customer_account_id', $accountId);
                if ($projects !== []) {
                    $scope->orWhere(function ($others) use ($accountId, $companyId, $projects): void {
                        $others->whereIn('grants.scope_project_id', array_keys($projects))
                            ->where('grants.customer_account_id', '!=', $accountId)
                            ->where(fn ($who) => $who->where('grants.company_id', $companyId)->orWhere('projects.owner_company_id', $companyId));
                    });
                }
            })
            ->orderByDesc('grants.revoked_at')
            ->limit(self::LIMIT_PER_KIND)
            ->get(['grants.id', 'grants.role_id', 'grants.revoked_at', 'grants.customer_account_id', 'projects.id as project_id', 'projects.label', 'people.label as person']);

        $items = [];
        foreach ($rows as $row) {
            $own = (string) $row->customer_account_id === $accountId;
            $items[] = [
                'id' => (string) $row->id,
                'key' => 'revoked:'.$row->id,
                'kind' => $own ? 'access-ended' : 'team-member-left',
                'code' => $own ? 'access-ended' : 'team-member-left',
                'projectId' => (string) $row->project_id,
                'projectLabel' => (string) $row->label,
                'roleLabel' => Str::headline((string) $row->role_id),
                'personLabel' => $own ? null : (string) $row->person,
                // A person who lost access can no longer open the project, so their link goes to the project list.
                'targetPath' => $own ? '/dashboard/projects' : '/dashboard/projects/'.rawurlencode((string) $row->project_id),
                'readAt' => null,
                'occurredAt' => $row->revoked_at,
            ];
        }

        return $items;
    }

    /**
     * Marks one bell item read. A team chat item moves the chat's own read mark up to its newest message, the same as
     * opening the chat, so the menu count clears too.
     *
     * @param  array<string,mixed>  $item
     */
    private function markItemRead(string $accountId, array $item): bool
    {
        if ($item['kind'] === 'team-chat-message') {
            $this->chatReadMarks->markSeenUpTo((string) $item['contractId'], $accountId, $item['chatPostedAt']);

            return true;
        }

        return $this->markKeyRead($accountId, (string) $item['key']);
    }

    private function markKeyRead(string $accountId, string $key): bool
    {
        $now = now();

        return DB::table('account_notification_reads')->insertOrIgnore([
            'id' => (string) Str::uuid(),
            'customer_account_id' => $accountId,
            'item_key' => $key,
            'read_at' => $now,
            'created_at' => $now,
            'updated_at' => $now,
        ]) > 0;
    }

    /** @return array<string,string> project id => label */
    private function projectLabels(string $accountId): array
    {
        $now = now();
        $ids = DB::table('scoped_access_grants')
            ->where('customer_account_id', $accountId)
            ->whereNotNull('scope_project_id')
            ->where('status', 'active')
            ->whereNull('revoked_at')
            ->where('effective_from', '<=', $now)
            ->where('effective_until', '>', $now)
            ->distinct()
            ->pluck('scope_project_id')
            ->merge(DB::table('project_notifications')->where('recipient_customer_account_id', $accountId)->distinct()->pluck('project_id'))
            ->map(static fn (mixed $id): string => (string) $id)
            ->unique()
            ->values()
            ->all();
        if ($ids === []) {
            return [];
        }

        $labels = [];
        foreach (DB::table('projects')->whereIn('id', $ids)->orderBy('label')->get(['id', 'label']) as $project) {
            $labels[(string) $project->id] = (string) $project->label;
        }

        return $labels;
    }

    /**
     * Owner decision 2026-12-17: someone is blocked and this person can clear it. Kept 7 days; the link is the fix
     * page worked out by the server when the request was made, and the page there checks access again.
     *
     * @param  array<string,string>  $projects
     * @return list<array<string,mixed>>
     */
    private function blockerHelp(string $accountId, array $projects): array
    {
        if ($projects === []) {
            return [];
        }
        $rows = DB::table('blocker_help_requests as b')
            ->leftJoin('customer_accounts as who', 'who.id', '=', 'b.requester_customer_account_id')
            ->where('b.recipient_customer_account_id', $accountId)
            ->whereIn('b.project_id', array_keys($projects))
            // Waiting reminders appear only from their working-hours delivery time (owner request 2026-12-17).
            ->where('b.deliver_at', '<=', now())
            ->where('b.deliver_at', '>=', now()->subDays(self::CHAT_WINDOW_DAYS))
            ->orderByDesc('b.deliver_at')
            ->limit(self::LIMIT_PER_KIND)
            ->get(['b.id', 'b.project_id', 'b.kind', 'b.subject_label', 'b.target_path', 'b.deliver_at', 'b.urgent', 'who.label as requester']);

        $items = [];
        foreach ($rows as $row) {
            $items[] = [
                'id' => (string) $row->id,
                'key' => 'blocker:'.$row->id,
                'kind' => 'blocker-help',
                'code' => (string) $row->kind,
                'projectId' => (string) $row->project_id,
                'projectLabel' => $projects[(string) $row->project_id] ?? '',
                'personLabel' => $row->requester === null ? null : (string) $row->requester,
                'drawingNumber' => (string) $row->subject_label,
                'targetPath' => (string) $row->target_path,
                'urgent' => (bool) $row->urgent,
                'readAt' => null,
                'occurredAt' => $row->deliver_at,
            ];
        }

        return $items;
    }

    /**
     * Specs 366 and 372: what waits for this person in their own company's stores; the main store has no project. The
     * store works out each time who may see it, so nobody outside the contractor company ever gets one.
     *
     * @param  array<string,string>  $projects
     * @return list<array<string,mixed>>
     */
    private function siteStore(string $accountId, array $projects): array
    {
        $items = [];
        foreach ($this->stock->bell($accountId) as $row) {
            if ($row['projectId'] === null || isset($projects[$row['projectId']])) {
                $items[] = [
                    'id' => $row['id'], 'key' => $row['key'], 'kind' => 'site-store', 'code' => $row['code'],
                    'projectId' => $row['projectId'], 'projectLabel' => $row['projectId'] === null ? $row['storeName'] : $projects[$row['projectId']],
                    'drawingNumber' => (string) $row['number'],
                    'targetPath' => '/dashboard/company/stock/'.rawurlencode($row['storeId']).'#stock-'.rawurlencode($row['id']),
                    'readAt' => null, 'occurredAt' => $row['at'],
                ];
            }
        }

        return array_slice($items, 0, self::LIMIT_PER_KIND);
    }

    /** @return list<array<string,mixed>> */
    private function addedToProject(string $accountId): array
    {
        $now = now();
        $rows = DB::table('scoped_access_grants as grants')
            ->join('projects', 'projects.id', '=', 'grants.scope_project_id')
            ->where('grants.customer_account_id', $accountId)
            ->where('grants.grantor_customer_account_id', '!=', $accountId)
            ->whereNotNull('grants.scope_project_id')
            ->where('grants.status', 'active')
            ->whereNull('grants.revoked_at')
            ->where('grants.effective_from', '<=', $now)
            ->where('grants.effective_until', '>', $now)
            ->where('grants.created_at', '>=', $now->copy()->subDays(self::ADDED_WINDOW_DAYS))
            ->orderByDesc('grants.created_at')
            ->limit(self::FEED_LIMIT)
            ->get(['grants.id', 'grants.role_id', 'grants.created_at', 'projects.id as project_id', 'projects.label']);
        if ($rows->isEmpty()) {
            return [];
        }

        $read = DB::table('account_notification_reads')
            ->where('customer_account_id', $accountId)
            ->whereIn('item_key', $rows->map(static fn (object $row): string => 'grant:'.$row->id)->all())
            ->pluck('read_at', 'item_key');

        $items = [];
        foreach ($rows as $row) {
            $items[] = [
                'id' => (string) $row->id,
                'key' => 'grant:'.$row->id,
                'kind' => 'added-to-project',
                'code' => 'project-added',
                'projectId' => (string) $row->project_id,
                'projectLabel' => (string) $row->label,
                'roleLabel' => Str::headline((string) $row->role_id),
                // Spec 366: the project's pages are closed to a storekeeper, whose work is in the store.
                'targetPath' => $row->role_id === 'contractor-storekeeper'
                    ? '/dashboard/company/stock'
                    : '/dashboard/projects/'.rawurlencode((string) $row->project_id),
                'readAt' => $read['grant:'.$row->id] ?? null,
                'occurredAt' => $row->created_at,
            ];
        }

        return $items;
    }
}
