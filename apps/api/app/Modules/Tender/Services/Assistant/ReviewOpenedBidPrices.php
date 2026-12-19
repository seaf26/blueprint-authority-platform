<?php

namespace App\Modules\Tender\Services\Assistant;

use App\Models\User;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Services\Assistant\SiteAssistantModel;
use App\Modules\Site\Services\Assistant\SiteAssistantUnavailable;
use App\Modules\Tender\BoqSheet\TenderBoqComparison;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/**
 * Spec 361 (AI job 8): an AI review of the bid prices AFTER the envelopes are opened, for the committee chair, the
 * owner procurement manager and the owner CEO (owner decisions 18 Dec 2026).
 *
 * - Prices reach the AI only through TenderBoqComparison::read, which refuses before opening and logs every envelope
 *   read. Only a viewer that the comparison shows every line to may ask (chair, procurement manager, CEO).
 * - The AI describes differences, outliers, risks and gaps, and may name the bid it sees as the better choice.
 *   It never awards: the CEO awards. Nothing goes into the award report.
 * - Each review is saved as a new version (encrypted at rest) and counts as one use of the monthly AI allowance.
 * - Figures, line ids and bid ids that are not in the input are removed in code.
 */
final readonly class ReviewOpenedBidPrices
{
    public const MAX_OVERVIEW = 900;

    public const MAX_LINE = 320;

    // Kept short so a large BOQ still fits in one answer (an Arabic review of 55 lines ran past 4,000 tokens).
    private const LIMITS = ['findings' => 10, 'reasons' => 3];

    /** What each finding is, shown as its importance in the table (owner redesign 18 Dec 2026). */
    public const KINDS = ['missing', 'check', 'difference', 'risk'];

    public function __construct(
        private SiteAssistantModel $model,
        private CurrentCustomerAuthority $authority,
        private TenderBoqComparison $comparison,
    ) {}

    /**
     * Saved versions (newest first) and the chosen one. Reading saved reviews does not open any envelope again.
     *
     * @return array<string,mixed>
     */
    private static function hasBoqSheet(string $tenderId): bool
    {
        $boqFile = DB::table('tender_package_file_versions')->where('tender_package_id', $tenderId)->where('kind', 'boq')->value('file_version_id');

        return $boqFile !== null && DB::table('tender_boq_sheets')->where('issued_file_version_id', $boqFile)->whereNotNull('issued_sections')->exists();
    }

    public function show(User $user, string $tenderId, ?int $version): array
    {
        $context = $this->access($user, $tenderId);
        // A tender without a BOQ sheet (bids priced in uploaded files) has no line prices to review: no card at all.
        if ($context === null || ! self::hasBoqSheet($tenderId)) {
            return ['status' => 'inaccessible'];
        }
        $rows = DB::table('tender_bid_price_reviews as r')
            ->leftJoin('customer_accounts as a', 'a.id', '=', 'r.requested_by_customer_account_id')
            ->where('r.tender_package_id', $tenderId)->orderByDesc('r.version')
            ->get(['r.*', 'a.label as requested_by_label']);
        $chosen = $version === null ? $rows->first() : $rows->firstWhere('version', $version);
        $remaining = $this->remainingThisMonth($context['companyId']);

        return [
            'status' => 'ready',
            'available' => $this->model->isConfigured() && $remaining > 0,
            'remainingThisMonth' => $this->model->isConfigured() ? $remaining : 0,
            'pickedBidId' => $rows->first()?->picked_bid_id,
            'versions' => $rows->map(static fn (object $row): array => [
                'version' => (int) $row->version,
                'createdAt' => Carbon::parse($row->created_at)->toIso8601String(),
                'requestedBy' => (string) ($row->requested_by_label ?? ''),
                'locale' => (string) $row->locale,
            ])->values()->all(),
            'review' => $chosen === null ? null : $this->present($chosen),
        ];
    }

    /** @return array<string,mixed> */
    public function write(User $user, string $tenderId, string $locale): array
    {
        if (! $this->model->isConfigured()) {
            return ['status' => 'unavailable'];
        }
        $context = $this->access($user, $tenderId);
        if ($context === null) {
            return ['status' => 'inaccessible'];
        }
        if ($this->remainingThisMonth($context['companyId']) <= 0) {
            return ['status' => 'limit-reached'];
        }
        // Read the opened prices now (logged per bid as a price view), not from an earlier copy.
        $read = $this->comparison->read($user, $tenderId);
        if (($read['status'] ?? null) === 'no-sheet') {
            return ['status' => 'nothing-priced'];
        }
        if (($read['status'] ?? null) !== 'ok' || ($read['data']['viewer']['lineByLine'] ?? false) !== true) {
            return ['status' => 'inaccessible'];
        }
        $input = self::input($read['data']);
        if ($input['bids'] === []) {
            return ['status' => 'nothing-priced'];
        }
        $json = json_encode($input, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);

        // Seen 18 Dec 2026: an Arabic answer came back with its letters garbled (UTF-8 read as Latin-1). Ask once more
        // instead of saving text nobody can read; the second try counts as a use too.
        for ($attempt = 1; ; $attempt++) {
            try {
                $result = $this->model->complete(self::systemPrompt($locale), [['role' => 'user', 'content' => $json]], self::schema());
            } catch (SiteAssistantUnavailable) {
                $this->recordUse($context, 'failed', 0, 0, 0);

                return ['status' => 'model-failed'];
            }
            $garbled = is_array($result['output']) && self::garbled($result['output']);
            $this->recordUse($context, $garbled ? 'failed' : $result['outcome'], $result['inputTokens'], $result['outputTokens'], $result['cacheReadTokens']);
            if (! $garbled) {
                break;
            }
            if ($attempt >= 2 || $this->remainingThisMonth($context['companyId']) <= 0) {
                return ['status' => 'model-failed'];
            }
        }
        if ($result['outcome'] === 'refused' || ! is_array($result['output'])) {
            return ['status' => 'declined', 'remainingThisMonth' => $this->remainingThisMonth($context['companyId'])];
        }

        $content = self::clean($result['output'], $input, $json, $locale);
        if ($content['overview'] === '' && $content['findings'] === []) {
            return ['status' => 'declined', 'remainingThisMonth' => $this->remainingThisMonth($context['companyId'])];
        }

        $now = Carbon::now('UTC');
        $id = (string) Str::uuid();
        $version = DB::transaction(function () use ($tenderId, $context, $content, $locale, $id, $now): int {
            $version = (int) DB::table('tender_bid_price_reviews')->where('tender_package_id', $tenderId)->lockForUpdate()->max('version') + 1;
            DB::table('tender_bid_price_reviews')->insert([
                'id' => $id, 'tender_package_id' => $tenderId, 'opening_session_id' => $context['sessionId'], 'version' => $version,
                'locale' => $locale, 'requested_by_customer_account_id' => $context['accountId'], 'requested_role' => $context['role'],
                'content_encrypted' => Crypt::encryptString(json_encode($content, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE)),
                'picked_bid_id' => $content['pick']['bidId'] ?? null,
                'model' => Str::limit($this->model->modelName(), 64, ''), 'created_at' => $now,
            ]);
            DB::table('tender_package_audits')->insert([
                'id' => (string) Str::uuid(), 'action' => 'tender.ai-price-review.write', 'actor_customer_account_id' => $context['accountId'],
                'company_id' => $context['companyId'], 'project_id' => $context['projectId'], 'tender_package_id' => $tenderId,
                'metadata' => json_encode(['version' => $version, 'role' => $context['role']], JSON_THROW_ON_ERROR),
                'occurred_at' => $now, 'created_at' => $now,
            ]);

            return $version;
        });

        return $this->show($user, $tenderId, $version);
    }

    /**
     * What the AI is given: the issued sheet lines and, per priced bid, its rates, amounts, totals and the flags the
     * comparison already found. Company labels are kept so the AI can name bidders; bid ids let the pick be checked.
     *
     * @param  array<string,mixed>  $data
     * @return array{currency:string,lines:list<array<string,mixed>>,bids:list<array<string,mixed>>,lineIds:array<string,string>,bidIds:array<string,string>}
     */
    public static function input(array $data): array
    {
        // Refs repeat across sections (each section may start again at 1), so every line gets its own key: L1, L2, ...
        $lines = [];
        $lineIds = [];
        foreach ($data['sheet']['sections'] ?? [] as $section) {
            foreach ($section['lines'] ?? [] as $line) {
                $key = 'L'.(count($lines) + 1);
                $lineIds[(string) $line['id']] = $key;
                $lines[] = [
                    'key' => $key, 'ref' => (string) ($line['ref'] ?? ''), 'section' => (string) ($section['title'] ?? ''), 'description' => (string) ($line['description'] ?? ''),
                    'unit' => (string) ($line['unit'] ?? ''), 'quantity' => $line['quantity'] ?? null, 'kind' => (string) ($line['kind'] ?? 'item'),
                ];
            }
        }
        $bids = [];
        $bidIds = [];
        foreach ($data['bids'] ?? [] as $bid) {
            if (($bid['status'] ?? null) !== 'priced') {
                continue;
            }
            $bidIds[(string) $bid['bidId']] = (string) $bid['companyLabel'];
            $rates = [];
            foreach ((array) ($bid['lines'] ?? []) as $lineId => $priced) {
                $priced = (array) $priced;
                $rates[] = ['key' => $lineIds[(string) $lineId] ?? '', 'rate' => $priced['rate'] ?? null, 'amount' => $priced['amount'] ?? null];
            }
            $flags = array_map(static fn (array $flag): array => [
                'key' => $lineIds[(string) $flag['lineId']] ?? '', 'kind' => (string) $flag['kind'], 'value' => $flag['value'] ?? null,
            ], (array) ($bid['flags'] ?? []));
            $subtotals = (array) ($bid['sections'] ?? []);
            $emptyBySection = (array) ($bid['emptyBySection'] ?? []);
            $categories = [];
            foreach ($data['sheet']['sections'] ?? [] as $section) {
                $id = (string) ($section['id'] ?? '');
                $categories[] = ['section' => (string) ($section['title'] ?? ''), 'total' => $subtotals[$id] ?? null, 'emptyLines' => $emptyBySection[$id] ?? 0];
            }
            $bids[] = [
                'bidId' => (string) $bid['bidId'], 'company' => (string) $bid['companyLabel'], 'total' => (string) $bid['total'],
                'emptyLines' => (int) ($bid['emptyLines'] ?? 0), 'totalIfEmptyLinesPriced' => (string) ($bid['adjustedTotal'] ?? $bid['total']),
                'categoryTotals' => $categories, 'lines' => $rates, 'appFlags' => $flags,
            ];
        }

        return ['currency' => (string) ($data['currency'] ?? ''), 'lines' => $lines, 'bids' => $bids, 'lineIds' => $lineIds, 'bidIds' => $bidIds];
    }

    /**
     * Checks after the AI answers: figures, line refs and bids that are not in the input are dropped; words that award
     * or approve are dropped; missing or unreadable lines the app found always come first. Each finding carries the
     * line's description and the bid's rate beside the other bids' rates, taken from the input (not from the AI), so
     * the screen can show one short table.
     *
     * @param  array<string,mixed>  $output
     * @param  array{currency?:string,lines:list<array<string,mixed>>,bids:list<array<string,mixed>>,lineIds:array<string,string>,bidIds:array<string,string>}  $input
     * @return array<string,mixed>
     */
    public static function clean(array $output, array $input, string $json, string $locale): array
    {
        $known = SummarisePrequalAnswers::numbersIn($json);
        $overview = implode(' ', self::keep(preg_split('/(?<=[.!?؟])\s+/u', trim((string) ($output['overview'] ?? ''))) ?: [], $known));

        $lines = [];
        foreach ($input['lines'] as $line) {
            $lines[(string) $line['key']] = $line;
        }
        $rates = [];
        foreach ($input['bids'] as $bid) {
            foreach ($bid['lines'] as $priced) {
                $rates[(string) $priced['key']][$bid['bidId']] = $priced['rate'] === null || $priced['rate'] === '' ? null : (string) $priced['rate'];
            }
        }
        $finding = static function (string $kind, string $key, ?string $bidId, string $note) use ($lines, $rates, $input): array {
            $line = $lines[$key] ?? null;
            $others = [];
            if ($line !== null && $bidId !== null) {
                foreach ($input['bids'] as $bid) {
                    if ($bid['bidId'] !== $bidId && ($rates[$key][$bid['bidId']] ?? null) !== null) {
                        $others[] = $rates[$key][$bid['bidId']];
                    }
                }
            }

            return [
                'kind' => $kind, 'ref' => $line === null ? '' : (string) $line['ref'],
                'line' => $line === null ? '' : Str::limit((string) $line['description'], 120, '…'),
                'bidId' => $bidId, 'company' => $bidId === null ? '' : $input['bidIds'][$bidId], 'note' => $note,
                'rate' => $line !== null && $bidId !== null && $kind !== 'missing' ? ($rates[$key][$bidId] ?? null) : null, 'others' => $others,
            ];
        };

        $findings = [];
        foreach ($input['bids'] as $bid) {
            foreach ($bid['appFlags'] as $flag) {
                if (in_array($flag['kind'], ['line-missing', 'rate-missing', 'rate-unreadable'], true)) {
                    $note = $flag['kind'] === 'rate-unreadable'
                        ? ($locale === 'ar' ? 'سعره غير مقروء' : 'Rate cannot be read')
                        : ($locale === 'ar' ? 'لم يُسعَّر البند' : 'Line not priced');
                    $findings[] = $finding('missing', (string) $flag['key'], $bid['bidId'], $note);
                }
            }
        }
        $seen = [];
        foreach ($input['bids'] as $bid) {
            foreach ($bid['appFlags'] as $flag) {
                $seen[] = $flag['key'].'|'.$bid['bidId'];
            }
        }
        $raw = is_array($output['findings'] ?? null) ? $output['findings'] : [];
        $order = array_flip(['check', 'difference', 'risk']);
        usort($raw, static fn (mixed $a, mixed $b): int => ($order[is_array($a) ? ($a['kind'] ?? '') : ''] ?? 9) <=> ($order[is_array($b) ? ($b['kind'] ?? '') : ''] ?? 9));
        $added = 0;
        foreach ($raw as $item) {
            if (! is_array($item) || $added >= self::LIMITS['findings']) {
                continue;
            }
            $kind = in_array($item['kind'] ?? null, ['check', 'difference', 'risk'], true) ? $item['kind'] : null;
            $note = self::keep([is_string($item['note'] ?? null) ? $item['note'] : ''], $known)[0] ?? '';
            if ($kind === null || $note === '') {
                continue;
            }
            $bidId = is_string($item['bidId'] ?? null) && isset($input['bidIds'][$item['bidId']]) ? $item['bidId'] : null;
            $key = is_string($item['key'] ?? null) ? trim($item['key']) : '';
            if ($kind === 'check' && in_array($key.'|'.$bidId, $seen, true)) {
                continue;
            }
            $findings[] = $finding($kind, $key, $bidId, $note);
            $added++;
        }

        $pick = null;
        $rawPick = $output['pick'] ?? null;
        if (is_array($rawPick) && is_string($rawPick['bidId'] ?? null) && isset($input['bidIds'][$rawPick['bidId']])) {
            $reasons = array_slice(self::keep(array_values(array_filter((array) ($rawPick['reasons'] ?? []), 'is_string')), $known), 0, self::LIMITS['reasons']);
            if ($reasons !== []) {
                $pick = [
                    'bidId' => $rawPick['bidId'], 'company' => $input['bidIds'][$rawPick['bidId']], 'reasons' => $reasons,
                    'checkFirst' => self::keep([is_string($rawPick['checkFirst'] ?? null) ? $rawPick['checkFirst'] : ''], $known)[0] ?? '',
                ];
            }
        }

        // The totals as read now, so the review shows the lowest bid and the spread without opening an envelope again.
        $totals = array_map(static fn (array $bid): array => [
            'bidId' => $bid['bidId'], 'company' => $bid['company'], 'total' => $bid['total'],
            'emptyLines' => $bid['emptyLines'], 'adjustedTotal' => $bid['totalIfEmptyLinesPriced'],
        ], $input['bids']);
        usort($totals, static fn (array $a, array $b): int => (float) $a['total'] <=> (float) $b['total']);

        return [
            'format' => 2,
            'overview' => Str::limit($overview, self::MAX_OVERVIEW, '…'),
            'pick' => $pick,
            'findings' => $findings,
            'totals' => $totals,
            'currency' => (string) ($input['currency'] ?? ''),
            'linesReviewed' => count($input['lines']),
        ];
    }

    /**
     * @param  list<string>  $lines
     * @param  array<string,true>  $known
     * @return list<string>
     */
    public static function keep(array $lines, array $known): array
    {
        $kept = [];
        foreach ($lines as $line) {
            $line = trim(preg_replace('/\s+/u', ' ', $line) ?? '');
            if ($line === '' || self::awards($line)) {
                continue;
            }
            foreach (array_keys(SummarisePrequalAnswers::numbersIn($line)) as $number) {
                // Figures of 4+ digits must come from the input, so prices are never invented or rounded.
                if (strlen(ltrim($number, '0')) >= 4 && ! isset($known[$number])) {
                    continue 2;
                }
            }
            $kept[] = Str::limit($line, self::MAX_LINE, '…');
        }

        return $kept;
    }

    /**
     * True when the answer's text looks like UTF-8 read as Latin-1 ("Ø´Ø±Ù…Ø©" for Arabic): two or more pairs of a
     * Latin-1 letter followed by another Latin-1 character, which real Arabic or English answers do not contain.
     *
     * @param  array<string,mixed>  $output
     */
    public static function garbled(array $output): bool
    {
        $text = json_encode($output, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE) ?: '';

        return preg_match_all('/[\x{00C3}\x{00C2}\x{00D8}\x{00D9}\x{00DA}\x{00DB}][\x{0080}-\x{00FF}]/u', $text) >= 2;
    }

    /** Words that award, approve or decide: the CEO awards, the AI never does. Naming a better choice is allowed. */
    public static function awards(string $line): bool
    {
        if (preg_match('/\b(award(s|ed|ing)?|approv\w*|must (be )?(select|choose|chosen|accept)\w*|reject\w*|disqualif\w*)\b/i', $line) === 1) {
            return true;
        }
        foreach (['ترسية', 'يرسى', 'ترسي', 'اعتماد', 'يعتمد', 'نعتمد', 'استبعاد', 'يستبعد', 'رفض'] as $word) {
            if (str_contains($line, $word)) {
                return true;
            }
        }

        return false;
    }

    /** @return array<string,mixed> */
    public static function schema(): array
    {
        return [
            'type' => 'object',
            'additionalProperties' => false,
            'required' => ['overview', 'pick', 'findings'],
            'properties' => [
                'overview' => ['type' => 'string', 'description' => '1 or 2 short sentences: who is lowest, how far apart, where the biggest differences are.'],
                'pick' => [
                    'type' => ['object', 'null'],
                    'additionalProperties' => false,
                    'required' => ['bidId', 'reasons', 'checkFirst'],
                    'properties' => [
                        'bidId' => ['type' => 'string', 'description' => 'The bidId (from the input) you see as the better choice.'],
                        'reasons' => ['type' => 'array', 'items' => ['type' => 'string'], 'description' => 'Up to 3 very short reasons tied to prices or lines.'],
                        'checkFirst' => ['type' => 'string', 'description' => 'One short sentence: what to check about this bid before deciding. Empty if nothing.'],
                    ],
                    'description' => 'Your view of the better choice, or null if the prices do not support one.',
                ],
                'findings' => [
                    'type' => 'array',
                    'description' => 'Up to 10 findings, most important first.',
                    'items' => [
                        'type' => 'object',
                        'additionalProperties' => false,
                        'required' => ['kind', 'key', 'bidId', 'note'],
                        'properties' => [
                            'kind' => ['type' => 'string', 'enum' => ['check', 'difference', 'risk'], 'description' => 'check = check before deciding (unusually low/high rate, odd line); difference = where bids differ a lot; risk = pricing pattern that may cause trouble later.'],
                            'key' => ['type' => 'string', 'description' => 'The line key from the input (L1, L2, ...), or "" if the finding is not about one line.'],
                            'bidId' => ['type' => ['string', 'null'], 'description' => 'The bidId the finding is about, or null if it is about all bids.'],
                            'note' => ['type' => 'string', 'description' => 'Under 15 words. Do not repeat the line name, bidder or its rate: they are shown beside it.'],
                        ],
                    ],
                ],
            ],
        ];
    }

    public static function systemPrompt(string $locale): string
    {
        $language = $locale === 'ar'
            ? 'clear Modern Standard Arabic (keep company names and line numbers as written)'
            : 'plain English';

        return <<<PROMPT
            You help an owner's tender committee in Egypt read the priced bills of quantities (BOQ) of the bids, after the
            envelopes were opened in the opening session. The next message is JSON: the tender's BOQ lines (key, ref,
            section, description, unit, quantity, kind) and, for each bid, its company, total, the rate and amount for
            each line key, and "appFlags" the app already found. Refs can repeat across sections; keys never do. Currency: as given. Write in {$language}.

            Rules:
            - Use only the JSON. Never invent, estimate or round a figure. Repeat rates, amounts and totals exactly as
              given. Plain percentages and counts you work out are allowed ("about 3 times", "40% above the others").
            - In text, name a line by its ref and short description, and the bidder by its company name. In "findings"
              give the line's key, and write only what was found. Keys (L1, L2) are for "key" only: never write one in
              any text.
            - "findings": the most important points only, each about one line and one bidder where possible:
              "check" for a rate unusually low or high against the others on the same line, or a line that is zero or
              odd (amount does not match quantity x rate); "difference" for where the bids differ most, biggest effect
              on the total first; "risk" for pricing patterns that may cause trouble later, such as high rates on early
              work and low rates on later work (front-loading), very low rates on items whose quantity may grow,
              rate-only lines priced far apart, or a large part of the total in a few lines. Do not list lines already
              in appFlags as missing or unreadable: the app shows those itself.
            - Each bid also has "emptyLines" (lines left without a rate), "totalIfEmptyLinesPriced" (worked out by the
              app: each empty line at the others' average rate) and "categoryTotals". A total that is low only because
              lines are empty is not a better price: say so when it matters, in the overview, using the app's figures.
              In "difference" findings you may name the cheapest bid for a category that matters.
            - "pick": you MAY name the bid you see as the better choice from the prices alone, with short reasons tied
              to the figures, and in "checkFirst" the one thing to check about it before deciding. Use null if the
              prices do not support a choice. Your view is advice only.
            - Never say a bid is awarded, approved, rejected or disqualified, and never tell the committee what it
              must do. The CEO awards. You only see prices, not technical scores or qualifications: say so in the
              overview if you name a pick.
            - Be brief: the screen shows the line, the bidder and the rates beside each note, so do not repeat them.
            - Plain text only: no headings, no markdown, no bullets inside lines.
            PROMPT;
    }

    /** @return array<string,mixed> */
    private function present(object $row): array
    {
        try {
            $content = json_decode(Crypt::decryptString((string) $row->content_encrypted), true, 16, JSON_THROW_ON_ERROR);
        } catch (Throwable) {
            $content = null;
        }

        return [
            'version' => (int) $row->version,
            'createdAt' => Carbon::parse($row->created_at)->toIso8601String(),
            'requestedBy' => (string) ($row->requested_by_label ?? ''),
            'locale' => (string) $row->locale,
            'content' => is_array($content) ? $content : null,
        ];
    }

    /**
     * Same viewers as the line-by-line comparison: committee chair, owner procurement manager, owner CEO; and only
     * once the envelopes are opened. Checked without opening any envelope.
     *
     * @return array{accountId:string,companyId:string,projectId:string,sessionId:string,role:string}|null
     */
    private function access(User $user, string $tenderId): ?array
    {
        $actor = $this->authority->customerAccountFor($user);
        $package = DB::table('tender_packages')->where('id', $tenderId)->first();
        if ($actor === null || $package === null || $package->owner_company_id !== $actor->company_id) {
            return null;
        }
        $session = DB::table('tender_opening_sessions')->where('tender_package_id', $tenderId)->first();
        if ($session === null) {
            return null;
        }
        $role = $this->comparison->lineByLineRole($actor, $package);

        return $role === null ? null : [
            'accountId' => (string) $actor->id, 'companyId' => (string) $actor->company_id, 'projectId' => (string) $package->project_id,
            'sessionId' => (string) $session->id, 'role' => $role,
        ];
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
            'purpose' => 'bid-price-review',
            'outcome' => $outcome,
            'model' => Str::limit($this->model->modelName(), 64, ''),
            'input_tokens' => max(0, $input),
            'output_tokens' => max(0, $output),
            'cache_read_tokens' => max(0, $cacheRead),
            'occurred_at' => now(),
        ]);
    }
}
