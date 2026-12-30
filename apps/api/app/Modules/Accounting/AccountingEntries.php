<?php

namespace App\Modules\Accounting;

use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use LogicException;

/**
 * The only writer of entries (spec 370). An entry has two equal sides, is written in the same transaction as the step
 * that caused it, and is never edited: a mistake is answered with the opposite entry.
 */
final readonly class AccountingEntries
{
    /** @return array<string,string> account key => account id */
    public function accounts(string $companyId): array
    {
        return DB::table('accounting_accounts')->where('company_id', $companyId)->whereNotNull('account_key')->pluck('id', 'account_key')
            ->map(static fn (mixed $id): string => (string) $id)->all();
    }

    /**
     * @param  list<array{0:string,1:int,2:int}>  $lines  account id, debit, credit; lines of zero are left out
     * @return array{placeId:?string,date:string,kind:string,sourceKey:string,reference:?string,party:?string,lines:list<array{0:string,1:int,2:int}>}
     */
    public static function draft(?string $placeId, string $date, string $kind, string $sourceKey, ?string $reference, ?string $party, array $lines): array
    {
        $lines = array_values(array_filter($lines, static fn (array $line): bool => $line[1] !== 0 || $line[2] !== 0));
        $debit = array_sum(array_column($lines, 1));
        if ($lines === [] || $debit !== array_sum(array_column($lines, 2))) {
            throw new LogicException("The two sides of the entry {$sourceKey} differ.");
        }

        return ['placeId' => $placeId, 'date' => $date, 'kind' => $kind, 'sourceKey' => $sourceKey, 'reference' => $reference, 'party' => $party, 'lines' => $lines];
    }

    /** @param  array{placeId:?string,date:string,kind:string,sourceKey:string,reference:?string,party:?string,lines:list<array{0:string,1:int,2:int}>}  $entry */
    public function write(string $companyId, array $entry): string
    {
        $id = (string) Str::uuid();
        DB::table('accounting_entries')->insert([
            'id' => $id, 'company_id' => $companyId, 'place_id' => $entry['placeId'], 'entry_date' => $entry['date'], 'kind' => $entry['kind'],
            'source_key' => $entry['sourceKey'], 'reference' => $entry['reference'], 'party' => $entry['party'], 'export_id' => null, 'created_at' => now(),
        ]);
        DB::table('accounting_entry_lines')->insert(array_map(static fn (array $line): array => [
            'entry_id' => $id, 'company_id' => $companyId, 'place_id' => $entry['placeId'], 'account_id' => $line[0], 'debit_minor' => $line[1], 'credit_minor' => $line[2],
        ], $entry['lines']));

        return $id;
    }

    /** Writes the opposite of an entry, dated today, or on the entry's own day when that is still to come (a dated cheque). */
    public function reverse(string $companyId, string $sourceKey): void
    {
        $entry = DB::table('accounting_entries')->where('company_id', $companyId)->where('source_key', $sourceKey)->first();
        if ($entry === null) {
            throw new LogicException("There is no entry {$sourceKey} to reverse.");
        }
        $lines = DB::table('accounting_entry_lines')->where('entry_id', $entry->id)->orderBy('id')->get()
            ->map(static fn (object $line): array => [(string) $line->account_id, (int) $line->credit_minor, (int) $line->debit_minor])->values()->all();
        $this->write($companyId, self::draft($entry->place_id, max(AccountingInput::today(), (string) $entry->entry_date), 'reversal', 'reversal:'.$sourceKey, $entry->reference, $entry->party, $lines));
    }

    /**
     * What each cost line of the given places has cost so far.
     *
     * @param  list<string>  $placeIds
     * @return array<string,array<string,int>> place id => cost line => amount
     */
    public function spent(string $companyId, array $placeIds): array
    {
        $spent = [];
        /** @var Collection<int,object> $rows */
        $rows = $placeIds === [] ? collect() : DB::table('accounting_entry_lines as line')->join('accounting_accounts as account', 'account.id', '=', 'line.account_id')
            ->where('line.company_id', $companyId)->whereIn('line.place_id', $placeIds)->where('account.group_name', 'cost')
            ->groupBy('line.place_id', 'account.cost_line')
            ->get(['line.place_id', 'account.cost_line', DB::raw('CAST(SUM(line.debit_minor) AS SIGNED) - CAST(SUM(line.credit_minor) AS SIGNED) as total')]);
        foreach ($rows as $row) {
            $spent[(string) $row->place_id][(string) $row->cost_line] = (int) $row->total;
        }

        return $spent;
    }
}
