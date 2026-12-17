<?php

namespace App\Modules\BlockerHelp\Services;

use App\Models\User;
use Carbon\CarbonImmutable;
use App\Modules\Contracts\Services\ContractTeamChat;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Throwable;

/**
 * Owner decision 2026-12-17. For each blocker on a page: who can fix it, whether the viewer is one of them (then the
 * page shows a link to the fix), and, when the viewer pressed the blocked action, tell the people who can fix it:
 * a bell item each, at most once a day per blocker per person, and on a contract a Team Chat line naming them.
 * Owner request 2026-12-17: reminders arrive in working hours only (see WorkingHours); "urgent" sends at once, marks
 * the bell item urgent and always posts the alert in the contract's team chat group.
 */
final readonly class BlockerHelp
{
    private const MAX_ITEMS = 20;

    /** Short line for the contract chat, in the language of the person who was blocked. */
    private const CHAT_LINES = [
        'en' => 'I am blocked here and only you can clear it, {people}: {label}. Please take a look: {path}',
        'ar' => 'هذا الإجراء متوقف عندي ولا يستطيع حلّه غيركم، {people}: {label}. أرجو المراجعة: {path}',
    ];

    private const URGENT_LINES = [
        'en' => 'URGENT — I am blocked and need you now, {people}: {label}. {path}',
        'ar' => 'عاجل — العمل متوقف عندي وأحتاجكم الآن، {people}: {label}. {path}',
    ];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private BlockerCatalog $catalog,
        private ContractTeamChat $chat,
        private WorkingHours $hours,
    ) {}

    /**
     * @param  list<array{kind:string,subjectId?:?string}>  $items
     * @return array{status:'ready',items:list<array<string,mixed>>}|array{status:'inaccessible'}|array{status:'invalid'}
     */
    public function resolve(User $user, string $projectId, array $items, bool $notify, string $locale, bool $urgent = false): array
    {
        if (count($items) === 0 || count($items) > self::MAX_ITEMS) {
            return ['status' => 'invalid'];
        }
        $account = $this->authority->customerAccountFor($user);
        if ($account === null || ! Str::isUuid($projectId) || ! $this->authority->canReadProject($user, $projectId)) {
            return ['status' => 'inaccessible'];
        }

        $out = [];
        $chatByContract = [];
        foreach ($items as $item) {
            $blocker = $this->catalog->resolve($projectId, (string) ($item['kind'] ?? ''), $item['subjectId'] ?? null);
            if ($blocker === null) {
                continue;
            }
            $fixers = $this->fixers($projectId, $blocker);
            $canFix = in_array((string) $account->id, array_keys($fixers), true);
            $others = array_diff_key($fixers, [(string) $account->id => true]);

            if (($notify || $urgent) && ! $canFix && $others !== []) {
                ['told' => $fresh, 'now' => $deliveredNow] = $this->tell($projectId, $blocker, (string) $account->id, array_keys($others), $urgent);
                if ($fresh !== [] && $deliveredNow && $blocker['contractId'] !== null) {
                    $chatByContract[$blocker['contractId']][] = [
                        'label' => $blocker['label'], 'path' => $blocker['targetPath'], 'urgent' => $urgent,
                        'people' => array_values(array_intersect_key($others, array_flip($fresh))),
                    ];
                }
            }
            $state = $canFix ? null : $this->state($blocker['key']);

            $out[] = [
                'kind' => $blocker['kind'],
                // The page matches answers by what it asked for (it may have sent a drawing id for a revision).
                'key' => $blocker['kind'].':'.(($item['subjectId'] ?? null) ?: $projectId),
                'canFix' => $canFix,
                'targetPath' => $canFix ? $blocker['targetPath'] : null,
                'fixers' => array_values($others),
                'toldAt' => $state['toldAt'] ?? null,
                'scheduledFor' => $state['scheduledFor'] ?? null,
                'urgent' => $state['urgent'] ?? false,
                'canUrgent' => ! $canFix && $others !== [] && ! ($state['urgent'] ?? false),
            ];
        }

        foreach ($chatByContract as $contractId => $lines) {
            $this->postChat($user, $contractId, $lines, $locale);
        }

        return ['status' => 'ready', 'items' => $out];
    }

    /**
     * People who can fix the blocker: the exact people on the record first, then holders of the fixing roles on this
     * project (by project, its contracts or its tenders). Only active accounts.
     *
     * @return array<string,string> account id => label
     */
    private function fixers(string $projectId, array $blocker): array
    {
        $now = Carbon::now();
        $contractIds = DB::table('contracts')->where('project_id', $projectId)->pluck('id')->all();
        $tenderIds = DB::table('tender_packages')->where('project_id', $projectId)->pluck('id')->all();
        $ownerCompany = DB::table('projects')->where('id', $projectId)->value('owner_company_id');

        $holders = DB::table('scoped_access_grants')
            ->whereIn('role_id', $blocker['roles'])
            ->where('status', 'active')->whereNull('revoked_at')
            ->where('effective_from', '<=', $now)->where('effective_until', '>', $now)
            ->where(function ($scope) use ($projectId, $contractIds, $tenderIds, $ownerCompany): void {
                $scope->where('scope_project_id', $projectId)
                    ->orWhereIn('scope_contract_id', $contractIds === [] ? ['00000000-0000-0000-0000-000000000000'] : $contractIds)
                    ->orWhereIn('scope_tender_id', $tenderIds === [] ? ['00000000-0000-0000-0000-000000000000'] : $tenderIds)
                    ->orWhere(fn ($company) => $company->whereNull('scope_project_id')->whereNull('scope_contract_id')
                        ->whereNull('scope_tender_id')->where('company_id', $ownerCompany));
            })
            ->pluck('customer_account_id')->map(static fn ($id): string => (string) $id)->all();

        // Named people come first and stay only while they still hold a grant on this project.
        $onProject = DB::table('scoped_access_grants')->whereIn('customer_account_id', $blocker['people'] === [] ? ['00000000-0000-0000-0000-000000000000'] : $blocker['people'])
            ->where('status', 'active')->whereNull('revoked_at')->where('effective_until', '>', $now)
            ->where(fn ($scope) => $scope->where('scope_project_id', $projectId)->orWhereIn('scope_contract_id', $contractIds === [] ? ['00000000-0000-0000-0000-000000000000'] : $contractIds))
            ->pluck('customer_account_id')->map(static fn ($id): string => (string) $id)->all();
        $ids = array_values(array_unique([...array_values(array_intersect($blocker['people'], $onProject)), ...$holders]));
        if ($ids === []) {
            return [];
        }
        $labels = DB::table('customer_accounts')->whereIn('id', $ids)->where('status', 'active')->pluck('label', 'id');
        $result = [];
        foreach ($ids as $id) {
            if (isset($labels[$id])) {
                $result[$id] = (string) $labels[$id];
            }
            if (count($result) === 5) {
                break;
            }
        }

        return $result;
    }

    /**
     * Writes today's reminder for each person not yet told today about this blocker. In working hours it is delivered
     * now; otherwise it waits for the next working morning. Urgent: delivered now, and an earlier waiting or ordinary
     * reminder of today is turned urgent.
     *
     * @param  list<string>  $recipients
     * @return array{told:list<string>,now:bool}
     */
    private function tell(string $projectId, array $blocker, string $requesterId, array $recipients, bool $urgent): array
    {
        $nowUtc = CarbonImmutable::now('UTC');
        $deliverAt = $urgent ? $nowUtc : $this->hours->nextDelivery($projectId, $nowUtc);
        $deliveredNow = $deliverAt->lessThanOrEqualTo($nowUtc);
        $today = $nowUtc->setTimezone($this->hours->timezone($projectId))->toDateString();
        $told = [];
        foreach ($recipients as $recipient) {
            $inserted = DB::table('blocker_help_requests')->insertOrIgnore([
                'id' => (string) Str::uuid(),
                'project_id' => $projectId,
                'contract_id' => $blocker['contractId'],
                'blocker_key' => $blocker['key'],
                'kind' => $blocker['kind'],
                'subject_label' => Str::limit($blocker['label'], 150, ''),
                'target_path' => $blocker['targetPath'],
                'requester_customer_account_id' => $requesterId,
                'recipient_customer_account_id' => $recipient,
                'sent_on' => $today,
                'deliver_at' => $deliverAt,
                'urgent' => $urgent,
                'chat_pending' => ! $deliveredNow && $blocker['contractId'] !== null,
                'created_at' => $nowUtc,
                'updated_at' => $nowUtc,
            ]);
            if ($inserted === 0 && $urgent) {
                $inserted = DB::table('blocker_help_requests')->where('blocker_key', $blocker['key'])
                    ->where('recipient_customer_account_id', $recipient)->where('sent_on', $today)->where('urgent', false)
                    ->update(['urgent' => true, 'deliver_at' => $nowUtc, 'chat_pending' => false,
                        'requester_customer_account_id' => $requesterId, 'updated_at' => $nowUtc]);
            }
            if ($inserted > 0) {
                $told[] = $recipient;
            }
        }

        return ['told' => $told, 'now' => $deliveredNow];
    }

    /** @return array{toldAt:?string,scheduledFor:?string,urgent:bool} */
    private function state(string $key): array
    {
        $rows = DB::table('blocker_help_requests')->where('blocker_key', $key)
            ->where('created_at', '>=', CarbonImmutable::now('UTC')->subHours(24))
            ->get(['deliver_at', 'urgent']);
        $now = CarbonImmutable::now('UTC');
        $delivered = $rows->filter(fn ($row) => CarbonImmutable::parse($row->deliver_at)->lessThanOrEqualTo($now));
        $waiting = $rows->filter(fn ($row) => CarbonImmutable::parse($row->deliver_at)->greaterThan($now));

        return [
            'toldAt' => $delivered->isEmpty() ? null : CarbonImmutable::parse($delivered->min('deliver_at'))->toIso8601ZuluString(),
            'scheduledFor' => $waiting->isEmpty() || $delivered->isNotEmpty() ? null : CarbonImmutable::parse($waiting->min('deliver_at'))->toIso8601ZuluString(),
            'urgent' => $rows->contains(fn ($row) => (bool) $row->urgent),
        ];
    }

    /**
     * Scheduled every 15 minutes: chat lines that waited for working hours are posted now, as the person who was
     * blocked (the chat refuses anyone no longer on the contract's team).
     */
    public function deliverDueChat(): int
    {
        $due = DB::table('blocker_help_requests as b')
            ->join('customer_accounts as who', 'who.id', '=', 'b.recipient_customer_account_id')
            ->where('b.chat_pending', true)->where('b.deliver_at', '<=', CarbonImmutable::now('UTC'))
            ->orderBy('b.deliver_at')->limit(200)
            ->get(['b.id', 'b.contract_id', 'b.requester_customer_account_id', 'b.subject_label', 'b.target_path', 'b.blocker_key', 'who.label']);
        $groups = [];
        foreach ($due as $row) {
            $group = $row->contract_id.'|'.$row->requester_customer_account_id;
            $groups[$group]['ids'][] = $row->id;
            $groups[$group]['contract'] = (string) $row->contract_id;
            $groups[$group]['requester'] = (string) $row->requester_customer_account_id;
            $groups[$group]['lines'][$row->blocker_key]['label'] = (string) $row->subject_label;
            $groups[$group]['lines'][$row->blocker_key]['path'] = (string) $row->target_path;
            $groups[$group]['lines'][$row->blocker_key]['urgent'] = false;
            $groups[$group]['lines'][$row->blocker_key]['people'][] = (string) $row->label;
        }
        $posted = 0;
        foreach ($groups as $group) {
            $userId = DB::table('customer_account_login_identities')->where('customer_account_id', $group['requester'])->value('user_id');
            $user = $userId === null ? null : User::query()->find($userId);
            if ($user instanceof User) {
                $this->postChat($user, $group['contract'], array_values($group['lines']), 'en');
                $posted++;
            }
            DB::table('blocker_help_requests')->whereIn('id', $group['ids'])->update(['chat_pending' => false, 'updated_at' => now()]);
        }

        return $posted;
    }

    /** @param list<array{label:string,path:string,people:list<string>,urgent?:bool}> $lines */
    private function postChat(User $user, string $contractId, array $lines, string $locale): void
    {
        $language = $locale === 'ar' ? 'ar' : 'en';
        $body = implode("\n", array_map(static fn (array $line): string => strtr(
            ($line['urgent'] ?? false) ? self::URGENT_LINES[$language] : self::CHAT_LINES[$language],
            ['{people}' => implode(', ', array_unique($line['people'])), '{label}' => $line['label'], '{path}' => $line['path']],
        ), $lines));
        try {
            // Posted as the blocked person; the chat itself refuses anyone who is not on the contract's team.
            $this->chat->post($user, $contractId, (string) Str::uuid(), ['body' => Str::limit($body, 3900, '')]);
        } catch (Throwable $error) {
            Log::warning('blocker-help chat post failed', ['contract' => $contractId, 'error' => $error->getMessage()]);
        }
    }
}
