<?php

namespace App\Modules\Accounting;

use App\Models\User;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/**
 * Spec 384: the bank's statement beside the company's books. A pair counts only when the Accountant accepted it, and the
 * statement is closed by another person, only when the two corrected balances agree to the piastre.
 *
 * @phpstan-import-type BankItem from BankBook
 */
final readonly class BankMatching
{
    /** The bank can show a payment a few days before the day written in the books. */
    private const EARLY_DAYS = 7;

    private const MAX_PAIRED = 50;

    private const HISTORY = 60;

    /** Accounts of the app that a statement line may be entered on, beside the head office costs. */
    private const ENTER_KEYS = ['bank-interest', 'bank-other', 'vat-out', 'deductions-due'];

    public function __construct(
        private AccountingDesk $desk,
        private AccountingAccess $access,
        private AccountingPlaces $places,
        private AccountingEntries $entries,
        private AccountingSetup $setup,
        private BankBook $book,
    ) {}

    /** @return array<string,mixed> */
    public function index(User $user, mixed $statementId): array
    {
        $viewer = $this->desk->viewer($user);
        if ($viewer === null || ! $viewer->seesCompanyBooks()) {
            return ['status' => 'inaccessible'];
        }
        $settings = $this->desk->settings($viewer->companyId);
        if ($settings === null) {
            return ['status' => 'notStarted'];
        }
        $bank = $this->bank($viewer->companyId);
        $names = DB::table('customer_accounts')->where('company_id', $viewer->companyId)->pluck('label', 'id');
        $statements = DB::table('accounting_bank_statements')->where('company_id', $viewer->companyId)->orderByDesc('to_date')->limit(self::HISTORY)->get();
        $shown = $statementId === null ? $statements->firstWhere('state', '!=', 'confirmed') : $statements->firstWhere('id', $statementId);
        if ($statementId !== null && $shown === null) {
            return ['status' => 'inaccessible'];
        }
        $items = $bank === null ? [] : $this->book->items($viewer->companyId, (string) $settings->start_date);
        $matched = $this->matched($viewer->companyId);

        return ['status' => 'ready', 'result' => [
            'today' => AccountingInput::today(), 'startDate' => $settings->start_date, 'canKeep' => $viewer->isAccountant,
            'bank' => $bank === null ? null : [
                'name' => $bank->bank_name, 'lastDigits' => $bank->last_digits, 'openingMinor' => (int) $bank->opening_minor, 'recordVersion' => (int) $bank->record_version,
                'canChange' => $viewer->isAccountant && $this->mayChangeStart($statements),
                'items' => array_values(array_map(self::openingRow(...), array_filter($items, static fn (array $item): bool => $item['kind'] === 'opening'))),
            ],
            'accounts' => $viewer->isAccountant && $bank !== null ? $this->enterAccounts($viewer->companyId) : [],
            'canUpload' => $viewer->isAccountant && $bank !== null && ! $statements->contains(static fn (object $one): bool => $one->state !== 'confirmed'),
            'statement' => $shown === null || $bank === null ? null : $this->present($shown, $viewer, $bank, $items, $matched, $names),
            'statements' => $statements->where('state', 'confirmed')->map(static fn (object $one): array => ['id' => (string) $one->id, 'from' => $one->from_date, 'to' => $one->to_date,
                'closingMinor' => (int) $one->closing_minor, 'confirmedBy' => $names[$one->decided_by_account_id] ?? null, 'confirmedAt' => AccountingDesk::at($one->decided_at)])->values()->all(),
            'cheques' => $this->cheques($viewer, $items, $matched),
        ]];
    }

    /**
     * The bank account in the company's own books before the start date, and what was on its way then.
     *
     * @return array<string,mixed>
     */
    public function start(User $user, mixed $input): array
    {
        return $this->desk->command($user, function (AccountingViewer $viewer, object $settings) use ($input): array {
            if (! $viewer->isAccountant) {
                return ['status' => $viewer->seesCompanyBooks() ? 'denied' : 'inaccessible'];
            }
            if (! AccountingInput::has($input, ['bankName', 'lastDigits', 'openingMinor', 'items', 'recordVersion']) || ! self::signed($input['openingMinor'], true)
                || ! is_int($input['recordVersion']) || ! is_array($input['items']) || ! array_is_list($input['items']) || count($input['items']) > 200) {
                return ['status' => 'invalid'];
            }
            $name = AccountingInput::text($input['bankName'], 60);
            if ($name === false || ($input['lastDigits'] !== null && (! is_string($input['lastDigits']) || preg_match('/^\d{4}$/', $input['lastDigits']) !== 1))) {
                return ['status' => 'invalid'];
            }
            $rows = [];
            foreach ($input['items'] as $item) {
                $row = $this->openingInput($viewer, $item, (string) $settings->start_date);
                if ($row === null || isset($rows[$row['id']])) {
                    return ['status' => 'invalid'];
                }
                $rows[$row['id']] = $row;
            }
            $bank = $this->bank($viewer->companyId);
            if ((int) ($bank->record_version ?? 0) !== $input['recordVersion']) {
                return ['status' => 'conflict'];
            }
            if (! $this->mayChangeStart(DB::table('accounting_bank_statements')->where('company_id', $viewer->companyId)->get(['state']))) {
                return ['status' => 'wrongState'];
            }
            // An item that is paired already stays as it is.
            $matched = $this->matched($viewer->companyId);
            foreach (DB::table('accounting_bank_opening_items')->where('company_id', $viewer->companyId)->get() as $old) {
                if (isset($matched['opening:'.$old->id]) && (int) $old->amount_minor !== ($rows[(string) $old->id]['amount_minor'] ?? null)) {
                    return ['status' => 'onStatement'];
                }
            }
            DB::table('accounting_bank_opening_items')->where('company_id', $viewer->companyId)->delete();
            DB::table('accounting_bank_opening_items')->insert(array_values($rows));
            $values = ['bank_name' => BankText::cut($name), 'last_digits' => $input['lastDigits'], 'opening_minor' => $input['openingMinor'], 'updated_by_account_id' => $viewer->accountId,
                'record_version' => $input['recordVersion'] + 1, 'updated_at' => now()];
            $bank === null
                ? DB::table('accounting_bank_settings')->insert($values + ['company_id' => $viewer->companyId, 'created_at' => now()])
                : DB::table('accounting_bank_settings')->where('company_id', $viewer->companyId)->update($values);
            $this->setup->addBankAccounts($viewer, $settings);
            $this->desk->record($viewer, 'bank', $viewer->companyId, $bank === null ? 'started' : 'changed');

            return AccountingDesk::saved($viewer->companyId, $input['recordVersion'] + 1);
        });
    }

    /**
     * What saving this statement would do. Saves nothing.
     *
     * @return array<string,mixed>
     */
    public function check(User $user, mixed $input): array
    {
        return $this->desk->command($user, function (AccountingViewer $viewer, object $settings) use ($input): array {
            $read = $this->read($viewer, $settings, $input);

            return $read['status'] !== 'read' ? $read : ['status' => 'ready', 'result' => [
                'problem' => $read['problem'], 'differenceMinor' => $read['difference'], 'newRows' => count($read['rows']), 'known' => $read['known'], 'beforeStart' => $read['beforeStart'],
                'startsLate' => $read['startsLate'],
            ]];
        });
    }

    /** @return array<string,mixed> */
    public function import(User $user, mixed $input): array
    {
        return $this->desk->command($user, function (AccountingViewer $viewer, object $settings) use ($input): array {
            $read = $this->read($viewer, $settings, $input);
            if ($read['status'] !== 'read' || $read['problem'] !== null) {
                // The same upload sent twice, for example after a lost answer.
                $same = $read['status'] !== 'read' ? null : DB::table('accounting_bank_statements')->where('id', $input['id'])->where('company_id', $viewer->companyId)->first();

                return $same !== null && (int) $same->closing_minor === $input['closingMinor'] ? AccountingDesk::saved((string) $same->id, (int) $same->record_version)
                    : ['status' => $read['problem'] ?? $read['status']];
            }
            if (DB::table('accounting_bank_statements')->where('id', $input['id'])->exists()) {
                return ['status' => 'invalid'];
            }
            DB::table('accounting_bank_statements')->insert(['id' => $input['id'], 'company_id' => $viewer->companyId, 'from_date' => $read['from'], 'to_date' => $input['toDate'],
                'opening_minor' => $read['opening'], 'closing_minor' => $input['closingMinor'], 'state' => 'matching', 'imported_by_account_id' => $viewer->accountId, 'created_at' => now(), 'updated_at' => now()]);
            foreach (array_chunk($read['rows'], 400) as $chunk) {
                DB::table('accounting_bank_lines')->insert(array_map(static fn (array $row): array => $row + ['statement_id' => $input['id'], 'company_id' => $viewer->companyId], $chunk));
            }
            $this->desk->record($viewer, 'bank', $input['id'], 'imported');

            return AccountingDesk::saved($input['id'], 1);
        });
    }

    /**
     * Answers one line: recorded payments that together are exactly this amount, or an account to enter it on, or nothing
     * (the line is open again).
     *
     * @return array<string,mixed>
     */
    public function answer(User $user, string $lineId, mixed $input): array
    {
        return $this->desk->command($user, function (AccountingViewer $viewer, object $settings) use ($lineId, $input): array {
            $line = DB::table('accounting_bank_lines')->where('id', $lineId)->where('company_id', $viewer->companyId)->first();
            if ($line === null || ! $viewer->seesCompanyBooks()) {
                return ['status' => 'inaccessible'];
            }
            $statement = DB::table('accounting_bank_statements')->where('id', $line->statement_id)->first();
            if (! AccountingInput::has($input, ['bookKeys', 'accountId', 'note', 'recordVersion']) || ! is_array($input['bookKeys']) || ! array_is_list($input['bookKeys'])
                || count($input['bookKeys']) > self::MAX_PAIRED || ($input['bookKeys'] !== [] && $input['accountId'] !== null)) {
                return ['status' => 'invalid'];
            }
            $note = AccountingInput::text($input['note'], 160);
            $refusal = $this->refuseChange($viewer, $statement, $input['recordVersion']);
            if ($note === false || $refusal !== null) {
                return ['status' => $refusal ?? 'invalid'];
            }
            $items = $input['bookKeys'] === [] ? [] : $this->book->items($viewer->companyId, (string) $settings->start_date);
            // What this line held until now is free again.
            $own = DB::table('accounting_bank_matches')->where('line_id', $line->id)->pluck('book_key')->flip()->all();
            if ($input['bookKeys'] !== [] && ! $this->pairs($line, $input['bookKeys'], $items, array_diff_key($this->matched($viewer->companyId), $own))) {
                return ['status' => 'pairDiffers'];
            }
            if ($input['accountId'] !== null) {
                $account = array_column($this->enterAccounts($viewer->companyId), null, 'id')[is_string($input['accountId']) ? $input['accountId'] : ''] ?? null;
                if ($account === null || ($account['key'] === 'bank-other' && $note === null)) {
                    return ['status' => $account === null ? 'invalid' : 'reasonNeeded'];
                }
            }
            DB::table('accounting_bank_matches')->where('line_id', $line->id)->delete();
            $this->insertMatches($viewer, $line, array_intersect_key($items, array_flip($input['bookKeys'])));
            DB::table('accounting_bank_lines')->where('id', $line->id)->update(['account_id' => $input['accountId'], 'note' => $input['accountId'] === null ? null : BankText::cut($note),
                'answered_by_account_id' => $input['bookKeys'] === [] && $input['accountId'] === null ? null : $viewer->accountId]);

            return $this->touched($statement);
        });
    }

    /**
     * Accepts the suggested pairs that are on the screen, all or none.
     *
     * @return array<string,mixed>
     */
    public function accept(User $user, string $statementId, mixed $input): array
    {
        return $this->desk->command($user, function (AccountingViewer $viewer, object $settings) use ($statementId, $input): array {
            $statement = $this->find($viewer, $statementId);
            if ($statement === null) {
                return ['status' => 'inaccessible'];
            }
            if (! AccountingInput::has($input, ['pairs', 'recordVersion']) || ! is_array($input['pairs']) || ! array_is_list($input['pairs']) || $input['pairs'] === []) {
                return ['status' => 'invalid'];
            }
            $refusal = $this->refuseChange($viewer, $statement, $input['recordVersion']);
            if ($refusal !== null) {
                return ['status' => $refusal];
            }
            $lines = DB::table('accounting_bank_lines')->where('statement_id', $statement->id)->whereNull('answered_by_account_id')->get()->keyBy('id');
            $items = $this->book->items($viewer->companyId, (string) $settings->start_date);
            $matched = $this->matched($viewer->companyId);
            $pairs = [];
            foreach ($input['pairs'] as $pair) {
                $line = AccountingInput::has($pair, ['lineId', 'bookKey']) && is_string($pair['lineId']) && is_string($pair['bookKey']) ? $lines->get($pair['lineId']) : null;
                if ($line === null || isset($pairs[$line->id]) || ! $this->pairs($line, [$pair['bookKey']], $items, $matched)) {
                    return ['status' => $line === null ? 'invalid' : 'pairDiffers'];
                }
                $matched[$pair['bookKey']] = 'matching';
                $pairs[$line->id] = $pair['bookKey'];
            }
            foreach ($pairs as $lineId => $key) {
                $this->insertMatches($viewer, $lines[$lineId], [$key => $items[$key]]);
            }
            DB::table('accounting_bank_lines')->whereIn('id', array_keys($pairs))->update(['answered_by_account_id' => $viewer->accountId]);

            return $this->touched($statement);
        });
    }

    /**
     * send | confirm | send-back | remove.
     *
     * @return array<string,mixed>
     */
    public function step(User $user, string $statementId, string $step, mixed $input): array
    {
        return $this->desk->command($user, function (AccountingViewer $viewer, object $settings) use ($statementId, $step, $input): array {
            $statement = $this->find($viewer, $statementId);
            $bank = $this->bank($viewer->companyId);
            if ($statement === null || $bank === null) {
                return ['status' => 'inaccessible'];
            }
            $reason = AccountingInput::has($input, ['recordVersion', 'correctedMinor', 'reason']) ? AccountingInput::text($input['reason'], 300) : false;
            if ($reason === false || ($input['correctedMinor'] !== null && ! is_int($input['correctedMinor']))) {
                return ['status' => 'invalid'];
            }
            $refusal = match ($step) {
                'send', 'remove' => $this->refuseChange($viewer, $statement, $input['recordVersion']),
                default => $this->refuseDecision($viewer, $statement) ?? ($input['recordVersion'] === (int) $statement->record_version ? null : 'conflict'),
            };
            if ($refusal !== null) {
                return ['status' => $refusal];
            }
            if ($step === 'remove') {
                foreach (['accounting_bank_matches', 'accounting_bank_lines'] as $table) {
                    DB::table($table)->where('statement_id', $statement->id)->delete();
                }
                DB::table('accounting_bank_statements')->where('id', $statement->id)->delete();
                $this->desk->record($viewer, 'bank', (string) $statement->id, 'removed');

                return AccountingDesk::saved((string) $statement->id, (int) $statement->record_version + 1);
            }
            if ($step === 'send-back') {
                if ($reason === null) {
                    return ['status' => 'reasonNeeded'];
                }

                return $this->move($viewer, $statement, 'sent-back', ['state' => 'matching', 'decided_by_account_id' => $viewer->accountId, 'decided_at' => now(), 'decision_reason' => BankText::cut($reason)]);
            }
            $lines = DB::table('accounting_bank_lines')->where('statement_id', $statement->id)->orderBy('line_number')->get();
            $items = $this->book->items($viewer->companyId, (string) $settings->start_date);
            $figures = $this->figures($statement, $bank, $lines, $items, $this->matched($viewer->companyId));
            // What is closed is exactly what the person was looking at.
            if ($input['correctedMinor'] !== $figures['correctedBankMinor']) {
                return ['status' => 'conflict'];
            }
            if ($figures['openLines'] > 0 || $figures['differenceMinor'] !== 0) {
                return ['status' => 'notBalanced'];
            }
            if ($step === 'send') {
                return $this->move($viewer, $statement, 'sent', ['state' => 'waiting', 'sent_by_account_id' => $viewer->accountId, 'sent_at' => now(), 'decision_reason' => null]);
            }
            $this->enter($viewer, $statement, $lines);

            return $this->move($viewer, $statement, 'confirmed', ['state' => 'confirmed', 'decided_by_account_id' => $viewer->accountId, 'decided_at' => now(), 'decision_reason' => null,
                'confirmed_figures' => json_encode($figures, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE)]);
        });
    }

    /** Statements this person can confirm now, for the bell. */
    public function mayConfirm(AccountingViewer $viewer, object $statement): bool
    {
        return $this->refuseDecision($viewer, $statement) === null;
    }

    private function refuseChange(AccountingViewer $viewer, object $statement, mixed $version): ?string
    {
        return match (true) {
            ! $viewer->isAccountant => 'denied',
            $statement->state !== 'matching' => 'wrongState',
            $version !== (int) $statement->record_version => 'conflict',
            default => null,
        };
    }

    private function refuseDecision(AccountingViewer $viewer, object $statement): ?string
    {
        return match (true) {
            ! $viewer->seesCompanyBooks() => 'denied',
            $statement->state !== 'waiting' => 'wrongState',
            in_array($viewer->accountId, $this->workers($statement), true) => 'ownRecord',
            default => null,
        };
    }

    /**
     * Everyone with a hand in the statement.
     *
     * @return list<string>
     */
    private function workers(object $statement): array
    {
        return array_values(array_unique(array_filter([(string) $statement->imported_by_account_id, (string) $statement->sent_by_account_id,
            ...DB::table('accounting_bank_lines')->where('statement_id', $statement->id)->whereNotNull('answered_by_account_id')->distinct()->pluck('answered_by_account_id')->all()])));
    }

    /**
     * @param  array<string,mixed>  $values
     * @return array<string,mixed>
     */
    private function move(AccountingViewer $viewer, object $statement, string $action, array $values): array
    {
        $this->desk->record($viewer, 'bank', (string) $statement->id, $action);

        return $this->touched($statement, $values);
    }

    /**
     * @param  array<string,mixed>  $values
     * @return array<string,mixed>
     */
    private function touched(object $statement, array $values = []): array
    {
        $version = (int) $statement->record_version + 1;
        DB::table('accounting_bank_statements')->where('id', $statement->id)->update($values + ['record_version' => $version, 'updated_at' => now()]);

        return AccountingDesk::saved((string) $statement->id, $version);
    }

    /**
     * Writes what the bank did and nobody had entered, such as its charges.
     *
     * @param  Collection<int,stdClass>  $lines
     */
    private function enter(AccountingViewer $viewer, object $statement, Collection $lines): void
    {
        $bank = $this->entries->accounts($viewer->companyId)['bank'];
        foreach ($lines as $line) {
            if ($line->account_id === null) {
                continue;
            }
            $amount = (int) $line->amount_minor;
            $key = 'bank:'.$line->id;
            $this->entries->write($viewer->companyId, AccountingEntries::draft(null, (string) $line->line_date, 'bank', $key, $line->reference, $line->note ?? mb_substr((string) $line->description, 0, 160), [
                [(string) $line->account_id, max(-$amount, 0), max($amount, 0)], [$bank, max($amount, 0), max(-$amount, 0)],
            ]));
            DB::table('accounting_bank_matches')->insert(['company_id' => $viewer->companyId, 'statement_id' => $statement->id, 'line_id' => $line->id, 'book_key' => $key, 'amount_minor' => $amount, 'created_at' => now()]);
        }
    }

    /**
     * Whether these recorded payments are free and together exactly the line.
     *
     * @param  list<mixed>  $keys
     * @param  array<string,BankItem>  $items
     * @param  array<string,string>  $matched
     */
    private function pairs(object $line, array $keys, array $items, array $matched): bool
    {
        $total = 0;
        $seen = [];
        foreach ($keys as $key) {
            if (! is_string($key) || isset($seen[$key]) || isset($matched[$key]) || ! isset($items[$key]) || $items[$key]['undoneOn'] !== null) {
                return false;
            }
            $seen[$key] = true;
            $total += $items[$key]['amountMinor'];
        }

        return $total === (int) $line->amount_minor;
    }

    /** @param  array<string,BankItem>  $items */
    private function insertMatches(AccountingViewer $viewer, object $line, array $items): void
    {
        $rows = [];
        foreach ($items as $item) {
            $rows[] = ['company_id' => $viewer->companyId, 'statement_id' => $line->statement_id, 'line_id' => $line->id, 'book_key' => $item['key'], 'amount_minor' => $item['amountMinor'], 'created_at' => now()];
        }
        DB::table('accounting_bank_matches')->insert($rows);
    }

    /**
     * The two corrected balances of a statement.
     *
     * @param  Collection<int,stdClass>  $lines
     * @param  array<string,BankItem>  $items
     * @param  array<string,string>  $matched
     * @return array{bankMinor:int,waitingMinor:int,correctedBankMinor:int,bookMinor:int,toEnterMinor:int,earlyMinor:int,correctedBookMinor:int,differenceMinor:int,openLines:int,openMinor:int,waiting:list<BankItem>}
     */
    private function figures(object $statement, object $bank, Collection $lines, array $items, array $matched): array
    {
        $day = (string) $statement->to_date;
        $waiting = [];
        $early = 0;
        foreach ($items as $key => $item) {
            if (! isset($matched[$key]) && BankBook::holds($item, $day)) {
                $waiting[] = $item;
            } elseif (isset($matched[$key]) && $item['on'] > $day) {
                $early += $item['amountMinor'];
            }
        }
        $paired = array_flip(DB::table('accounting_bank_matches')->where('statement_id', $statement->id)->pluck('line_id')->all());
        $toEnter = 0;
        $open = [];
        foreach ($lines as $line) {
            if ($line->account_id !== null) {
                $toEnter += (int) $line->amount_minor;
            } elseif (! isset($paired[$line->id])) {
                $open[] = (int) $line->amount_minor;
            }
        }
        $waitingMinor = array_sum(array_column($waiting, 'amountMinor'));
        $book = BankBook::balance((int) $bank->opening_minor, $items, $day);
        $correctedBank = (int) $statement->closing_minor + $waitingMinor;
        $correctedBook = $book + $toEnter + $early;

        return ['bankMinor' => (int) $statement->closing_minor, 'waitingMinor' => $waitingMinor, 'correctedBankMinor' => $correctedBank, 'bookMinor' => $book, 'toEnterMinor' => $toEnter, 'earlyMinor' => $early,
            'correctedBookMinor' => $correctedBook, 'differenceMinor' => $correctedBank - $correctedBook, 'openLines' => count($open), 'openMinor' => array_sum($open), 'waiting' => $waiting];
    }

    /**
     * @param  array<string,BankItem>  $items
     * @param  array<string,string>  $matched
     * @param  Collection<array-key,mixed>  $names
     * @return array<string,mixed>
     */
    private function present(object $statement, AccountingViewer $viewer, object $bank, array $items, array $matched, Collection $names): array
    {
        $confirmed = $statement->state === 'confirmed';
        $places = $this->places->all($viewer->companyId);
        $sees = static fn (?string $placeId): bool => self::sees($viewer, $places, $placeId);
        $show = static fn (array $item): array => ['key' => $item['key'], 'on' => $item['on'], 'kind' => $item['kind'], 'party' => $item['party'], 'reference' => $item['reference'],
            'amountMinor' => $item['amountMinor'], 'place' => $item['placeId'] === null ? null : ($places[$item['placeId']]['label'] ?? null)];
        $lines = DB::table('accounting_bank_lines')->where('statement_id', $statement->id)->orderBy('line_number')->get();
        $figures = $confirmed ? json_decode((string) $statement->confirmed_figures, true, 512, JSON_THROW_ON_ERROR) : $this->figures($statement, $bank, $lines, $items, $matched);
        $pairs = DB::table('accounting_bank_matches')->where('statement_id', $statement->id)->orderBy('id')->get()->groupBy('line_id');
        $accounts = DB::table('accounting_accounts')->where('company_id', $viewer->companyId)->get(['id', 'name_ar', 'name_en'])->keyBy('id');
        $keeps = $viewer->isAccountant && $statement->state === 'matching';
        $free = $keeps ? array_filter($items, static fn (array $item): bool => ! isset($matched[$item['key']]) && $item['undoneOn'] === null) : [];
        $suggested = $keeps ? $this->suggest($lines->whereNull('answered_by_account_id'), $free) : [];
        $rows = [];
        $hidden = ['lines' => 0, 'linesMinor' => 0, 'waiting' => 0, 'waitingMinor' => 0];
        foreach ($lines as $line) {
            $found = array_values(array_filter(array_map(static fn (object $pair): ?array => $items[$pair->book_key] ?? null, $pairs->get($line->id, collect())->all())));
            // A Director of one contract gets no row of another contract, and no line that nobody has placed yet.
            if (! $viewer->isAccountant && $line->account_id === null && ($found === [] || array_filter($found, static fn (array $item): bool => ! $sees($item['placeId'])) !== [])) {
                $hidden['lines']++;
                $hidden['linesMinor'] += (int) $line->amount_minor;

                continue;
            }
            $account = $line->account_id === null ? null : $accounts->get($line->account_id);
            $rows[] = ['id' => (string) $line->id, 'on' => $line->line_date, 'description' => $line->description, 'reference' => $line->reference, 'amountMinor' => (int) $line->amount_minor,
                'paired' => $line->account_id === null ? array_map($show, $found) : [],
                'entered' => $account === null ? null : ['accountId' => (string) $account->id, 'nameAr' => $account->name_ar, 'nameEn' => $account->name_en, 'note' => $line->note],
                'suggestion' => $suggested[$line->id] ?? null];
        }
        $waiting = [];
        foreach ($figures['waiting'] as $item) {
            if ($sees($item['placeId'])) {
                $waiting[] = $show($item);
            } else {
                $hidden['waiting']++;
                $hidden['waitingMinor'] += $item['amountMinor'];
            }
        }
        $workers = $statement->state === 'waiting' ? $this->workers($statement) : [];

        return ['id' => (string) $statement->id, 'from' => $statement->from_date, 'to' => $statement->to_date, 'openingMinor' => (int) $statement->opening_minor, 'state' => $statement->state,
            'recordVersion' => (int) $statement->record_version, 'importedBy' => $names[$statement->imported_by_account_id] ?? null, 'sentBy' => $names[$statement->sent_by_account_id] ?? null,
            'decidedBy' => $names[$statement->decided_by_account_id] ?? null, 'reason' => $statement->decision_reason,
            'figures' => ['waiting' => $waiting] + $figures, 'lines' => $rows, 'hidden' => $hidden, 'free' => array_values(array_map($show, $free)),
            'canKeep' => $keeps, 'canConfirm' => $this->refuseDecision($viewer, $statement) === null, 'isMine' => in_array($viewer->accountId, $workers, true),
            'nobodyCanConfirm' => $statement->state === 'waiting' && array_diff([...$this->access->accountants($viewer->companyId), ...$this->access->directors($viewer->companyId, null)], $workers) === []];
    }

    /**
     * One recorded payment for each line: "sure" when the number matches too. Nothing when more than one would fit.
     *
     * @param  Collection<int,stdClass>  $lines
     * @param  array<string,BankItem>  $free
     * @return array<string,array{key:?string,sure:bool,choices:int}>
     */
    private function suggest(Collection $lines, array $free): array
    {
        $byAmount = [];
        foreach ($free as $key => $item) {
            $byAmount[$item['amountMinor']][] = (string) $key;
        }
        $fits = static function (object $line) use (&$byAmount, $free): array {
            $latest = date('Y-m-d', (int) strtotime($line->line_date.' +'.self::EARLY_DAYS.' days'));

            return array_values(array_filter($byAmount[(int) $line->amount_minor] ?? [], static fn (string $key): bool => $free[$key]['on'] <= $latest));
        };
        $found = [];
        foreach ($lines as $line) {
            $numbered = array_values(array_filter($fits($line), static fn (string $key): bool => BankText::carries($free[$key]['reference'], $line->reference, $line->description)));
            if (count($numbered) === 1) {
                $found[(string) $line->id] = ['key' => $numbered[0], 'sure' => true, 'choices' => 1];
                $byAmount[(int) $line->amount_minor] = array_values(array_diff($byAmount[(int) $line->amount_minor], $numbered));
            }
        }
        $wanting = [];
        foreach ($lines as $line) {
            if (! isset($found[(string) $line->id])) {
                $wanting[(int) $line->amount_minor] = ($wanting[(int) $line->amount_minor] ?? 0) + 1;
            }
        }
        foreach ($lines as $line) {
            $choices = isset($found[(string) $line->id]) ? [] : $fits($line);
            if ($choices !== []) {
                $only = count($choices) === 1 && $wanting[(int) $line->amount_minor] === 1;
                $found[(string) $line->id] = ['key' => $only ? $choices[0] : null, 'sure' => false, 'choices' => count($choices)];
            }
        }

        return $found;
    }

    /**
     * Cheques given to suppliers that the bank has not paid yet, by the day they fall due.
     *
     * @param  array<string,BankItem>  $items
     * @param  array<string,string>  $matched
     * @return list<array<string,mixed>>
     */
    private function cheques(AccountingViewer $viewer, array $items, array $matched): array
    {
        $found = [];
        $places = $this->places->all($viewer->companyId);
        foreach (DB::table('accounting_bill_payments as payment')->join('accounting_bills as bill', 'bill.id', '=', 'payment.bill_id')->where('payment.company_id', $viewer->companyId)
            ->where('payment.method', 'cheque')->whereNull('payment.cancelled_at')->get(['payment.*', 'bill.supplier_name', 'bill.kind', 'bill.place_id', 'bill.bill_number']) as $row) {
            $state = $matched['payment:'.$row->id] ?? null;
            if ($state === 'confirmed' || ! self::sees($viewer, $places, $row->place_id)) {
                continue;
            }
            $on = (string) ($row->due_on ?? $row->paid_on);
            $found[] = ['id' => (string) $row->id, 'billId' => (string) $row->bill_id, 'party' => $row->supplier_name, 'billNumber' => $row->bill_number, 'reference' => $row->reference,
                'givenOn' => $row->paid_on, 'on' => $on, 'amountMinor' => (int) $row->amount_minor, 'state' => $state !== null ? 'on-statement' : ($on > AccountingInput::today() ? 'later' : 'not-cashed')];
        }
        foreach ($items as $item) {
            if ($item['kind'] === 'opening' && $item['amountMinor'] < 0 && ($matched[$item['key']] ?? null) !== 'confirmed') {
                $found[] = ['id' => substr($item['key'], 8), 'billId' => null, 'party' => $item['party'], 'billNumber' => null, 'reference' => $item['reference'], 'givenOn' => $item['on'], 'on' => $item['on'],
                    'amountMinor' => -$item['amountMinor'], 'state' => isset($matched[$item['key']]) ? 'on-statement' : 'not-cashed'];
            }
        }
        usort($found, static fn (array $a, array $b): int => [$a['on'], $a['id']] <=> [$b['on'], $b['id']]);

        return $found;
    }

    /**
     * Reads an uploaded statement, leaves out what is known, and says what is wrong with the rest.
     *
     * @return array{status:'read',problem:?string,difference:int,rows:list<array<string,mixed>>,known:int,beforeStart:int,opening:int,from:string,startsLate:bool}|array{status:string}
     */
    private function read(AccountingViewer $viewer, object $settings, mixed $input): array
    {
        if (! $viewer->isAccountant) {
            return ['status' => $viewer->seesCompanyBooks() ? 'denied' : 'inaccessible'];
        }
        if ($this->bank($viewer->companyId) === null) {
            return ['status' => 'wrongState'];
        }
        if (! AccountingInput::has($input, ['id', 'fromDate', 'toDate', 'openingMinor', 'closingMinor', 'lines']) || ! AccountingInput::uuid($input['id']) || ! self::signed($input['openingMinor'], true)
            || ! self::signed($input['closingMinor'], true) || ! is_array($input['lines']) || ! array_is_list($input['lines']) || $input['lines'] === [] || count($input['lines']) > 2000) {
            return ['status' => 'invalid'];
        }
        $from = AccountingInput::date($input['fromDate']);
        $to = AccountingInput::pastDate($input['toDate']);
        if ($from === null || $to === null || $from > $to) {
            return ['status' => 'invalid'];
        }
        $rows = [];
        $total = 0;
        foreach ($input['lines'] as $line) {
            $on = AccountingInput::has($line, ['on', 'description', 'reference', 'amountMinor']) ? AccountingInput::date($line['on']) : null;
            $description = $on === null ? false : AccountingInput::text($line['description'], 300);
            $reference = $on === null ? false : AccountingInput::text($line['reference'], 80);
            if ($on === null || $on < $from || $on > $to || $description === false || $reference === false || ! self::signed($line['amountMinor'], false)) {
                return ['status' => 'invalid'];
            }
            $total += $line['amountMinor'];
            $rows[] = ['on' => $on, 'description' => $description, 'reference' => $reference, 'amount' => $line['amountMinor']];
        }
        $difference = $input['closingMinor'] - $input['openingMinor'] - $total;
        if ($difference !== 0) {
            return ['status' => 'read', 'problem' => 'rowsDiffer', 'difference' => $difference, 'rows' => [], 'known' => 0, 'beforeStart' => 0, 'opening' => 0, 'from' => $from, 'startsLate' => false];
        }

        $kept = [];
        $beforeStart = 0;
        $times = [];
        $references = $this->references($viewer->companyId, (string) $settings->start_date);
        foreach ($rows as $row) {
            if ($row['on'] < $settings->start_date) {
                $beforeStart++;

                continue;
            }
            // The key never depends on which numbers are kept, so the same line has the same key in every later file.
            $words = AccountingInput::key((string) BankText::cut($row['description']).'|').'|'.AccountingInput::key((string) BankText::cut($row['reference']).'|');
            $same = $row['on'].'|'.$row['amount'].'|'.$words;
            $times[$same] = ($times[$same] ?? 0) + 1;
            $kept[] = ['id' => (string) Str::uuid(), 'line_number' => count($kept) + 1, 'line_date' => $row['on'], 'description' => BankText::cut($row['description'], $references),
                'reference' => BankText::cut($row['reference'], $references), 'amount_minor' => $row['amount'], 'line_key' => hash('sha256', $same.'|'.$times[$same])];
        }
        $seen = [];
        foreach (array_chunk(array_column($kept, 'line_key'), 500) as $keys) {
            $seen += array_flip(DB::table('accounting_bank_lines')->where('company_id', $viewer->companyId)->whereIn('line_key', $keys)->pluck('line_key')->all());
        }
        $new = array_values(array_filter($kept, static fn (array $row): bool => ! isset($seen[$row['line_key']])));
        $opening = $input['closingMinor'] - array_sum(array_column($new, 'amount_minor'));
        $last = DB::table('accounting_bank_statements')->where('company_id', $viewer->companyId)->orderByDesc('to_date')->first();
        $gap = $last === null ? 0 : $opening - (int) $last->closing_minor;
        $problem = match (true) {
            $new === [] => $beforeStart > 0 && $seen === [] ? 'beforeStart' : 'alreadyImported',
            $last !== null && $last->state !== 'confirmed' => 'statementOpen',
            $last !== null && $this->otherWords($viewer->companyId, $kept, $seen) => 'sameRows',
            $last !== null && ($gap !== 0 || $to <= $last->to_date) => 'statementGap',
            default => null,
        };

        return ['status' => 'read', 'problem' => $problem, 'difference' => $problem === 'statementGap' ? $gap : 0, 'rows' => $new, 'known' => count($seen), 'beforeStart' => $beforeStart, 'opening' => $opening,
            'from' => $new === [] ? $from : max($from, (string) $settings->start_date), 'startsLate' => $last === null && $from > $settings->start_date];
    }

    /**
     * Whether the file holds a saved row again in other words, for example the bank's English file after its Arabic one: for one
     * day and amount, the file must recognise every saved row before a further one counts as new.
     *
     * @param  list<array<string,mixed>>  $rows
     * @param  array<string,mixed>  $seen
     */
    private function otherWords(string $companyId, array $rows, array $seen): bool
    {
        $inFile = $known = [];
        foreach ($rows as $row) {
            $key = $row['line_date'].'|'.$row['amount_minor'];
            $inFile[$key] = ($inFile[$key] ?? 0) + 1;
            $known[$key] = ($known[$key] ?? 0) + (isset($seen[$row['line_key']]) ? 1 : 0);
        }
        $days = array_column($rows, 'line_date');
        $saved = DB::table('accounting_bank_lines')->where('company_id', $companyId)->whereBetween('line_date', [min($days), max($days)])
            ->groupBy('line_date', 'amount_minor')->get(['line_date', 'amount_minor', DB::raw('count(*) as rows_saved')]);
        foreach ($saved as $row) {
            $key = $row->line_date.'|'.$row->amount_minor;
            if (isset($inFile[$key]) && $known[$key] < min($inFile[$key], (int) $row->rows_saved)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Long references the company itself has on its payments: these may stay readable in the bank's words.
     *
     * @return array<string,true>
     */
    private function references(string $companyId, string $startDate): array
    {
        $found = [];
        foreach ($this->book->items($companyId, $startDate) as $item) {
            $found[(string) preg_replace('/\D/', '', AccountingInput::key((string) $item['reference']))] = true;
        }

        return $found;
    }

    /** @return array{id:string,company_id:string,item_date:string,party:string,reference:?string,amount_minor:int,created_at:mixed,updated_at:mixed}|null */
    private function openingInput(AccountingViewer $viewer, mixed $item, string $startDate): ?array
    {
        if (! AccountingInput::has($item, ['id', 'on', 'party', 'reference', 'amountMinor']) || ! AccountingInput::uuid($item['id']) || ! self::signed($item['amountMinor'], false)) {
            return null;
        }
        $on = AccountingInput::date($item['on']);
        $party = AccountingInput::text($item['party'], 160);
        $reference = AccountingInput::text($item['reference'], 80);
        if ($on === null || $on >= $startDate || ! is_string($party) || $reference === false
            || DB::table('accounting_bank_opening_items')->where('id', $item['id'])->where('company_id', '!=', $viewer->companyId)->exists()) {
            return null;
        }

        return ['id' => $item['id'], 'company_id' => $viewer->companyId, 'item_date' => $on, 'party' => (string) BankText::cut($party), 'reference' => BankText::cut($reference), 'amount_minor' => $item['amountMinor'],
            'created_at' => now(), 'updated_at' => now()];
    }

    /**
     * @param  BankItem  $item
     * @return array<string,mixed>
     */
    private static function openingRow(array $item): array
    {
        return ['id' => substr($item['key'], 8), 'on' => $item['on'], 'party' => $item['party'], 'reference' => $item['reference'], 'amountMinor' => $item['amountMinor']];
    }

    /** @return list<array{id:string,key:?string,nameAr:string,nameEn:string}> */
    private function enterAccounts(string $companyId): array
    {
        return DB::table('accounting_accounts')->where('company_id', $companyId)->where('is_active', true)
            ->where(fn ($query) => $query->where('cost_line', AccountingSetup::OFFICE_LINE)->orWhereIn('account_key', self::ENTER_KEYS))
            ->orderByRaw("account_key = 'bank-charges' DESC")->orderBy('sort_order')->get()
            ->map(static fn (object $row): array => ['id' => (string) $row->id, 'key' => $row->account_key, 'nameAr' => (string) $row->name_ar, 'nameEn' => (string) $row->name_en])->values()->all();
    }

    /**
     * Every recorded payment that is paired, with the state of its statement.
     *
     * @return array<string,string>
     */
    private function matched(string $companyId): array
    {
        return DB::table('accounting_bank_matches as pair')->join('accounting_bank_statements as statement', 'statement.id', '=', 'pair.statement_id')->where('pair.company_id', $companyId)
            ->pluck('statement.state', 'pair.book_key')->map(static fn (mixed $state): string => (string) $state)->all();
    }

    /** @param  Collection<int,stdClass>  $statements */
    private function mayChangeStart(Collection $statements): bool
    {
        return $statements->every(static fn (object $one): bool => $one->state === 'matching');
    }

    private function bank(string $companyId): ?object
    {
        return DB::table('accounting_bank_settings')->where('company_id', $companyId)->first();
    }

    private function find(AccountingViewer $viewer, string $id): ?object
    {
        return $viewer->seesCompanyBooks() ? DB::table('accounting_bank_statements')->where('id', $id)->where('company_id', $viewer->companyId)->first() : null;
    }

    /**
     * A contract that is no longer active is not in the list of places; it is still a contract.
     *
     * @param  array<string,array{kind:string}>  $places
     */
    private static function sees(AccountingViewer $viewer, array $places, ?string $placeId): bool
    {
        return $viewer->seesMoneyOf($placeId, $placeId !== null && ($places[$placeId]['kind'] ?? 'contract') === 'contract');
    }

    /** Whole piastres, in or out. */
    private static function signed(mixed $value, bool $zero): bool
    {
        return is_int($value) && abs($value) <= AccountingInput::MAX_MINOR && ($zero || $value !== 0);
    }
}
