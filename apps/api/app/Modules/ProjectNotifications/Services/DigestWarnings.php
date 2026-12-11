<?php

namespace App\Modules\ProjectNotifications\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Services\Assistant\SiteAssistantModel;
use App\Modules\Site\Services\Assistant\SiteAssistantUnavailable;
use App\Modules\Site\Services\ListScopedSiteNcrs;
use App\Modules\Site\Services\SiteRecordPapers;
use Carbon\CarbonImmutable;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/**
 * Spec 352 (AI job 3): early warnings in the daily digest. Owner decision 11 Dec 2026:
 * - code finds the problems, only in lists the person may already open (their NCR list and the contract's
 *   inspection and RFI registers);
 * - the AI only words them as one short sentence each, in English and Arabic, with no money, bid details or
 *   comment text; with the AI off, failed or over its allowance, the same warnings go out in fixed wording.
 */
final readonly class DigestWarnings
{
    public const NCR_DUE_SOON_HOURS = 48;

    public const RFI_UNANSWERED_DAYS = 7;

    public const GRADE_D_WINDOW_DAYS = 30;

    public const MAX_SENTENCE = 240;

    private const MAX_EXAMPLES = 3;

    private const MAX_NCR_PAGES = 5;

    /** Order in the e-mail: the most pressing first. */
    private const ORDER = ['ncr-late', 'inspection-late', 'grade-d-repeated', 'ncr-due-soon', 'rfi-unanswered'];

    private const MONEY = '/(EGP|\bLE\b|L\.E|USD|EUR|\$|€|£|ج\.م|جنيه|دولار|يورو|price|cost|amount|budget|bid|سعر|أسعار|تكلفة|مبلغ|ميزانية|عطاء|عرض مالي)/iu';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private SiteContractSourceReader $contracts,
        private ListScopedSiteNcrs $ncrs,
        private SiteRecordPapers $papers,
        private SiteAssistantModel $model,
    ) {}

    /**
     * What is going wrong on the project, read with the person's own permissions.
     *
     * @return list<array{code:string,count:int,contractId:string,examples:list<array<string,mixed>>}>
     */
    public function find(User $user, string $projectId, CarbonImmutable $now): array
    {
        $ncrs = [];
        $inspections = [];
        $rfis = [];
        foreach ($this->contracts->activeSiteContractsForProject($projectId) as $contract) {
            try {
                $cursor = null;
                $page = 0;
                do {
                    $list = $this->ncrs->execute($user, $contract->id, $cursor);
                    if ($list['status'] !== 'ready') {
                        break;
                    }
                    foreach ($list['items'] ?? [] as $item) {
                        $ncrs[] = [...$item, 'contractId' => $contract->id];
                    }
                    $cursor = $list['nextCursor'] ?? null;
                } while ($cursor !== null && ++$page < self::MAX_NCR_PAGES);
                $register = $this->papers->inspectionRequests($user, $contract->id);
                foreach ($register['status'] === 'ready' ? $register['items'] ?? [] : [] as $item) {
                    $inspections[] = [...$item, 'contractId' => $contract->id];
                }
                $register = $this->papers->rfis($user, $contract->id);
                foreach ($register['status'] === 'ready' ? $register['items'] ?? [] : [] as $item) {
                    $rfis[] = [...$item, 'contractId' => $contract->id];
                }
            } catch (Throwable $exception) {
                report($exception);
            }
        }

        return self::signals($ncrs, $inspections, $rfis, $now);
    }

    /**
     * The rules themselves, kept apart from the reads so they can be checked on their own.
     *
     * @param  list<array<string,mixed>>  $ncrs  items of the person's NCR list
     * @param  list<array<string,mixed>>  $inspections  items of the inspection register
     * @param  list<array<string,mixed>>  $rfis  items of the RFI register
     * @return list<array{code:string,count:int,contractId:string,examples:list<array<string,mixed>>}>
     */
    public static function signals(array $ncrs, array $inspections, array $rfis, CarbonImmutable $now): array
    {
        $found = array_fill_keys(self::ORDER, []);

        foreach ($ncrs as $ncr) {
            if (($ncr['state'] ?? null) !== 'open' || ($ncr['latestResponseRef'] ?? null) !== null || ! is_string($ncr['deadlineAt'] ?? null)) {
                continue;
            }
            $deadline = CarbonImmutable::parse($ncr['deadlineAt']);
            $fact = [
                'contractId' => (string) $ncr['contractId'],
                'location' => self::label($ncr['location'] ?? ''),
                'discipline' => (string) ($ncr['discipline'] ?? ''),
                'severity' => (string) ($ncr['severity'] ?? ''),
            ];
            if ($deadline->lessThanOrEqualTo($now)) {
                $found['ncr-late'][] = [...$fact, 'hoursLate' => self::hours($deadline, $now)];
            } elseif ($deadline->lessThanOrEqualTo($now->addHours(self::NCR_DUE_SOON_HOURS))) {
                $found['ncr-due-soon'][] = [...$fact, 'hoursLeft' => self::hours($now, $deadline)];
            }
        }

        $gradeD = [];
        foreach ($inspections as $inspection) {
            $result = $inspection['result'] ?? null;
            $where = [
                'contractId' => (string) $inspection['contractId'],
                'activity' => self::label($inspection['activity'] ?? ''),
                'location' => self::label($inspection['location'] ?? ''),
                'workItem' => self::label($inspection['workItem']['code'] ?? ''),
            ];
            if ($result === null && in_array($inspection['state'] ?? null, ['submitted', 'claimed'], true) && is_string($inspection['dueAt'] ?? null)) {
                $due = CarbonImmutable::parse($inspection['dueAt']);
                if ($due->lessThan($now)) {
                    $found['inspection-late'][] = [...$where, 'hoursLate' => self::hours($due, $now)];
                }
            }
            if (is_array($result) && ($result['grade'] ?? null) === 'D' && is_string($result['decidedAt'] ?? null)
                && CarbonImmutable::parse($result['decidedAt'])->greaterThan($now->subDays(self::GRADE_D_WINDOW_DAYS))) {
                $key = $where['contractId'].'|'.mb_strtolower($where['workItem'].'|'.$where['location']);
                $gradeD[$key] ??= [...$where, 'times' => 0];
                $gradeD[$key]['times']++;
            }
        }
        foreach ($gradeD as $group) {
            if ($group['times'] >= 2) {
                $found['grade-d-repeated'][] = $group;
            }
        }

        foreach ($rfis as $rfi) {
            if (($rfi['answer'] ?? null) !== null || ! in_array($rfi['state'] ?? null, ['submitted', 'routed'], true) || ! is_string($rfi['submittedAt'] ?? null)) {
                continue;
            }
            $submitted = CarbonImmutable::parse($rfi['submittedAt']);
            if ($submitted->lessThanOrEqualTo($now->subDays(self::RFI_UNANSWERED_DAYS))) {
                $found['rfi-unanswered'][] = [
                    'contractId' => (string) $rfi['contractId'],
                    'subject' => self::label($rfi['subject'] ?? ''),
                    'daysWaiting' => (int) floor($submitted->diffInHours($now) / 24),
                ];
            }
        }

        $signals = [];
        foreach (self::ORDER as $code) {
            $facts = $found[$code];
            if ($facts === []) {
                continue;
            }
            // The worst first: most hours late, fewest hours left, most repeats, longest wait.
            usort($facts, static fn (array $a, array $b): int => match ($code) {
                'ncr-due-soon' => $a['hoursLeft'] <=> $b['hoursLeft'],
                'grade-d-repeated' => $b['times'] <=> $a['times'],
                'rfi-unanswered' => $b['daysWaiting'] <=> $a['daysWaiting'],
                default => $b['hoursLate'] <=> $a['hoursLate'],
            });
            $signals[] = [
                'code' => $code,
                'count' => count($facts),
                'contractId' => $facts[0]['contractId'],
                'examples' => array_map(static function (array $fact): array {
                    unset($fact['contractId']);

                    return $fact;
                }, array_slice($facts, 0, self::MAX_EXAMPLES)),
            ];
        }

        return $signals;
    }

    /**
     * One sentence per warning in English and Arabic: written by the AI when it is on and allowed, otherwise fixed.
     *
     * @param  list<array{code:string,count:int,contractId:string,examples:list<array<string,mixed>>}>  $signals
     * @return list<array{code:string,en:string,ar:string,source:'assistant'|'fixed'}>
     */
    public function words(User $user, string $projectId, string $projectLabel, array $signals): array
    {
        $fixed = array_map(static fn (array $signal): array => ['code' => $signal['code'], ...self::fixed($signal), 'source' => 'fixed'], $signals);
        if ($signals === [] || ! $this->model->isConfigured()) {
            return $fixed;
        }
        $account = $this->authority->customerAccountFor($user);
        if ($account === null || $this->remainingThisMonth((string) $account->company_id) <= 0) {
            return $fixed;
        }
        $use = ['companyId' => (string) $account->company_id, 'accountId' => (string) $account->id, 'projectId' => $projectId, 'contractId' => $signals[0]['contractId']];
        $facts = array_map(static fn (array $signal): array => [
            'warning' => $signal['code'], 'howMany' => $signal['count'], 'worstExamples' => $signal['examples'],
        ], $signals);

        try {
            $result = $this->model->complete(self::prompt(), [[
                'role' => 'user',
                'content' => 'Project: '.self::label($projectLabel)."\nWarnings found by the system today, worst first:\n"
                    .json_encode($facts, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT),
            ]], self::schema());
        } catch (SiteAssistantUnavailable) {
            $this->recordUse($use, 'failed', 0, 0, 0);

            return $fixed;
        }
        $this->recordUse($use, $result['outcome'], $result['inputTokens'], $result['outputTokens'], $result['cacheReadTokens']);
        $written = $result['outcome'] === 'answered' && is_array($result['output']['warnings'] ?? null) ? array_values($result['output']['warnings']) : [];

        $lines = [];
        foreach ($fixed as $index => $line) {
            $en = self::sentence($written[$index]['en'] ?? null);
            $ar = self::sentence($written[$index]['ar'] ?? null);
            // A sentence is used only as a pair; otherwise the fixed wording stands for that warning.
            $lines[] = $en !== null && $ar !== null ? ['code' => $line['code'], 'en' => $en, 'ar' => $ar, 'source' => 'assistant'] : $line;
        }

        return $lines;
    }

    /** @return array<string,mixed> */
    public static function schema(): array
    {
        return [
            'type' => 'object',
            'additionalProperties' => false,
            'required' => ['warnings'],
            'properties' => [
                'warnings' => [
                    'type' => 'array',
                    'items' => [
                        'type' => 'object',
                        'additionalProperties' => false,
                        'required' => ['en', 'ar'],
                        'properties' => ['en' => ['type' => 'string'], 'ar' => ['type' => 'string']],
                    ],
                ],
            ],
        ];
    }

    public static function prompt(): string
    {
        return <<<'PROMPT'
            You write the "early warnings" lines of a construction project's daily e-mail in Egypt. The system has already
            found the problems; you only put each one into words for busy engineers and managers.

            For each warning given, in the same order, write one short plain sentence in English and the same sentence in
            Arabic (clear Modern Standard Arabic). At most 200 characters each. Say what is late or waiting and for how long,
            using only the facts given: how many, and the worst one or two by location, activity, work item or RFI subject.
            Turn hours into days when it is more than a day. Keep locations, codes and subjects exactly as given. In the
            Arabic sentence write counts and durations with Arabic-Indic digits (٠١٢٣٤٥٦٧٨٩).

            Never mention money, prices, amounts, bids or people's names. Do not blame anyone, do not give orders, do not add
            facts that are not given, and do not use headings, lists or emoji.

            Warning kinds: ncr-late = open NCRs past their corrective-action deadline with no contractor response;
            ncr-due-soon = open NCRs due within 48 hours with no contractor response; inspection-late = inspection
            requests still without a result after their due time; grade-d-repeated = the same work at the same place
            failed inspection (grade D) more than once in 30 days; rfi-unanswered = RFIs with no answer for over 7 days.
            PROMPT;
    }

    /**
     * The fixed wording, used without the AI.
     *
     * @param  array{code:string,count:int,examples:list<array<string,mixed>>}  $signal
     * @return array{en:string,ar:string}
     */
    public static function fixed(array $signal): array
    {
        $n = $signal['count'];
        $nAr = self::arabicDigits($n);
        $examples = $signal['examples'];
        [$en, $ar] = match ($signal['code']) {
            'ncr-late' => [
                ($n === 1 ? '1 NCR is' : "{$n} NCRs are").' past the corrective-action deadline with no contractor response',
                "{$nAr} ".($n === 1 ? 'تقرير عدم مطابقة تجاوز' : 'تقارير عدم مطابقة تجاوزت').' موعد الإجراء التصحيحي دون رد من المقاول',
            ],
            'ncr-due-soon' => [
                ($n === 1 ? '1 NCR is' : "{$n} NCRs are").' due within 2 days with no contractor response yet',
                "{$nAr} ".($n === 1 ? 'تقرير عدم مطابقة يستحق' : 'تقارير عدم مطابقة تستحق').' خلال يومين ولم يرد المقاول بعد',
            ],
            'inspection-late' => [
                ($n === 1 ? '1 inspection request is' : "{$n} inspection requests are").' past the due time without a result',
                "{$nAr} ".($n === 1 ? 'طلب فحص تجاوز' : 'طلبات فحص تجاوزت').' موعد الرد دون نتيجة',
            ],
            'grade-d-repeated' => [
                'The same work failed inspection (grade D) more than once in 30 days'.($n === 1 ? '' : " at {$n} places"),
                'رُفض نفس العمل في الفحص (درجة D) أكثر من مرة خلال ٣٠ يومًا'.($n === 1 ? '' : " في {$nAr} مواقع"),
            ],
            default => [
                ($n === 1 ? '1 RFI has' : "{$n} RFIs have").' had no answer for more than 7 days',
                "{$nAr} ".($n === 1 ? 'طلب معلومات بدون رد' : 'طلبات معلومات بدون رد').' منذ أكثر من ٧ أيام',
            ],
        };
        $listEn = [];
        $listAr = [];
        foreach (array_slice($examples, 0, 2) as $example) {
            [$whereEn, $whereAr] = self::exampleWords($signal['code'], $example);
            if ($whereEn !== '') {
                $listEn[] = $whereEn;
                $listAr[] = $whereAr;
            }
        }

        return [
            'en' => $en.($listEn === [] ? '.' : ': '.implode('; ', $listEn).'.'),
            'ar' => $ar.($listAr === [] ? '.' : ': '.implode('؛ ', $listAr).'.'),
        ];
    }

    /** @return array{string,string} */
    private static function exampleWords(string $code, array $example): array
    {
        $place = implode(', ', array_filter([
            $example['subject'] ?? null, $example['workItem'] ?? null, $example['activity'] ?? null, $example['location'] ?? null,
        ], static fn (mixed $part): bool => is_string($part) && $part !== ''));
        [$en, $ar] = match ($code) {
            'ncr-late', 'inspection-late' => self::duration((int) $example['hoursLate'], 'late', 'متأخر'),
            'ncr-due-soon' => self::duration((int) $example['hoursLeft'], 'left', 'متبقي'),
            'grade-d-repeated' => [$example['times'].' times', self::arabicCount((int) $example['times'], 'مرة', 'مرتين', 'مرات')],
            default => [$example['daysWaiting'].' days waiting', 'ينتظر منذ '.self::arabicCount((int) $example['daysWaiting'], 'يوم', 'يومين', 'أيام', 'يومًا')],
        };
        if ($place === '') {
            return ['', ''];
        }

        return ["{$place} ({$en})", "{$place} ({$ar})"];
    }

    /** @return array{string,string} */
    private static function duration(int $hours, string $en, string $ar): array
    {
        if ($hours < 24) {
            return ["{$hours} h {$en}", "{$ar} ".self::arabicCount($hours, 'ساعة', 'ساعتين', 'ساعات', 'ساعة')];
        }
        $days = intdiv($hours, 24);

        return [$days === 1 ? "1 day {$en}" : "{$days} days {$en}", "{$ar} ".self::arabicCount($days, 'يوم', 'يومين', 'أيام', 'يومًا')];
    }

    /** "يوم واحد", "يومين", "٣ أيام", "١١ يومًا": Arabic counts change their noun. */
    private static function arabicCount(int $n, string $one, string $two, string $few, ?string $many = null): string
    {
        return match (true) {
            $n === 1 => $one,
            $n === 2 => $two,
            $n >= 3 && $n <= 10 => self::arabicDigits($n).' '.$few,
            default => self::arabicDigits($n).' '.($many ?? $one),
        };
    }

    private static function sentence(mixed $value): ?string
    {
        if (! is_string($value)) {
            return null;
        }
        $text = trim(preg_replace('/\s+/u', ' ', strip_tags($value)) ?? '');
        if ($text === '' || mb_strlen($text) > self::MAX_SENTENCE || preg_match(self::MONEY, $text) === 1) {
            return null;
        }

        return $text;
    }

    private static function label(mixed $value): string
    {
        return is_string($value) ? Str::limit(trim(preg_replace('/\s+/u', ' ', $value) ?? ''), 80, '…') : '';
    }

    private static function hours(CarbonImmutable $from, CarbonImmutable $to): int
    {
        return max(0, (int) floor($from->diffInMinutes($to) / 60));
    }

    private static function arabicDigits(int $value): string
    {
        return strtr((string) $value, ['0' => '٠', '1' => '١', '2' => '٢', '3' => '٣', '4' => '٤', '5' => '٥', '6' => '٦', '7' => '٧', '8' => '٨', '9' => '٩']);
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

    /** @param array{accountId:string,companyId:string,projectId:string,contractId:string} $use */
    private function recordUse(array $use, string $outcome, int $input, int $output, int $cacheRead): void
    {
        DB::table('site_assistant_uses')->insert([
            'id' => (string) Str::uuid(),
            'company_id' => $use['companyId'],
            'customer_account_id' => $use['accountId'],
            'project_id' => $use['projectId'],
            'contract_id' => $use['contractId'],
            'purpose' => 'digest-warning',
            'outcome' => $outcome,
            'model' => Str::limit($this->model->modelName(), 64, ''),
            'input_tokens' => max(0, $input),
            'output_tokens' => max(0, $output),
            'cache_read_tokens' => max(0, $cacheRead),
            'occurred_at' => now(),
        ]);
    }
}
