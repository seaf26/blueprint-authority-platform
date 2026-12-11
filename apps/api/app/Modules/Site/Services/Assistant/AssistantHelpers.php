<?php

namespace App\Modules\Site\Services\Assistant;

use App\Models\User;
use App\Modules\CompanyRates\CompanyRateLibrary;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Services\Assistant\SummarisePrequalAnswers;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Spec 356: which AI helpers this person can use, for the "AI helpers" row on Home (owner decision 12 Dec 2026).
 * Nothing is listed while the AI is switched off. Each helper is offered only where its own access check says the
 * person could open it, so Home never shows a helper the person cannot use. Read-only: nothing is sent to the AI.
 */
final class AssistantHelpers
{
    /** Contracts or projects looked at per kind, so Home stays quick for people with many. */
    public const MAX_PLACES = 6;

    public const MAX_PER_HELPER = 3;

    private const SITE_ROLES = ['contractor-site-engineer', 'execution-resident-engineer', 'contractor-site-manager'];

    private const EVALUATOR_ROLE = 'owner-technical-evaluator';

    public function __construct(
        private SiteAssistantModel $model,
        private CurrentCustomerAuthority $authority,
        private DraftDailyReportWithAssistant $dailyReport,
        private DraftSiteInspectionWithAssistant $inspection,
        private DraftSiteIssueWithAssistant $issue,
        private AskYourProject $ask,
        private SummarisePrequalAnswers $prequal,
        private CompanyRateLibrary $library,
    ) {}

    /**
     * @return array{available:bool,remainingThisMonth:int,helpers:list<array{key:string,places:list<array<string,string|null>>}>}
     */
    public function forUser(User $user): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if (! $this->model->isConfigured() || $actor === null) {
            return ['available' => false, 'remainingThisMonth' => 0, 'helpers' => []];
        }
        $remaining = $this->remainingThisMonth((string) $actor->company_id);
        $now = Carbon::now();
        $grants = DB::table('scoped_access_grants')
            ->where('customer_account_id', $actor->id)->where('status', 'active')
            ->where(fn ($q) => $q->whereNull('effective_from')->orWhere('effective_from', '<=', $now))
            ->where(fn ($q) => $q->whereNull('effective_until')->orWhere('effective_until', '>', $now))
            ->get(['role_id', 'scope_kind', 'scope_company_id', 'scope_project_id', 'scope_tender_id', 'scope_contract_id']);

        $found = [];
        $add = function (string $key, array $place) use (&$found): void {
            $found[$key] ??= [];
            if (count($found[$key]) < self::MAX_PER_HELPER && ! in_array($place, $found[$key], true)) {
                $found[$key][] = $place;
            }
        };

        // Site helpers: the forms themselves decide who may write them; ask each one for each of the person's contracts.
        foreach ($this->contractsFor($grants->whereIn('role_id', self::SITE_ROLES)) as $contract) {
            $place = ['projectId' => $contract['projectId'], 'contractId' => $contract['id'], 'tenderId' => null];
            if ($this->ready($this->dailyReport->availability($user, $contract['id']))) {
                $add('daily-report', $place);
            }
            if ($this->ready($this->inspection->availability($user, $contract['id']))) {
                $add('inspection-request', $place);
            }
            if ($this->ready($this->issue->availability($user, 'rfi', $contract['id']))) {
                $add('rfi', $place);
            }
            if ($this->ready($this->issue->availability($user, 'ncr', $contract['id']))) {
                $add('ncr', $place);
            }
        }

        // Ask your project: owner and consultant managers on the project Overview, the site's own managers on Site.
        $managerGrants = $grants->whereIn('role_id', AskYourProject::MANAGER_ROLES);
        $siteContractByProject = [];
        foreach ($this->contractsFor($managerGrants->whereIn('role_id', ['execution-resident-engineer', 'contractor-site-manager'])) as $contract) {
            $siteContractByProject[$contract['projectId']] ??= $contract['id'];
        }
        foreach ($this->projectsFor($managerGrants) as $projectId) {
            $result = $this->ask->availability($user, $projectId);
            if (! $this->ready($result)) {
                continue;
            }
            $onOverview = array_intersect($result['roles'], ['owner-ceo', 'owner-project-manager', 'consultant-project-director']) !== [];
            $add('ask', [
                'projectId' => $projectId,
                'contractId' => $onOverview ? null : ($siteContractByProject[$projectId] ?? null),
                'tenderId' => null,
            ]);
        }

        // Prequalification summary: the owner's technical evaluator on each published tender they evaluate.
        foreach ($this->tendersFor($grants->where('role_id', self::EVALUATOR_ROLE), (string) $actor->company_id) as $tender) {
            if ($this->ready($this->prequal->availability($user, $tender['id']))) {
                $add('prequal-summary', ['projectId' => $tender['projectId'], 'contractId' => null, 'tenderId' => $tender['id']]);
            }
        }

        // Rate suggestions: a contractor's build-up editors, once the company's rate library has items.
        $companyTypes = $actor->company->company_types ?? [];
        if (in_array('Contractor', $companyTypes, true)) {
            $library = $this->library->items($user);
            if (($library['status'] ?? null) === 'ready' && ($library['result']['canEdit'] ?? false) === true && ($library['result']['items'] ?? []) !== []) {
                $add('boq-suggestions', ['projectId' => null, 'contractId' => null, 'tenderId' => null]);
            }
        }

        $helpers = [];
        foreach (['daily-report', 'inspection-request', 'rfi', 'ncr', 'ask', 'prequal-summary', 'boq-suggestions'] as $key) {
            if (($found[$key] ?? []) !== []) {
                $helpers[] = ['key' => $key, 'places' => $this->labelled($found[$key])];
            }
        }

        return ['available' => $remaining > 0, 'remainingThisMonth' => $remaining, 'helpers' => $helpers];
    }

    private function ready(array $result): bool
    {
        return ($result['status'] ?? null) === 'ready';
    }

    /**
     * Contracts reached by these grants: named directly, or every contract on a granted project.
     *
     * @return list<array{id:string,projectId:string}>
     */
    private function contractsFor($grants): array
    {
        $contractIds = $grants->pluck('scope_contract_id')->filter()->unique()->values()->all();
        $projectIds = $grants->whereNull('scope_contract_id')->pluck('scope_project_id')->filter()->unique()->values()->all();
        if ($contractIds === [] && $projectIds === []) {
            return [];
        }

        return DB::table('contracts')
            ->where(fn ($q) => $q->whereIn('id', $contractIds)->orWhereIn('project_id', $projectIds))
            ->orderByDesc('updated_at')->limit(self::MAX_PLACES)->get(['id', 'project_id'])
            ->map(fn (object $row): array => ['id' => (string) $row->id, 'projectId' => (string) $row->project_id])
            ->all();
    }

    /** @return list<string> */
    private function projectsFor($grants): array
    {
        $ids = $grants->pluck('scope_project_id')->filter()->all();
        $contractIds = $grants->pluck('scope_contract_id')->filter()->all();
        if ($contractIds !== []) {
            $ids = [...$ids, ...DB::table('contracts')->whereIn('id', $contractIds)->pluck('project_id')->all()];
        }
        $companyIds = $grants->where('scope_kind', 'company')->pluck('scope_company_id')->filter()->all();
        if ($companyIds !== []) {
            $ids = [...$ids, ...DB::table('projects')->whereIn('owner_company_id', $companyIds)->orderByDesc('updated_at')->limit(self::MAX_PLACES)->pluck('id')->all()];
        }

        return array_slice(array_values(array_unique(array_map('strval', $ids))), 0, self::MAX_PLACES);
    }

    /** @return list<array{id:string,projectId:string}> */
    private function tendersFor($grants, string $companyId): array
    {
        $tenderIds = $grants->pluck('scope_tender_id')->filter()->all();
        $projectIds = $grants->whereNull('scope_tender_id')->pluck('scope_project_id')->filter()->all();
        if ($tenderIds === [] && $projectIds === []) {
            return [];
        }

        return DB::table('tender_packages')->where('owner_company_id', $companyId)->where('state', 'published')
            ->where(fn ($q) => $q->whereIn('id', $tenderIds)->orWhereIn('project_id', $projectIds))
            ->orderByDesc('issued_at')->limit(self::MAX_PLACES)->get(['id', 'project_id'])
            ->map(fn (object $row): array => ['id' => (string) $row->id, 'projectId' => (string) $row->project_id])
            ->all();
    }

    /**
     * Adds the project's name, so a person on several projects can pick one.
     *
     * @param  list<array<string,string|null>>  $places
     * @return list<array<string,string|null>>
     */
    private function labelled(array $places): array
    {
        $ids = array_values(array_filter(array_map(fn (array $place) => $place['projectId'], $places)));
        $labels = $ids === [] ? [] : DB::table('projects')->whereIn('id', $ids)->pluck('label', 'id')->all();

        return array_map(fn (array $place): array => [
            ...$place,
            'projectLabel' => $place['projectId'] !== null ? (string) ($labels[$place['projectId']] ?? '') : null,
        ], $places);
    }

    private function remainingThisMonth(string $companyId): int
    {
        $limit = max(0, (int) config('services.site_assistant.monthly_drafts_per_company', 0));
        $used = DB::table('site_assistant_uses')
            ->where('company_id', $companyId)
            ->where('occurred_at', '>=', Carbon::now('UTC')->startOfMonth())
            ->count();

        return max(0, $limit - $used);
    }
}
