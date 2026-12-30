<?php

namespace App\Modules\Accounting;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Part 4 of spec 370: the cash one person holds for small site costs. */
final readonly class PettyCash
{
    private const LIST_LIMIT = 200;

    public function __construct(
        private AccountingDesk $desk,
        private AccountingAccess $access,
        private AccountingPlaces $places,
        private AccountingEntries $entries,
        private AccountingFiles $files,
        private AccountingBills $bills,
    ) {}

    /** @return array<string,mixed> */
    public function index(User $user): array
    {
        $viewer = $this->desk->viewer($user);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }
        if ($this->desk->settings($viewer->companyId) === null) {
            return ['status' => $viewer->seesAnyMoney() ? 'notStarted' : 'inaccessible'];
        }
        $places = $this->places->all($viewer->companyId);
        $floats = $this->visibleFloats($viewer);
        $moves = DB::table('accounting_petty_moves')->whereIn('float_id', array_column($floats, 'id'))->orderByDesc('move_number')->get();
        $files = $this->files->listed($viewer->companyId, $moves->pluck('id')->all());
        $names = DB::table('customer_accounts')->where('company_id', $viewer->companyId)->pluck('label', 'id');
        $accounts = $viewer->isAccountant ? array_values(array_filter($this->bills->costAccounts($viewer->companyId), static fn (array $one): bool => $one['costLine'] !== AccountingSetup::OFFICE_LINE)) : [];
        $candidates = [];
        foreach ($viewer->isAccountant ? $places : [] as $place) {
            if ($place['kind'] === 'contract') {
                $candidates[] = ['placeId' => $place['id'], 'placeLabel' => $place['label'], 'people' => $this->access->sitePeople($viewer->companyId, $place['id'])];
            }
        }

        return ['status' => 'ready', 'result' => [
            'today' => AccountingInput::today(), 'canKeep' => $viewer->isAccountant, 'accounts' => $accounts, 'candidates' => $candidates,
            'floats' => array_map(function (object $float) use ($viewer, $places, $moves, $files, $names): array {
                $mine = $moves->where('float_id', $float->id);
                $isHolder = $float->holder_account_id === $viewer->accountId;

                return [
                    'id' => (string) $float->id, 'placeId' => (string) $float->place_id, 'placeLabel' => $places[$float->place_id]['label'] ?? '', 'holderName' => $names[$float->holder_account_id] ?? '',
                    'isHolder' => $isHolder, 'active' => (bool) $float->is_active, 'recordVersion' => (int) $float->record_version, ...$this->sums($mine->all()),
                    'moves' => $mine->take(self::LIST_LIMIT)->map(static fn (object $move): array => [
                        'id' => (string) $move->id, 'number' => (int) $move->move_number, 'kind' => $move->kind, 'state' => $move->state, 'on' => $move->moved_on, 'amountMinor' => (int) $move->amount_minor,
                        'expectedMinor' => $move->expected_minor === null ? null : (int) $move->expected_minor, 'description' => $move->description, 'reference' => $move->reference, 'reason' => $move->reason,
                        'enteredBy' => $names[$move->entered_by_account_id] ?? null, 'files' => $files[$move->id] ?? [], 'recordVersion' => (int) $move->record_version,
                        'can' => [
                            'decide' => $viewer->isAccountant && $move->state === 'waiting' && ! $isHolder && $move->entered_by_account_id !== $viewer->accountId,
                            'addFile' => $isHolder && $move->kind === 'receipt' && $move->state === 'waiting',
                        ],
                    ])->values()->all(),
                ];
            }, $floats),
        ]];
    }

    /** @return array<string,mixed> */
    public function openFloat(User $user, mixed $input): array
    {
        return $this->desk->command($user, function (AccountingViewer $viewer) use ($input): array {
            if (! $viewer->isAccountant) {
                return ['status' => 'denied'];
            }
            if (! AccountingInput::has($input, ['placeId', 'holderAccountId']) || ! AccountingInput::uuid($input['placeId']) || ! AccountingInput::uuid($input['holderAccountId'])
                || ($this->places->all($viewer->companyId)[$input['placeId']]['kind'] ?? null) !== 'contract'
                || ! in_array($input['holderAccountId'], array_column($this->access->sitePeople($viewer->companyId, $input['placeId']), 'id'), true)) {
                return ['status' => 'invalid'];
            }
            $id = (string) Str::uuid();
            if (DB::table('accounting_floats')->insertOrIgnore(['id' => $id, 'company_id' => $viewer->companyId, 'place_id' => $input['placeId'], 'holder_account_id' => $input['holderAccountId'], 'created_at' => now(), 'updated_at' => now()]) !== 1) {
                return ['status' => 'duplicateFloat'];
            }
            $this->desk->record($viewer, 'float', $id, 'opened');

            return AccountingDesk::saved($id, 1);
        });
    }

    /**
     * Closes a float with nothing in hand, or opens it again.
     *
     * @return array<string,mixed>
     */
    public function changeFloat(User $user, string $floatId, mixed $input): array
    {
        return $this->desk->command($user, function (AccountingViewer $viewer) use ($floatId, $input): array {
            $float = $this->float($viewer, $floatId);
            if ($float === null) {
                return ['status' => 'inaccessible'];
            }
            if (! $viewer->isAccountant) {
                return ['status' => 'denied'];
            }
            if (! AccountingInput::has($input, ['active', 'recordVersion']) || ! is_bool($input['active'])) {
                return ['status' => 'invalid'];
            }
            if ($input['recordVersion'] !== (int) $float->record_version) {
                return ['status' => 'conflict'];
            }
            $moves = DB::table('accounting_petty_moves')->where('float_id', $float->id)->get();
            if (! $input['active'] && ($this->sums($moves->all())['inHandMinor'] !== 0 || $moves->where('state', 'waiting')->isNotEmpty())) {
                return ['status' => 'floatInUse'];
            }
            DB::table('accounting_floats')->where('id', $float->id)->update(['is_active' => $input['active'], 'record_version' => $input['recordVersion'] + 1, 'updated_at' => now()]);
            $this->desk->record($viewer, 'float', (string) $float->id, $input['active'] ? 'opened' : 'closed');

            return AccountingDesk::saved((string) $float->id, $input['recordVersion'] + 1);
        });
    }

    /**
     * top-up and return are written by the Accountant and are done at once; a top-up written by the holder is a request.
     * receipt and count are written by the holder.
     *
     * @return array<string,mixed>
     */
    public function add(User $user, string $floatId, mixed $input): array
    {
        return $this->desk->command($user, function (AccountingViewer $viewer) use ($floatId, $input): array {
            $float = $this->float($viewer, $floatId);
            if ($float === null) {
                return ['status' => 'inaccessible'];
            }
            if (! AccountingInput::has($input, ['id', 'kind', 'on', 'amountMinor', 'description', 'reference', 'savedOnSiteAt']) || ! AccountingInput::uuid($input['id'])
                || ! in_array($input['kind'], ['top-up', 'return', 'receipt', 'count'], true) || ! AccountingInput::minor($input['amountMinor'], $input['kind'] === 'count' ? 0 : 1)) {
                return ['status' => 'invalid'];
            }
            $kind = $input['kind'];
            $isHolder = $float->holder_account_id === $viewer->accountId;
            $isKeeper = $viewer->isAccountant && ! $isHolder;
            if (! ($isHolder && $kind !== 'return') && ! ($isKeeper && in_array($kind, ['top-up', 'return'], true))) {
                return ['status' => 'denied'];
            }
            $description = AccountingInput::text($input['description'], 200);
            $reference = AccountingInput::text($input['reference'], 80);
            $savedAt = AccountingInput::savedAt($input['savedOnSiteAt']);
            $on = AccountingInput::pastDate($input['on']);
            if ($description === false || $reference === false || $savedAt === false || $on === null || ($kind === 'receipt' && $description === null)) {
                return ['status' => 'invalid'];
            }
            $before = DB::table('accounting_petty_moves')->where('id', $input['id'])->first();
            if ($before !== null) {
                // The phone may send the same receipt again after a lost answer.
                return $before->float_id === $float->id && $before->entered_by_account_id === $viewer->accountId && (int) $before->amount_minor === $input['amountMinor'] && $before->kind === $kind
                    ? AccountingDesk::saved((string) $before->id, (int) $before->record_version) : ['status' => 'conflict'];
            }
            if (! $float->is_active) {
                return ['status' => 'wrongState'];
            }
            $inHand = $this->sums(DB::table('accounting_petty_moves')->where('float_id', $float->id)->get()->all())['inHandMinor'];
            if ($kind === 'return' && $input['amountMinor'] > $inHand) {
                return ['status' => 'tooMuch'];
            }
            $isDone = $isKeeper || $kind === 'count';
            DB::table('accounting_petty_moves')->insert([
                'id' => $input['id'], 'float_id' => $float->id, 'company_id' => $viewer->companyId, 'move_number' => 1 + (int) DB::table('accounting_petty_moves')->where('float_id', $float->id)->max('move_number'),
                'kind' => $kind, 'state' => $isDone ? 'done' : 'waiting', 'moved_on' => $on, 'amount_minor' => $input['amountMinor'], 'expected_minor' => $kind === 'count' ? $inHand : null,
                'description' => $description, 'reference' => $reference, 'entered_by_account_id' => $viewer->accountId, 'saved_on_site_at' => $savedAt, 'created_at' => now(), 'updated_at' => now(),
            ]);
            if ($isKeeper) {
                $this->writeCash($viewer, $float, $input['id'], $kind, $on, $reference, $input['amountMinor']);
            }
            $this->desk->record($viewer, 'petty', $input['id'], $kind);

            return AccountingDesk::saved($input['id'], 1);
        });
    }

    /**
     * The Accountant approves or refuses a receipt, or gives or refuses a top-up that was asked for.
     *
     * @return array<string,mixed>
     */
    public function decide(User $user, string $moveId, string $step, mixed $input): array
    {
        return $this->desk->command($user, function (AccountingViewer $viewer) use ($moveId, $step, $input): array {
            $move = DB::table('accounting_petty_moves')->where('id', $moveId)->where('company_id', $viewer->companyId)->first();
            $float = $move === null ? null : $this->float($viewer, (string) $move->float_id);
            if ($move === null || $float === null) {
                return ['status' => 'inaccessible'];
            }
            if (! $viewer->isAccountant) {
                return ['status' => 'denied'];
            }
            if (! AccountingInput::has($input, ['recordVersion', 'accountId', 'on', 'reference', 'reason'])) {
                return ['status' => 'invalid'];
            }
            $reason = AccountingInput::text($input['reason'], 300);
            $reference = AccountingInput::text($input['reference'], 80);
            if ($reason === false || $reference === false) {
                return ['status' => 'invalid'];
            }
            if ($float->holder_account_id === $viewer->accountId || $move->entered_by_account_id === $viewer->accountId) {
                return ['status' => 'ownRecord'];
            }
            if ($move->state !== 'waiting') {
                return ['status' => 'wrongState'];
            }
            if ($input['recordVersion'] !== (int) $move->record_version) {
                return ['status' => 'conflict'];
            }
            $values = ['decided_by_account_id' => $viewer->accountId, 'decided_at' => now(), 'reason' => $reason, 'record_version' => (int) $move->record_version + 1, 'updated_at' => now()];
            if ($step === 'refuse') {
                if ($reason === null) {
                    return ['status' => 'reasonNeeded'];
                }
                $values['state'] = 'refused';
            } elseif ($move->kind === 'receipt') {
                $account = is_string($input['accountId']) ? DB::table('accounting_accounts')->where('id', $input['accountId'])->where('company_id', $viewer->companyId)
                    ->whereIn('cost_line', AccountingSetup::PROJECT_LINES)->where('is_active', true)->first() : null;
                if ($account === null) {
                    return ['status' => 'invalid'];
                }
                if ($reason === null && $this->files->owners('petty', [(string) $move->id]) === []) {
                    return ['status' => 'reasonNeeded'];
                }
                $accounts = $this->entries->accounts($viewer->companyId);
                $this->entries->write($viewer->companyId, AccountingEntries::draft((string) $float->place_id, (string) $move->moved_on, 'petty-receipt', 'petty:'.$move->id, (string) $move->move_number, $move->description, [
                    [(string) $account->id, (int) $move->amount_minor, 0], [$accounts['petty'], 0, (int) $move->amount_minor],
                ]));
                $values += ['state' => 'done', 'account_id' => $account->id];
            } else {
                $on = AccountingInput::pastDate($input['on']);
                if ($on === null) {
                    return ['status' => 'invalid'];
                }
                $this->writeCash($viewer, $float, (string) $move->id, 'top-up', $on, $reference, (int) $move->amount_minor);
                $values += ['state' => 'done', 'moved_on' => $on, 'reference' => $reference];
            }
            DB::table('accounting_petty_moves')->where('id', $move->id)->update($values);
            $this->desk->record($viewer, 'petty', (string) $move->id, $step === 'refuse' ? 'refused' : 'approved', $reason);

            return AccountingDesk::saved((string) $move->id, (int) $move->record_version + 1);
        });
    }

    /** A float this person may see: the Accountant, those who see the contract's money, and the holder. */
    public function float(AccountingViewer $viewer, string $floatId): ?object
    {
        foreach ($this->visibleFloats($viewer) as $float) {
            if ($float->id === $floatId) {
                return $float;
            }
        }

        return null;
    }

    /** @return list<object> */
    public function visibleFloats(AccountingViewer $viewer): array
    {
        return DB::table('accounting_floats')->where('company_id', $viewer->companyId)->orderByDesc('is_active')->orderBy('created_at')->get()
            ->filter(static fn (object $float): bool => $viewer->seesMoneyOf((string) $float->place_id, true)
                || ($float->holder_account_id === $viewer->accountId && in_array($float->place_id, $viewer->siteContracts, true)))->values()->all();
    }

    /**
     * @param  array<array-key,object>  $moves
     * @return array{givenMinor:int,spentMinor:int,waitingMinor:int,inHandMinor:int}
     */
    public function sums(array $moves): array
    {
        $given = $spent = $waiting = 0;
        foreach ($moves as $move) {
            $amount = (int) $move->amount_minor;
            if ($move->state === 'done' && $move->kind === 'top-up') {
                $given += $amount;
            } elseif ($move->state === 'done' && $move->kind === 'return') {
                $given -= $amount;
            } elseif ($move->kind === 'receipt' && $move->state === 'done') {
                $spent += $amount;
            } elseif ($move->kind === 'receipt' && $move->state === 'waiting') {
                $waiting += $amount;
            }
        }

        return ['givenMinor' => $given, 'spentMinor' => $spent, 'waitingMinor' => $waiting, 'inHandMinor' => $given - $spent - $waiting];
    }

    private function writeCash(AccountingViewer $viewer, object $float, string $moveId, string $kind, string $on, ?string $reference, int $amount): void
    {
        $accounts = $this->entries->accounts($viewer->companyId);
        [$to, $from] = $kind === 'top-up' ? ['petty', 'bank'] : ['bank', 'petty'];
        $holder = DB::table('customer_accounts')->where('id', $float->holder_account_id)->value('label');
        $this->entries->write($viewer->companyId, AccountingEntries::draft((string) $float->place_id, $on, 'petty-'.$kind, 'petty:'.$moveId, $reference, $holder, [[$accounts[$to], $amount, 0], [$accounts[$from], 0, $amount]]));
    }
}
