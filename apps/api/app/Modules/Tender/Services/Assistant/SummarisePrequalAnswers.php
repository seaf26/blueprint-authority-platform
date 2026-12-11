<?php

namespace App\Modules\Tender\Services\Assistant;

use App\Models\User;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Services\Assistant\SiteAssistantModel;
use App\Modules\Site\Services\Assistant\SiteAssistantUnavailable;
use App\Modules\Tender\Services\TenderPrequalificationQuestionnaire;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Spec 354 (AI job 5): a short summary of one contractor's pre-qualification answers for the owner's technical
 * evaluator. Owner decisions 11 Dec 2026: the contractor's own money figures as stated with no judgement; no
 * comparison, ranking or Pass/Fail suggestion; nothing is kept.
 *
 * The AI reads only that contractor's answers through the evaluator read the app already uses (never evidence files,
 * other contractors, bids or scores). Judging lines and figures that are not in the answers are removed in code.
 */
final readonly class SummarisePrequalAnswers
{
    public const MAX_OVERVIEW = 900;

    public const MAX_FACTS = 12;

    public const MAX_GAPS = 8;

    public const MAX_LINE = 300;

    public function __construct(
        private SiteAssistantModel $model,
        private CurrentCustomerAuthority $authority,
        private TenderPrequalificationQuestionnaire $questionnaire,
    ) {}

    /** @return array{status:'ready'|'inaccessible',available:bool,remainingThisMonth:int} */
    public function availability(User $user, string $tenderId): array
    {
        $context = $this->context($user, $tenderId);
        if ($context === null) {
            return ['status' => 'inaccessible', 'available' => false, 'remainingThisMonth' => 0];
        }
        $remaining = $this->remainingThisMonth($context['companyId']);

        return [
            'status' => 'ready',
            'available' => $this->model->isConfigured() && $remaining > 0,
            'remainingThisMonth' => $this->model->isConfigured() ? $remaining : 0,
        ];
    }

    /** @return array{status:string,overview?:string,facts?:list<string>,gaps?:list<string>,remainingThisMonth?:int} */
    public function summarise(User $user, string $tenderId, string $registrationId, string $locale): array
    {
        if (! $this->model->isConfigured()) {
            return ['status' => 'unavailable'];
        }
        $context = $this->context($user, $tenderId);
        if ($context === null) {
            return ['status' => 'inaccessible'];
        }
        $contractor = null;
        foreach ($context['view']['contractors'] as $candidate) {
            if (($candidate['registrationId'] ?? null) === $registrationId) {
                $contractor = $candidate;
            }
        }
        if ($contractor === null) {
            return ['status' => 'inaccessible'];
        }
        if ($this->remainingThisMonth($context['companyId']) <= 0) {
            return ['status' => 'limit-reached'];
        }

        $questions = $context['view']['questions'];
        $answers = (array) $contractor['answers'];
        $facts = self::facts($questions, $answers, $contractor['missingRequired'], $locale);
        if ($facts['answered'] === 0) {
            return ['status' => 'nothing-to-summarise'];
        }
        $json = json_encode($facts['items'], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);

        try {
            $result = $this->model->complete(self::systemPrompt($locale), [['role' => 'user', 'content' => $json]], self::schema());
        } catch (SiteAssistantUnavailable) {
            $this->recordUse($context, 'failed', 0, 0, 0);

            return ['status' => 'model-failed'];
        }
        $this->recordUse($context, $result['outcome'], $result['inputTokens'], $result['outputTokens'], $result['cacheReadTokens']);
        $remaining = $this->remainingThisMonth($context['companyId']);
        if ($result['outcome'] === 'refused') {
            return ['status' => 'declined', 'remainingThisMonth' => $remaining];
        }

        $known = self::numbersIn($json);
        $overview = implode(' ', self::keep(self::sentences((string) ($result['output']['overview'] ?? '')), $known));
        $factLines = array_slice(self::keep(self::lines($result['output']['facts'] ?? null), $known), 0, self::MAX_FACTS);
        $gapLines = self::keep(self::lines($result['output']['gaps'] ?? null), $known);
        // Required answers the app already knows are missing are always listed, whatever the AI said.
        $missing = array_map(
            static fn (string $label): string => ($locale === 'ar' ? 'لم يُجب عن سؤال إلزامي: ' : 'Required answer missing: ').$label,
            $facts['missing'],
        );
        if ($overview === '' && $factLines === []) {
            return ['status' => 'declined', 'remainingThisMonth' => $remaining];
        }

        return [
            'status' => 'ready',
            'overview' => Str::limit($overview, self::MAX_OVERVIEW, '…'),
            'facts' => $factLines,
            'gaps' => array_slice([...$missing, ...$gapLines], 0, self::MAX_GAPS + count($missing)),
            'remainingThisMonth' => $remaining,
        ];
    }

    /** @return array<string,mixed> */
    public static function schema(): array
    {
        return [
            'type' => 'object',
            'additionalProperties' => false,
            'required' => ['overview', 'facts', 'gaps'],
            'properties' => [
                'overview' => ['type' => 'string', 'description' => '2 to 4 plain sentences describing the contractor from its answers.'],
                'facts' => ['type' => 'array', 'items' => ['type' => 'string'], 'description' => 'Up to 12 short fact lines, most useful first.'],
                'gaps' => ['type' => 'array', 'items' => ['type' => 'string'], 'description' => 'Up to 8 unclear or inconsistent answers. Empty when none.'],
            ],
        ];
    }

    public static function systemPrompt(string $locale): string
    {
        $language = $locale === 'ar'
            ? 'clear Modern Standard Arabic (keep company, project and person names as written)'
            : 'plain English';

        return <<<PROMPT
            You help an owner's technical evaluator in Egypt read ONE contractor's answers to a tender pre-qualification
            questionnaire. The next message holds that contractor's answers as JSON. Write in {$language}.

            Rules:
            - Describe; never judge. Do not say or hint whether the contractor should pass or fail, is qualified, is
              strong or weak, is suitable, or has enough turnover, staff or experience. Do not rank or compare it with
              anyone. Do not recommend anything. The evaluator decides.
            - Use only the answers given. Never invent or estimate a figure, name, date or project.
            - Money and other figures: repeat them exactly as the contractor wrote them, digit for digit, with the
              currency shown in the question (for example "annual turnover EGP 85,000,000"). Never round, convert, add
              up or work out new figures, except plain counts such as "4 similar projects".
            - "overview": 2 to 4 short sentences on who the contractor is from the answers (grade, years, kind and size
              of past work, proposed team).
            - "facts": up to 12 short lines, one fact each, most useful first (grade, years, turnover, work in hand,
              similar projects with client, value and year, key staff and experience, equipment, ISO, safety record).
              Always include every turnover and work-in-hand figure the contractor gave.
            - "gaps": answers that are unclear, look inconsistent with each other, or give too little detail to read
              (for example a staff row with no years of experience). Do NOT list required questions left empty: the
              app lists those itself. Empty list when there is nothing.
            - Plain text only: no headings, no markdown, no bullets inside lines.
            PROMPT;
    }

    /**
     * The contractor's answers as the evaluator sees them, with labels instead of keys.
     *
     * @param  list<array<string,mixed>>  $questions
     * @param  array<string,mixed>  $answers
     * @param  list<string>  $missingRequired
     * @return array{items:list<array<string,mixed>>,missing:list<string>,answered:int}
     */
    public static function facts(array $questions, array $answers, array $missingRequired, string $locale): array
    {
        $items = [];
        $missing = [];
        $answered = 0;
        foreach ($questions as $question) {
            $key = (string) ($question['key'] ?? '');
            $label = (string) ($question[$locale === 'ar' ? 'ar' : 'en'] ?? $question['en'] ?? $key);
            if (in_array($key, $missingRequired, true)) {
                $missing[] = $label;
            }
            if (! array_key_exists($key, $answers)) {
                continue;
            }
            $value = $answers[$key];
            $type = $question['type'] ?? null;
            if ($type === 'number' && (is_int($value) || is_float($value)) && abs((float) $value) >= 10000) {
                // Written as people read money ("190,000,000"), so the AI copies it that way.
                $value = number_format((float) $value, floor((float) $value) == $value ? 0 : 2);
            }
            if ($type === 'choice') {
                foreach ($question['options'] ?? [] as $option) {
                    if (($option['key'] ?? null) === $value) {
                        $value = $option[$locale === 'ar' ? 'ar' : 'en'] ?? $option['en'] ?? $value;
                    }
                }
            } elseif ($type === 'table' && is_array($value)) {
                $rows = [];
                foreach (array_slice($value, 0, 40) as $row) {
                    $named = [];
                    foreach ($question['columns'] ?? [] as $column) {
                        $cell = is_array($row) ? ($row[$column['key'] ?? ''] ?? '') : '';
                        if ($cell !== '' && $cell !== null) {
                            $named[(string) ($column[$locale === 'ar' ? 'ar' : 'en'] ?? $column['en'] ?? '')] = $cell;
                        }
                    }
                    if ($named !== []) {
                        $rows[] = $named;
                    }
                }
                $value = $rows;
            }
            if ($value === '' || $value === [] || $value === null) {
                continue;
            }
            $answered++;
            $items[] = ['question' => $label, 'type' => $type, 'answer' => $value];
        }

        return ['items' => $items, 'missing' => $missing, 'answered' => $answered];
    }

    /**
     * Lines that judge the contractor, or carry a figure that is not in the answers, are dropped.
     *
     * @param  list<string>  $lines
     * @param  array<string,true>  $known
     * @return list<string>
     */
    public static function keep(array $lines, array $known): array
    {
        $kept = [];
        foreach ($lines as $line) {
            $line = trim(preg_replace('/\s+/u', ' ', $line) ?? '');
            if ($line === '' || self::judges($line)) {
                continue;
            }
            foreach (array_keys(self::numbersIn($line)) as $number) {
                if (strlen($number) >= 4 && ! isset($known[$number])) {
                    continue 2;
                }
            }
            $kept[] = Str::limit($line, self::MAX_LINE, '…');
        }

        return $kept;
    }

    public static function judges(string $line): bool
    {
        if (preg_match('/\b(pass(es|ed|ing)?|fail(s|ed|ing)?|recommend\w*|(dis|un|pre)?qualif(y|ies|ied)|unqualified|strong(er|est)?|weak(er|est)?|rank\w*|best|worst|reject\w*|(un)?suitable|(in)?adequate|(in)?sufficient|enough)\b/i', $line) === 1) {
            return true;
        }
        foreach (['ناجح', 'راسب', 'اجتياز', 'رسوب', 'نوصي', 'يوصى', 'توصية', 'أقوى', 'أضعف', 'ضعيف', 'الأفضل', 'كافية', 'كافٍ', 'غير كاف', 'مستبعد', 'استبعاد', 'رفض', 'مناسب'] as $word) {
            if (str_contains($line, $word)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Every number written in the text, digits only (Arabic-Indic digits read as Western, thousands separators removed).
     *
     * @return array<string,true>
     */
    public static function numbersIn(string $text): array
    {
        $text = strtr($text, [
            '٠' => '0', '١' => '1', '٢' => '2', '٣' => '3', '٤' => '4', '٥' => '5', '٦' => '6', '٧' => '7', '٨' => '8', '٩' => '9',
            '۰' => '0', '۱' => '1', '۲' => '2', '۳' => '3', '۴' => '4', '۵' => '5', '۶' => '6', '۷' => '7', '۸' => '8', '۹' => '9',
            '٬' => ',', '٫' => '.',
        ]);
        preg_match_all('/\d[\d,]*/', $text, $matches);
        $numbers = [];
        foreach ($matches[0] as $match) {
            $digits = str_replace(',', '', rtrim($match, ','));
            if ($digits !== '') {
                $numbers[$digits] = true;
            }
        }

        return $numbers;
    }

    /** @return list<string> */
    private static function lines(mixed $value): array
    {
        return is_array($value) ? array_values(array_filter($value, 'is_string')) : [];
    }

    /** @return list<string> */
    private static function sentences(string $text): array
    {
        $parts = preg_split('/(?<=[.!?؟])\s+/u', trim($text)) ?: [];

        return array_values(array_filter($parts, static fn (string $part): bool => trim($part) !== ''));
    }

    /** @return array{accountId:string,companyId:string,projectId:string,view:array<string,mixed>}|null */
    private function context(User $user, string $tenderId): ?array
    {
        $read = $this->questionnaire->forEvaluator($user, $tenderId);
        $actor = $this->authority->customerAccountFor($user);
        if (($read['status'] ?? null) !== 'ready' || $actor === null || ($read['result']['questions'] ?? []) === []) {
            return null;
        }
        $projectId = DB::table('tender_packages')->where('id', $tenderId)->value('project_id');

        return is_string($projectId)
            ? ['accountId' => $actor->id, 'companyId' => $actor->company_id, 'projectId' => $projectId, 'view' => $read['result']]
            : null;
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

    /** @param array{accountId:string,companyId:string,projectId:string} $context */
    private function recordUse(array $context, string $outcome, int $input, int $output, int $cacheRead): void
    {
        DB::table('site_assistant_uses')->insert([
            'id' => (string) Str::uuid(),
            'company_id' => $context['companyId'],
            'customer_account_id' => $context['accountId'],
            'project_id' => $context['projectId'],
            'contract_id' => null,
            'purpose' => 'prequal-summary',
            'outcome' => $outcome,
            'model' => Str::limit($this->model->modelName(), 64, ''),
            'input_tokens' => max(0, $input),
            'output_tokens' => max(0, $output),
            'cache_read_tokens' => max(0, $cacheRead),
            'occurred_at' => now(),
        ]);
    }
}
