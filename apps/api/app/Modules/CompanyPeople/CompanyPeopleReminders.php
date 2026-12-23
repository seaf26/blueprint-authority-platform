<?php

namespace App\Modules\CompanyPeople;

use App\Modules\IdentityAccess\Models\CustomerAccount;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Bell lines about people's papers (spec 368), worked out from the records each time, so a renewed or removed paper
 * stops being mentioned at once. One line per paper; it becomes unread again at each step (60, 30 and 7 days, ended).
 * HR and the person read which paper it is. The Site Manager reads only that a safety paper of a named person has ended.
 */
final readonly class CompanyPeopleReminders
{
    private const STEPS = [7, 30, PersonPapers::SOON_DAYS];

    /** An ended paper stays in the bell this long; the People page keeps showing it after that. */
    private const ENDED_DAYS = 30;

    private const LIMIT = 15;

    public function __construct(private CompanyPeopleAccess $access) {}

    /** @return list<array<string,mixed>> */
    public function bellItems(CustomerAccount $account): array
    {
        $accountId = (string) $account->id;
        $companyId = (string) $account->company_id;
        if (! DB::table('company_hr_settings')->where('company_id', $companyId)->where('enabled', true)->exists()) {
            return [];
        }
        $isHr = $this->access->isHrOfficer($accountId, $companyId);
        $sites = $this->access->siteManagerProjects($accountId, $companyId);
        $today = $this->access->today();
        $papers = DB::table('company_person_papers as paper')->join('company_people as person', 'person.id', '=', 'paper.person_id')
            ->where('paper.company_id', $companyId)->where('paper.state', 'current')
            ->where('paper.valid_until', '<=', $today->addDays(PersonPapers::SOON_DAYS)->toDateString())
            ->where('paper.valid_until', '>=', $today->subDays(self::ENDED_DAYS)->toDateString())
            ->where(fn (Builder $here) => $here->whereNull('person.left_on')->orWhere('person.left_on', '>=', $today->toDateString()))
            ->when(! $isHr, fn (Builder $query) => $query->where(fn (Builder $mine) => $mine->where('person.customer_account_id', $accountId)
                ->orWhere(fn (Builder $site) => $site->whereIn('person.project_id', $sites)->where('paper.is_safety', true)->where('paper.valid_until', '<', $today->toDateString()))))
            ->orderBy('paper.valid_until')->limit(self::LIMIT)
            ->get(['paper.id', 'paper.kind', 'paper.title', 'paper.valid_until', 'paper.created_at', 'paper.updated_at', 'person.id as person_id', 'person.name_ar', 'person.name_en', 'person.customer_account_id']);

        $items = [];
        foreach ($papers as $paper) {
            $step = $this->step((string) $paper->valid_until, $today);
            $isMe = $paper->customer_account_id === $accountId;
            $isSiteOnly = ! $isHr && ! $isMe;
            $items[] = [
                ...$this->line((string) $paper->id, 'person-paper:'.$paper->id.':'.$step['name'], 'person-paper',
                    $isSiteOnly ? 'person-safety-ended' : ($isMe ? 'my-paper-' : 'person-paper-').($step['name'] === 'ended' ? 'ended' : 'ending'),
                    $isSiteOnly ? '/dashboard/company/people' : '/dashboard/company/people/'.$paper->person_id,
                    max($step['since'], CarbonImmutable::parse($paper->created_at))->toDateTimeString()),
                'personLabel' => $paper->name_en ?? $paper->name_ar, 'personLabelAr' => $paper->name_ar ?? $paper->name_en,
                ...($isSiteOnly ? [] : ['paperKind' => $paper->kind, 'paperTitle' => $paper->title, 'validUntil' => $paper->valid_until]),
            ];
        }

        return [...$items, ...$this->corrections($accountId, $companyId, $isHr)];
    }

    /** @return list<array<string,mixed>> */
    private function corrections(string $accountId, string $companyId, bool $isHr): array
    {
        $rows = DB::table('company_person_corrections as correction')->join('company_people as person', 'person.id', '=', 'correction.person_id')
            ->where('correction.company_id', $companyId)
            ->where(function (Builder $query) use ($accountId, $isHr): void {
                $query->where(fn (Builder $mine) => $mine->where('person.customer_account_id', $accountId)
                    ->whereIn('correction.state', ['done', 'refused'])->where('correction.decided_at', '>=', now()->subDays(self::ENDED_DAYS)));
                if ($isHr) {
                    $query->orWhere('correction.state', 'open');
                }
            })
            ->orderByDesc('correction.updated_at')->limit(self::LIMIT)
            ->get(['correction.id', 'correction.state', 'correction.updated_at', 'person.id as person_id', 'person.name_ar', 'person.name_en']);

        return $rows->map(fn (object $row): array => [
            ...$this->line((string) $row->id, 'person-correction:'.$row->id.':'.$row->state, 'person-correction',
                ['open' => 'correction-asked', 'done' => 'correction-done', 'refused' => 'correction-refused'][$row->state],
                '/dashboard/company/people/'.$row->person_id, (string) $row->updated_at),
            'personLabel' => $row->name_en ?? $row->name_ar, 'personLabelAr' => $row->name_ar ?? $row->name_en,
        ])->values()->all();
    }

    /** @return array{name:string,since:CarbonImmutable} */
    private function step(string $validUntil, CarbonImmutable $today): array
    {
        $end = CarbonImmutable::parse($validUntil, CompanyPeopleAccess::TIME_ZONE)->startOfDay();
        if ($end->lessThan($today)) {
            return ['name' => 'ended', 'since' => $end->addDay()->utc()];
        }
        foreach (self::STEPS as $days) {
            if ($end->subDays($days)->lessThanOrEqualTo($today)) {
                return ['name' => (string) $days, 'since' => $end->subDays($days)->utc()];
            }
        }

        return ['name' => (string) PersonPapers::SOON_DAYS, 'since' => $end->subDays(PersonPapers::SOON_DAYS)->utc()];
    }

    /** @return array<string,mixed> a company line: it belongs to no project */
    private function line(string $id, string $key, string $kind, string $code, string $targetPath, string $occurredAt): array
    {
        return [
            'id' => $id, 'key' => $key, 'kind' => $kind, 'code' => $code, 'projectId' => null, 'projectLabel' => '',
            'targetPath' => $targetPath, 'readAt' => null, 'occurredAt' => $occurredAt,
        ];
    }
}
