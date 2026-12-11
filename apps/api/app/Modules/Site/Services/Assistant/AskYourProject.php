<?php

namespace App\Modules\Site\Services\Assistant;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\Contracts\Services\ContractProgrammeWorkflow;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Services\ContractStaffTasks;
use App\Modules\Site\Services\ListScopedDailyProgressReports;
use App\Modules\Site\Services\ListScopedSiteNcrs;
use App\Modules\Site\Services\ReadScopedDailyProgressReport;
use App\Modules\Site\Services\SiteRecordPapers;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/**
 * Spec 353 (AI job 4): "Ask your project". Owner decisions 11 Dec 2026: managers only; site and progress records only
 * (no money, no tender data); a box on the project Overview; the conversation is not kept.
 *
 * Read-only. Every record comes from the read the app itself uses for this person, only listed fields are passed on,
 * and the AI may only point at records it was given. It never creates, changes, approves or sends anything.
 */
final readonly class AskYourProject
{
    /** @var list<string> */
    public const MANAGER_ROLES = ['owner-ceo', 'owner-project-manager', 'consultant-project-director', 'execution-resident-engineer', 'contractor-site-manager'];

    public const MAX_QUESTION = 500;

    public const MAX_HISTORY_TURNS = 8;

    public const MAX_ANSWER = 2500;

    public const MAX_SOURCES = 8;

    /** Rough size limit of the records handed to the AI, so a question stays a few cents. */
    public const MAX_FACTS_CHARS = 45000;

    private const MAX_NCR_PAGES = 5;

    public function __construct(
        private SiteAssistantModel $model,
        private CurrentCustomerAuthority $authority,
        private SiteContractSourceReader $contracts,
        private ListScopedSiteNcrs $ncrs,
        private SiteRecordPapers $papers,
        private ListScopedDailyProgressReports $dailyReports,
        private ReadScopedDailyProgressReport $dailyReport,
        private ContractStaffTasks $tasks,
        private ContractProgrammeWorkflow $programme,
    ) {}

    /** @return array{status:'ready'|'inaccessible',available:bool,remainingThisMonth:int,roles:list<string>} */
    public function availability(User $user, string $projectId): array
    {
        $context = $this->context($user, $projectId);
        if ($context === null) {
            return ['status' => 'inaccessible', 'available' => false, 'remainingThisMonth' => 0, 'roles' => []];
        }
        $remaining = $this->remainingThisMonth($context['companyId']);

        return [
            'status' => 'ready',
            'available' => $this->model->isConfigured() && $remaining > 0,
            'remainingThisMonth' => $this->model->isConfigured() ? $remaining : 0,
            // Which manager roles the person holds here: the Site page shows the box only to its own managers.
            'roles' => $context['roles'],
        ];
    }

    /**
     * @param  list<array{role:'person'|'assistant',text:string}>  $history
     * @return array{status:string,answer?:string,sources?:list<array<string,mixed>>,remainingThisMonth?:int}
     */
    public function ask(User $user, string $projectId, string $question, array $history, string $locale): array
    {
        if (! $this->model->isConfigured()) {
            return ['status' => 'unavailable'];
        }
        $context = $this->context($user, $projectId);
        if ($context === null) {
            return ['status' => 'inaccessible'];
        }
        if ($this->remainingThisMonth($context['companyId']) <= 0) {
            return ['status' => 'limit-reached'];
        }

        [$facts, $index] = $this->facts($user, $context);
        $messages = [];
        foreach (array_slice($history, -self::MAX_HISTORY_TURNS) as $turn) {
            $messages[] = ['role' => $turn['role'] === 'assistant' ? 'assistant' : 'user', 'content' => $turn['text']];
        }
        $messages[] = ['role' => 'user', 'content' => $question];
        // The API wants the conversation to start with the person.
        while ($messages !== [] && $messages[0]['role'] !== 'user') {
            array_shift($messages);
        }

        try {
            $result = $this->model->complete(self::systemPrompt($facts, $context['today'], $locale), $messages, self::schema());
        } catch (SiteAssistantUnavailable) {
            $this->recordUse($context, 'failed', 0, 0, 0);

            return ['status' => 'model-failed'];
        }
        $this->recordUse($context, $result['outcome'], $result['inputTokens'], $result['outputTokens'], $result['cacheReadTokens']);
        $remaining = $this->remainingThisMonth($context['companyId']);
        $answer = is_string($result['output']['answer'] ?? null) ? trim($result['output']['answer']) : '';
        if ($result['outcome'] === 'refused' || $answer === '') {
            return ['status' => 'declined', 'remainingThisMonth' => $remaining];
        }

        [$answer, $sources] = self::cite($answer, is_array($result['output']['sources'] ?? null) ? $result['output']['sources'] : [], $index);

        return [
            'status' => 'ready',
            'answer' => Str::limit($answer, self::MAX_ANSWER, '…'),
            'sources' => $sources,
            'remainingThisMonth' => $remaining,
        ];
    }

    /**
     * Turns the AI's "[IR-5]" markers into "[1]", "[2]"… numbered in the order of the returned sources. Only records the
     * AI was actually given can be pointed at (the app builds the links); unknown or surplus markers are removed.
     *
     * @param  list<mixed>  $listed  the keys the AI gave in "sources"
     * @param  array<string,array<string,mixed>>  $index
     * @return array{string,list<array<string,mixed>>}
     */
    public static function cite(string $answer, array $listed, array $index): array
    {
        $order = [];
        preg_match_all('/\[([A-Za-z]+-[A-Za-z0-9-]+)\]/', $answer, $found);
        foreach ([...$found[1], ...$listed] as $key) {
            if (is_string($key) && isset($index[$key]) && ! in_array($key, $order, true) && count($order) < self::MAX_SOURCES) {
                $order[] = $key;
            }
        }
        $cited = preg_replace_callback('/\s?\[([A-Za-z]+-[A-Za-z0-9-]+)\]/', static function (array $match) use ($order): string {
            $place = array_search($match[1], $order, true);

            return $place === false ? '' : ' ['.($place + 1).']';
        }, $answer) ?? $answer;
        // Two markers side by side read as one group: "[1] [2]" becomes "[1][2]".
        $cited = trim((string) preg_replace('/\] \[(?=\d)/', '][', $cited));

        return [$cited, array_map(static fn (string $key): array => $index[$key], $order)];
    }

    /** @return array<string,mixed> */
    public static function schema(): array
    {
        return [
            'type' => 'object',
            'additionalProperties' => false,
            'required' => ['answer', 'sources'],
            'properties' => [
                'answer' => ['type' => 'string', 'description' => 'The short answer, plain text, in the language of the question.'],
                'sources' => ['type' => 'array', 'items' => ['type' => 'string'], 'description' => 'Keys of the records the answer is based on, such as "NCR-2".'],
            ],
        ];
    }

    public static function systemPrompt(string $facts, string $today, string $locale): string
    {
        $language = $locale === 'ar' ? 'Arabic' : 'English';

        return <<<PROMPT
            You answer questions about one construction project in Egypt for a manager, using ONLY the project records below.
            Today is {$today} (project time). The page is in {$language}; answer in the language of the question. Arabic
            questions are often in Egyptian dialect: always answer them in clear Modern Standard Arabic, with Arabic-Indic
            digits, keeping place names and codes as written.

            Rules:
            - Use only these records. If they do not hold the answer, say so plainly and say which page of the app to check.
              Never guess, never invent records, numbers, dates or names.
            - You are read-only: you cannot create, change, approve, close, send or assign anything. If asked to, say the
              person must do it in the app themselves.
            - Never talk about money, prices, costs, payments, variations, bids or tenders: say that this assistant does not
              cover money yet.
            - Be short: a sentence or two, or a short list of up to 8 lines starting with "- ". Plain text, no headings, no
              tables, no markdown bold. In the answer, name records the way people on site do: inspections and RFIs by
              their number (IR-5, RFI-001), NCRs, meetings and reports by location, subject or date. Keys such as "NCR-1"
              or "MTG-1" never appear as words in the answer; they appear only as citation markers.
            - Cite: right after each sentence or list line that rests on a record, put that record's key in square
              brackets, like "… waiting for the consultant's result [IR-5]." or "[NCR-1][MTG-2]" for two. Only keys from
              the records below; the app turns them into numbered links.
            - In "sources" give the keys (like "NCR-2", "IR-14", "RFI-1", "MTG-3", "DR-5", "TASK-7", "PRG-1") of the
              records your answer rests on, most important first, at most 8. Empty when none.
            - Each record already says whether it is late ("late": true); rely on that and never work lateness out from
              dates yourself. NCR "deadline" is the contractor's corrective-action deadline; inspection "resultDue" is when
              the consultant's result is due. Times are project time.
            - Write the answer once, cleanly: never correct yourself inside an answer. If an earlier answer in this chat
              was wrong, say so in one short sentence and give the right answer.

            The project records the person can see (JSON):
            {$facts}
            PROMPT;
    }

    /**
     * The records, keyed for the AI, and the index the answer's sources are checked against.
     *
     * @param  array{accountId:string,companyId:string,projectId:string,contractIds:list<string>,today:string,timeZone:string,ownerCompanyId:string}  $context
     * @return array{string,array<string,array{kind:string,id:string,contractId:string,label:string,open:bool}>}
     */
    private function facts(User $user, array $context): array
    {
        $index = [];
        $contracts = [];
        $n = ['NCR' => 0, 'IR' => 0, 'RFI' => 0, 'MTG' => 0, 'DR' => 0, 'TASK' => 0, 'PRG' => 0];
        $several = count($context['contractIds']) > 1;
        $ownerSide = $context['companyId'] === $context['ownerCompanyId'];
        $add = function (string $prefix, string $kind, string $id, string $contractId, string $label, bool $open = true, ?string $key = null) use (&$index, &$n): string {
            // Inspection numbers are per contract: a repeat (or no number) gets its own running key.
            if ($key === null || isset($index[$key])) {
                $key = $prefix === 'IR' ? 'IR-x'.(++$n['IR']) : $prefix.'-'.(++$n[$prefix]);
            }
            $index[$key] = ['kind' => $kind, 'id' => $id, 'contractId' => $contractId, 'label' => Str::limit($label, 120, '…'), 'open' => $open];

            return $key;
        };

        foreach ($context['contractIds'] as $position => $contractId) {
            $entry = ['contract' => 'Contract '.($position + 1)];
            try {
                $contract = $this->contracts->contractForSite($contractId);
                $entry['contractor'] = (string) (DB::table('companies')->where('id', $contract?->awardedCompanyId)->value('label') ?? '');

                $ncrs = [];
                $cursor = null;
                $page = 0;
                do {
                    $list = $this->ncrs->execute($user, $contractId, $cursor);
                    if ($list['status'] !== 'ready') {
                        break;
                    }
                    foreach ($list['items'] ?? [] as $item) {
                        $ncrs[] = $item;
                    }
                    $cursor = $list['nextCursor'] ?? null;
                } while ($cursor !== null && ++$page < self::MAX_NCR_PAGES);
                // Open ones first, then the newest.
                usort($ncrs, static fn (array $a, array $b): int => [($a['state'] ?? '') !== 'open', $b['issuedAt'] ?? ''] <=> [($b['state'] ?? '') !== 'open', $a['issuedAt'] ?? '']);
                $entry['ncrs'] = array_map(fn (array $item): array => [
                    'key' => $add('NCR', 'ncr', (string) $item['ref']['recordId'], $contractId, trim(($item['location'] ?? '').' · '.($item['discipline'] ?? ''), ' ·')),
                    'state' => $item['state'] ?? null, 'severity' => $item['severity'] ?? null, 'discipline' => $item['discipline'] ?? null,
                    'location' => self::text($item['location'] ?? null, 160), 'description' => self::text($item['description'] ?? null, 300),
                    'correctiveAction' => self::text($item['correctiveAction'] ?? null, 200), 'issuedAt' => self::local($item['issuedAt'] ?? null, $context['timeZone']),
                    'deadline' => self::local($item['deadlineAt'] ?? null, $context['timeZone']), 'contractorResponded' => ($item['latestResponseRef'] ?? null) !== null,
                    // Worked out here so the AI never has to compare dates itself.
                    'late' => ($item['state'] ?? null) === 'open' && self::past($item['deadlineAt'] ?? null),
                ], array_slice($ncrs, 0, 60));

                $register = $this->papers->inspectionRequests($user, $contractId);
                $inspections = $register['status'] === 'ready' ? $register['items'] ?? [] : [];
                usort($inspections, static fn (array $a, array $b): int => [($a['result'] ?? null) !== null, $b['submittedAt'] ?? ''] <=> [($b['result'] ?? null) !== null, $a['submittedAt'] ?? '']);
                $entry['inspections'] = array_map(function (array $item) use ($add, $contractId, $ownerSide, $context, $several, $position): array {
                    $number = $item['inspectionNumber'] ?? null;
                    $label = trim(($number === null ? 'IR' : 'IR-'.$number).' · '.(($item['location'] ?? '') !== '' ? $item['location'] : ($item['activity'] ?? '')), ' ·');
                    // Owner staff cannot open a single inspection page, so their answer names it without a link.
                    $key = $add('IR', 'inspection', (string) $item['id'], $contractId, $label, ! $ownerSide, $number === null ? null : ($several ? 'C'.($position + 1).'-' : '').'IR-'.$number);

                    return [
                        'key' => $key, 'state' => $item['state'] ?? null, 'workItem' => self::text(($item['workItem']['code'] ?? '').' '.($item['workItem']['description'] ?? ''), 160),
                        'activity' => self::text($item['activity'] ?? null, 160), 'location' => self::text($item['location'] ?? null, 160), 'discipline' => $item['discipline'] ?? null,
                        'type' => $item['inspectionType'] ?? null, 'submittedAt' => self::local($item['submittedAt'] ?? null, $context['timeZone']),
                        'resultDue' => self::local($item['dueAt'] ?? null, $context['timeZone']), 'grade' => $item['result']['grade'] ?? null,
                        'late' => ($item['result'] ?? null) === null && in_array($item['state'] ?? null, ['submitted', 'claimed'], true) && self::past($item['dueAt'] ?? null),
                        'gradeReason' => self::text($item['result']['reason'] ?? null, 200), 'gradedAt' => self::local($item['result']['decidedAt'] ?? null, $context['timeZone']),
                    ];
                }, array_slice($inspections, 0, 80));

                $register = $this->papers->rfis($user, $contractId);
                $rfis = array_reverse($register['status'] === 'ready' ? $register['items'] ?? [] : []);
                $entry['rfis'] = array_map(fn (array $item): array => [
                    'key' => $add('RFI', 'rfi', (string) $item['id'], $contractId, 'RFI '.($item['rfiNumber'] ?? '').' · '.($item['subject'] ?? '')),
                    'subject' => self::text($item['subject'] ?? null, 200), 'question' => self::text($item['question'] ?? null, 300), 'state' => $item['state'] ?? null,
                    'submittedAt' => self::local($item['submittedAt'] ?? null, $context['timeZone']), 'answer' => self::text($item['answer']['text'] ?? null, 300),
                    'answeredAt' => self::local($item['answer']['issuedAt'] ?? null, $context['timeZone']),
                    'daysWaiting' => ($item['answer'] ?? null) === null && is_string($item['submittedAt'] ?? null)
                        ? (int) floor(Carbon::parse($item['submittedAt'])->diffInHours(now()) / 24) : null,
                ], array_slice($rfis, 0, 40));

                $register = $this->papers->meetingMinutes($user, $contractId);
                $meetings = array_reverse($register['status'] === 'ready' ? $register['items'] ?? [] : []);
                $entry['meetings'] = array_map(fn (array $item): array => [
                    'key' => $add('MTG', 'meeting', (string) $item['id'], $contractId, trim(($item['meetingType'] ?? '').' · '.($item['meetingDate'] ?? ''), ' ·')),
                    'type' => $item['meetingType'] ?? null, 'date' => $item['meetingDate'] ?? null, 'agenda' => self::text($item['agenda'] ?? null, 300),
                    'decisions' => array_map(static fn (mixed $line): string => self::text($line, 200) ?? '', array_slice((array) ($item['decisions'] ?? []), 0, 8)),
                    'actions' => array_map(static fn (array $action): array => [
                        'title' => self::text($action['title'] ?? null, 160), 'owner' => $action['owner'] ?? null, 'due' => $action['dueDate'] ?? null,
                        'done' => ($action['completedAt'] ?? null) !== null,
                    ], array_slice((array) ($item['actions'] ?? []), 0, 10)),
                ], array_slice($meetings, 0, 8));

                $list = $this->dailyReports->list($user, $contractId);
                $reports = $list['status'] === 'ready' ? $list['items'] : [];
                usort($reports, static fn (array $a, array $b): int => (string) $b['reportDate'] <=> (string) $a['reportDate']);
                $entry['dailyReports'] = [];
                foreach (array_slice($reports, 0, 7) as $item) {
                    $read = $this->dailyReport->read($user, $context['projectId'], $contractId, (string) $item['ref']['recordId']);
                    if ($read['status'] !== 'ready') {
                        continue;
                    }
                    $content = (array) ($read['data']['content'] ?? []);
                    $entry['dailyReports'][] = [
                        'key' => $add('DR', 'daily-report', (string) $item['ref']['recordId'], $contractId, 'Daily report '.$item['reportDate']),
                        'date' => $item['reportDate'], 'weather' => self::text($content['weather'] ?? null, 160), 'labourCount' => is_int($content['labourCount'] ?? null) ? $content['labourCount'] : null,
                        'equipment' => self::lines($content['equipment'] ?? null), 'completed' => self::lines($content['completedActivities'] ?? null),
                        'ongoing' => self::lines($content['ongoingActivities'] ?? null), 'issues' => self::lines($content['issues'] ?? null), 'delays' => self::lines($content['delays'] ?? null),
                    ];
                }

                $overview = $this->tasks->overview($user, $contractId);
                $tasks = $overview['status'] === 'ready' ? (array) ($overview['result']['tasks'] ?? []) : [];
                usort($tasks, static fn (array $a, array $b): int => [($a['status'] ?? '') !== 'open', $b['givenAt'] ?? ''] <=> [($b['status'] ?? '') !== 'open', $a['givenAt'] ?? '']);
                $entry['tasks'] = array_map(fn (array $task): array => [
                    'key' => $add('TASK', 'task', (string) $task['id'], $contractId, 'Task '.($task['number'] ?? '').' · '.($task['title'] ?? '')),
                    'title' => self::text($task['title'] ?? null, 200), 'status' => $task['status'] ?? null, 'due' => $task['dueDate'] ?? null, 'late' => (bool) ($task['late'] ?? false),
                    'assignee' => $task['assignee']['name'] ?? null, 'givenBy' => $task['givenBy']['name'] ?? null, 'doneAt' => self::local($task['doneAt'] ?? null, $context['timeZone']),
                ], array_slice($tasks, 0, 40));

                $programme = $this->programme->read($user, $contractId);
                if ($programme['status'] === 'ready') {
                    $data = $programme['data'];
                    $latest = $data['weekly_reports'] === [] ? null : $data['weekly_reports'][array_key_last($data['weekly_reports'])];
                    $entry['programme'] = [
                        'key' => $add('PRG', 'programme', $contractId, $contractId, 'Programme'),
                        'status' => $data['programme_status'] ?? null, 'completionDate' => $data['completion_date'] ?? null,
                        'latestWeekEnding' => $latest['week_ending'] ?? null,
                        // Only dates and progress: the programme's cash flow and resources are left out.
                        'activities' => array_map(static fn (array $row): array => array_intersect_key($row, array_flip([
                            'activity_id', 'critical_path', 'planned_start', 'actual_start', 'planned_end', 'actual_end', 'end_variance_calendar_days', 'percent_complete', 'critical_activity_delayed',
                        ])), array_slice(array_values(array_filter((array) ($latest['schedule_comparison'] ?? []), 'is_array')), 0, 40)),
                    ];
                }
            } catch (Throwable $exception) {
                report($exception);
            }
            $contracts[] = $entry;
        }

        $json = json_encode(['today' => $context['today'], 'timeZone' => $context['timeZone'], 'contracts' => $contracts], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        // Too much: drop the oldest of the biggest lists until it fits.
        foreach (['inspections', 'ncrs', 'tasks', 'rfis', 'meetings', 'dailyReports'] as $list) {
            while (mb_strlen((string) $json) > self::MAX_FACTS_CHARS) {
                $trimmed = false;
                foreach ($contracts as $i => $entry) {
                    if (count($entry[$list] ?? []) > 5) {
                        array_pop($contracts[$i][$list]);
                        $trimmed = true;
                    }
                }
                if (! $trimmed) {
                    break;
                }
                $json = json_encode(['today' => $context['today'], 'timeZone' => $context['timeZone'], 'contracts' => $contracts], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            }
        }

        return [(string) $json, $index];
    }

    /** @return array{accountId:string,companyId:string,projectId:string,contractIds:list<string>,today:string,timeZone:string,ownerCompanyId:string,roles:list<string>}|null */
    private function context(User $user, string $projectId): ?array
    {
        $account = $this->authority->customerAccountFor($user);
        $project = DB::table('projects')->where('id', $projectId)->first(['id', 'timezone', 'owner_company_id']);
        if ($account === null || $project === null) {
            return null;
        }
        $now = now();
        $roles = DB::table('scoped_access_grants')
            ->where('customer_account_id', $account->id)
            ->whereIn('role_id', self::MANAGER_ROLES)
            ->where('status', 'active')->whereNull('revoked_at')
            ->where('effective_from', '<=', $now)->where('effective_until', '>', $now)
            ->where(function ($query) use ($projectId, $project, $account): void {
                $query->where('scope_project_id', $projectId);
                // Owner managers may hold a company-wide grant; it reaches the company's own projects only.
                if ((string) $account->company_id === (string) $project->owner_company_id) {
                    $query->orWhere(fn ($company) => $company->where('scope_kind', 'company')->where('scope_company_id', $account->company_id));
                }
            })
            ->distinct()
            ->orderBy('role_id')
            ->pluck('role_id')
            ->map(static fn (mixed $role): string => (string) $role)
            ->values()
            ->all();
        $contractIds = array_map(static fn ($contract): string => $contract->id, $this->contracts->activeSiteContractsForProject($projectId));
        if ($roles === [] || $contractIds === []) {
            return null;
        }
        $timeZone = (string) ($project->timezone ?: 'UTC');

        return [
            'accountId' => (string) $account->id, 'companyId' => (string) $account->company_id, 'projectId' => $projectId,
            'contractIds' => $contractIds, 'today' => Carbon::now($timeZone)->format('Y-m-d (l) H:i'), 'timeZone' => $timeZone,
            'ownerCompanyId' => (string) $project->owner_company_id, 'roles' => $roles,
        ];
    }

    private static function text(mixed $value, int $max): ?string
    {
        if (! is_string($value)) {
            return null;
        }
        $text = trim(preg_replace('/\s+/u', ' ', $value) ?? '');

        return $text === '' ? null : Str::limit($text, $max, '…');
    }

    /** @return list<string> */
    private static function lines(mixed $value): array
    {
        $lines = [];
        foreach (is_array($value) ? $value : [] as $line) {
            $text = is_string($line) ? self::text($line, 200) : (is_array($line) ? self::text(implode(' ', array_filter($line, 'is_scalar')), 200) : null);
            if ($text !== null) {
                $lines[] = $text;
            }
        }

        return array_slice($lines, 0, 12);
    }

    private static function past(mixed $value): bool
    {
        try {
            return is_string($value) && $value !== '' && Carbon::parse($value)->isPast();
        } catch (Throwable) {
            return false;
        }
    }

    private static function local(mixed $value, string $timeZone): ?string
    {
        if (! is_string($value) || $value === '') {
            return null;
        }
        try {
            return Carbon::parse($value)->setTimezone($timeZone)->format('Y-m-d H:i');
        } catch (Throwable) {
            return null;
        }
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

    /** @param array{accountId:string,companyId:string,projectId:string,contractIds:list<string>} $context */
    private function recordUse(array $context, string $outcome, int $input, int $output, int $cacheRead): void
    {
        DB::table('site_assistant_uses')->insert([
            'id' => (string) Str::uuid(),
            'company_id' => $context['companyId'],
            'customer_account_id' => $context['accountId'],
            'project_id' => $context['projectId'],
            'contract_id' => $context['contractIds'][0],
            'purpose' => 'ask-project',
            'outcome' => $outcome,
            'model' => Str::limit($this->model->modelName(), 64, ''),
            'input_tokens' => max(0, $input),
            'output_tokens' => max(0, $output),
            'cache_read_tokens' => max(0, $cacheRead),
            'occurred_at' => now(),
        ]);
    }
}
