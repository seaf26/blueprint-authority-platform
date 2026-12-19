<?php

namespace App\Modules\CompanyRates\Assistant;

use App\Models\User;
use App\Modules\CompanyRates\CompanyRateLibrary;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Services\Assistant\SiteAssistantModel;
use App\Modules\Site\Services\Assistant\SiteAssistantUnavailable;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Spec 355 (AI job 6): suggests, for BOQ lines in a price build-up, the closest item from the company's own rate
 * library. Owner decisions 11 Dec 2026: no prices go to the AI (only wording and units); suggestions are accepted one by
 * one on the page and nothing is saved until Save; only people who can edit build-ups may ask.
 */
final readonly class SuggestBoqRateItems
{
    public const MAX_LINES = 150;

    public const MAX_ITEMS = 800;

    public const MAX_REASON = 200;

    public function __construct(
        private SiteAssistantModel $model,
        private CurrentCustomerAuthority $authority,
        private CompanyRateLibrary $library,
    ) {}

    /** @return array{status:'ready'|'inaccessible',available:bool,remainingThisMonth:int} */
    public function availability(User $user, string $buildupId): array
    {
        $context = $this->context($user, $buildupId);
        if ($context === null) {
            return ['status' => 'inaccessible', 'available' => false, 'remainingThisMonth' => 0];
        }
        $remaining = $this->remainingThisMonth($context['companyId']);
        $usable = $this->model->isConfigured() && $context['items'] !== [];

        return ['status' => 'ready', 'available' => $usable && $remaining > 0, 'remainingThisMonth' => $usable ? $remaining : 0];
    }

    /**
     * @param  list<array{line:int,ref:?string,description:string,unit:?string}>  $lines
     * @return array{status:string,suggestions?:list<array<string,mixed>>,noMatch?:list<array{line:int,reason:string}>,remainingThisMonth?:int}
     */
    public function suggest(User $user, string $buildupId, array $lines, string $locale): array
    {
        if (! $this->model->isConfigured()) {
            return ['status' => 'unavailable'];
        }
        $context = $this->context($user, $buildupId);
        if ($context === null) {
            return ['status' => 'inaccessible'];
        }

        return $this->match($context, $lines, $locale);
    }

    /** Whether an AI match can be asked for now by this company. */
    public function availableFor(string $companyId): bool
    {
        return $this->model->isConfigured() && $this->remainingThisMonth($companyId) > 0;
    }

    /**
     * The same match for a caller that has already checked access (the tender BOQ fill). Only wording and units go out.
     *
     * @param  array{accountId:string,companyId:string,items:list<array<string,mixed>>}  $context
     * @param  list<array{line:int,ref:?string,description:string,unit:?string}>  $lines
     * @return array{status:string,suggestions?:list<array<string,mixed>>,noMatch?:list<array{line:int,reason:string}>,remainingThisMonth?:int}
     */
    public function match(array $context, array $lines, string $locale): array
    {
        if (! $this->model->isConfigured()) {
            return ['status' => 'unavailable'];
        }
        if ($context['items'] === []) {
            return ['status' => 'empty-library'];
        }
        if ($this->remainingThisMonth($context['companyId']) <= 0) {
            return ['status' => 'limit-reached'];
        }

        // Only wording and units: no quantities, costs or rates (owner decision).
        $byCode = [];
        $library = [];
        foreach (array_slice($context['items'], 0, self::MAX_ITEMS) as $item) {
            $byCode[(string) $item['code']] = $item;
            $library[] = array_filter([
                'code' => (string) $item['code'], 'description' => (string) $item['description'],
                'unit' => (string) $item['unit'], 'discipline' => $item['discipline'] ?? null,
            ], static fn (mixed $value): bool => $value !== null && $value !== '');
        }
        $sent = [];
        foreach ($lines as $line) {
            $sent[$line['line']] = $line;
        }
        $payload = json_encode([
            'library' => $library,
            'lines' => array_map(static fn (array $line): array => array_filter($line, static fn (mixed $value): bool => $value !== null && $value !== ''), $lines),
        ], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);

        try {
            $result = $this->model->complete(self::systemPrompt($locale), [['role' => 'user', 'content' => $payload]], self::schema());
        } catch (SiteAssistantUnavailable) {
            $this->recordUse($context, 'failed', 0, 0, 0);

            return ['status' => 'model-failed'];
        }
        $this->recordUse($context, $result['outcome'], $result['inputTokens'], $result['outputTokens'], $result['cacheReadTokens']);
        $remaining = $this->remainingThisMonth($context['companyId']);
        if ($result['outcome'] === 'refused') {
            return ['status' => 'declined', 'remainingThisMonth' => $remaining];
        }

        $suggestions = [];
        $noMatch = [];
        $seen = [];
        foreach (is_array($result['output']['matches'] ?? null) ? $result['output']['matches'] : [] as $match) {
            $number = $match['line'] ?? null;
            if (! is_int($number) || ! isset($sent[$number]) || isset($seen[$number])) {
                continue;
            }
            $seen[$number] = true;
            $reason = Str::limit(trim((string) ($match['reason'] ?? '')), self::MAX_REASON, '…');
            $code = trim((string) ($match['code'] ?? ''));
            $item = $code === '' ? null : ($byCode[$code] ?? null);
            if ($item === null) {
                $noMatch[] = ['line' => $number, 'reason' => $code === '' ? $reason : ''];

                continue;
            }
            $suggestions[] = [
                'line' => $number, 'rateItemId' => (string) $item['id'], 'code' => (string) $item['code'],
                'description' => (string) $item['description'], 'unit' => (string) $item['unit'],
                'unitDiffers' => self::unitKey($sent[$number]['unit'] ?? null) !== null
                    && self::unitKey($sent[$number]['unit'] ?? null) !== self::unitKey((string) $item['unit']),
                'reason' => $reason,
            ];
        }

        return ['status' => 'ready', 'suggestions' => $suggestions, 'noMatch' => $noMatch, 'remainingThisMonth' => $remaining];
    }

    /** @return array<string,mixed> */
    public static function schema(): array
    {
        return [
            'type' => 'object',
            'additionalProperties' => false,
            'required' => ['matches'],
            'properties' => [
                'matches' => [
                    'type' => 'array',
                    'description' => 'One entry per BOQ line that was sent, in the same order.',
                    'items' => [
                        'type' => 'object',
                        'additionalProperties' => false,
                        'required' => ['line', 'code', 'reason'],
                        'properties' => [
                            'line' => ['type' => 'integer', 'description' => 'The "line" number of the BOQ line.'],
                            'code' => ['type' => 'string', 'description' => 'The library item code, or "" when there is no good match.'],
                            'reason' => ['type' => 'string', 'description' => 'At most one short sentence.'],
                        ],
                    ],
                ],
            ],
        ];
    }

    public static function systemPrompt(string $locale): string
    {
        $language = $locale === 'ar' ? 'Modern Standard Arabic' : 'plain English';

        return <<<PROMPT
            You help a contractor's estimator in Egypt price a bill of quantities (BOQ). The next message holds JSON with
            "library" (the company's own rate items: code, description, unit, discipline) and "lines" (BOQ lines that
            have no rate item yet: line number, ref, description, unit). BOQ wording may be English, Arabic or both.

            For every BOQ line, pick the ONE library item that describes the same work, or none.
            - Match on the work itself: material, element, grade or class, size or thickness, and method. A close
              wording difference is fine; different work is not (for example blockwork 20 cm is not blockwork 10 cm,
              C30 concrete is not C25, plaster is not paint).
            - The unit must measure the same thing (m3, m2, m, ton, kg, no., lump sum; m² = m2 = sq.m, م٢ = m2,
              م٣ = m3). If the only candidate has a different kind of unit, give no match.
            - Use only codes that appear in "library". Never invent or change a code.
            - When unsure, give no match: an empty "code" is better than a wrong one.
            - "reason": at most one short sentence in {$language}. For a match, what makes it the same work; for no
              match, what is missing from the library (for example "No item for waterproofing membranes").
            - Return one entry for every line, in the order given.
            PROMPT;
    }

    /** A plain key for a unit, so "m²", "M2" and "sq.m" compare equal; null when no unit is given. */
    public static function unitKey(?string $unit): ?string
    {
        if ($unit === null || trim($unit) === '') {
            return null;
        }
        $key = mb_strtolower(trim($unit));
        $key = strtr($key, ['²' => '2', '³' => '3', '٢' => '2', '٣' => '3', 'م' => 'm', ' ' => '', '.' => '', '_' => '']);
        $aliases = [
            'sqm' => 'm2', 'sqmeter' => 'm2', 'sqmetre' => 'm2', 'squaremeter' => 'm2', 'squaremetre' => 'm2',
            'cum' => 'm3', 'cubicmeter' => 'm3', 'cubicmetre' => 'm3', 'lm' => 'm', 'rm' => 'm', 'mt' => 'm', 'meter' => 'm',
            'metre' => 'm', 'ml' => 'm', 'tons' => 'ton', 't' => 'ton', 'tonne' => 'ton', 'nos' => 'no', 'nr' => 'no',
            'number' => 'no', 'each' => 'no', 'ea' => 'no', 'pcs' => 'no', 'pc' => 'no', 'ls' => 'ls', 'lumpsum' => 'ls',
        ];

        return $aliases[$key] ?? $key;
    }

    /** @return array{accountId:string,companyId:string,items:list<array<string,mixed>>}|null */
    private function context(User $user, string $buildupId): ?array
    {
        $read = $this->library->buildup($user, $buildupId);
        $actor = $this->authority->customerAccountFor($user);
        if (($read['status'] ?? null) !== 'ready' || ($read['result']['canEdit'] ?? false) !== true || $actor === null) {
            return null;
        }

        return ['accountId' => (string) $actor->id, 'companyId' => (string) $actor->company_id, 'items' => array_values($read['result']['items'] ?? [])];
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

    /** @param array{accountId:string,companyId:string} $context */
    private function recordUse(array $context, string $outcome, int $input, int $output, int $cacheRead): void
    {
        DB::table('site_assistant_uses')->insert([
            'id' => (string) Str::uuid(),
            'company_id' => $context['companyId'],
            'customer_account_id' => $context['accountId'],
            'project_id' => null,
            'contract_id' => null,
            'purpose' => 'boq-match',
            'outcome' => $outcome,
            'model' => Str::limit($this->model->modelName(), 64, ''),
            'input_tokens' => max(0, $input),
            'output_tokens' => max(0, $output),
            'cache_read_tokens' => max(0, $cacheRead),
            'occurred_at' => now(),
        ]);
    }
}
