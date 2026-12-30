<?php

namespace App\Modules\CompanyLeave;

use App\Modules\CompanyPeople\CompanyPeopleAccess;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use Illuminate\Support\Facades\DB;

/**
 * Bell lines about leave (spec 377), worked out from the records each time, so an answered request stops being mentioned
 * at once. No line holds a type or a reason. Whoever covers reads whose tasks they cover, not that it is leave.
 */
final readonly class LeaveReminders
{
    /** An answer stays in the person's bell this long. */
    private const ANSWER_DAYS = 14;

    private const LIMIT = 15;

    public function __construct(private LeaveAccess $access, private LeaveRequests $requests, private CompanyPeopleAccess $people) {}

    /** @return list<array<string,mixed>> */
    public function bellItems(CustomerAccount $account): array
    {
        $accountId = (string) $account->id;
        $companyId = (string) $account->company_id;
        if (! DB::table('company_hr_settings')->where('company_id', $companyId)->where('enabled', true)->exists()) {
            return [];
        }
        $personId = DB::table('company_people')->where('company_id', $companyId)->where('customer_account_id', $accountId)->value('id');
        $viewer = $this->access->viewerFor($accountId, $companyId, $personId === null ? null : (string) $personId, $this->people->isHrOfficer($accountId, $companyId));

        return [...$this->toAnswer($viewer), ...($viewer['isDirector'] ? $this->types($viewer) : []), ...($viewer['personId'] === null ? [] : $this->mine($viewer)), ...$this->cancelled($viewer)];
    }

    /**
     * @param  array{accountId:string,companyId:string,personId:?string,isHr:bool,isDirector:bool}  $viewer
     * @return list<array<string,mixed>>
     */
    private function toAnswer(array $viewer): array
    {
        $items = [];
        foreach ($this->requests->rows($viewer['companyId'])->whereIn('request.state', ['waiting', 'agreed'])->orderBy('request.created_at')->limit(200)->get() as $row) {
            $person = LeaveRequests::personOf($row);
            $isWaiting = $row->state === 'waiting';
            if (count($items) < self::LIMIT && ($isWaiting ? in_array($viewer['accountId'], $this->access->managers($person, $row->entered_by_account_id), true) : $this->access->mayHandle($viewer, $person))) {
                $items[] = $this->line($row, $isWaiting ? 'leave-to-agree' : 'leave-to-confirm', (string) ($isWaiting ? $row->created_at : $row->agreed_at));
            }
        }

        return $items;
    }

    /**
     * What was answered to the person, and whose tasks they cover.
     *
     * @param  array{accountId:string,companyId:string,personId:?string}  $viewer
     * @return list<array<string,mixed>>
     */
    private function mine(array $viewer): array
    {
        $since = now()->subDays(self::ANSWER_DAYS);
        $answers = $this->requests->rows($viewer['companyId'])->where('request.person_id', $viewer['personId'])->whereIn('request.state', ['approved', 'refused', 'cancelled'])
            ->where('request.updated_at', '>=', $since)->orderByDesc('request.updated_at')->limit(self::LIMIT)->get()
            ->map(fn (object $row): array => $this->line($row, match (true) {
                $row->state !== 'approved' => 'leave-'.$row->state,
                $row->last_day !== $row->asked_last_day => 'leave-shorter',
                default => 'leave-approved',
            }, (string) ($row->state === 'approved' ? $row->confirmed_at : $row->closed_at)));
        $covers = $this->requests->rows($viewer['companyId'])->where('request.cover_person_id', $viewer['personId'])->where('request.state', 'approved')
            ->where('request.last_day', '>=', $this->people->today()->toDateString())->orderBy('request.first_day')->limit(self::LIMIT)->get()
            ->map(fn (object $row): array => $this->line($row, 'leave-cover', (string) $row->confirmed_at));

        return [...$answers->all(), ...$covers->all()];
    }

    /**
     * For the manager who agreed: the person will be at work after all.
     *
     * @param  array{accountId:string,companyId:string}  $viewer
     * @return list<array<string,mixed>>
     */
    private function cancelled(array $viewer): array
    {
        return $this->requests->rows($viewer['companyId'])->where('request.agreed_by_account_id', $viewer['accountId'])->whereIn('request.state', ['withdrawn', 'cancelled'])
            ->where('request.closed_by_account_id', '!=', $viewer['accountId'])->where('request.closed_at', '>=', now()->subDays(self::ANSWER_DAYS))->orderByDesc('request.closed_at')->limit(self::LIMIT)->get()
            ->map(fn (object $row): array => $this->line($row, 'leave-called-off', (string) $row->closed_at))->values()->all();
    }

    /**
     * One line, whatever the number of types that wait.
     *
     * @param  array{accountId:string,companyId:string}  $viewer
     * @return list<array<string,mixed>>
     */
    private function types(array $viewer): array
    {
        $entry = DB::table('company_leave_type_versions')->where('company_id', $viewer['companyId'])->where('state', 'waiting')->where('entered_by_account_id', '!=', $viewer['accountId'])
            ->orderByDesc('created_at')->orderByDesc('id')->first(['id', 'created_at']);

        return $entry === null ? [] : [[
            ...$this->item((string) $entry->id, 'leave-type:'.$entry->id, 'leave-type-waiting', (string) $entry->created_at), 'targetPath' => '/dashboard/company/leave/types',
        ]];
    }

    /** @return array<string,mixed> */
    private function line(object $row, string $code, string $occurredAt): array
    {
        return [
            // The dates are in the key: a leave that got a new last day is unread again.
            ...$this->item((string) $row->id, $code.':'.$row->id.':'.$row->first_day.':'.$row->last_day, $code, $occurredAt),
            'targetPath' => $code === 'leave-cover' ? '/dashboard/company/leave' : '/dashboard/company/leave/requests/'.$row->id,
            'day' => (string) $row->first_day, 'untilDay' => (string) $row->last_day,
            'personLabel' => $row->person_en ?? $row->person_ar, 'personLabelAr' => $row->person_ar ?? $row->person_en,
        ];
    }

    /** @return array<string,mixed> a company line: it belongs to no project */
    private function item(string $id, string $key, string $code, string $occurredAt): array
    {
        return ['id' => $id, 'key' => $key, 'kind' => 'leave', 'code' => $code, 'projectId' => null, 'projectLabel' => '', 'readAt' => null, 'occurredAt' => $occurredAt];
    }
}
