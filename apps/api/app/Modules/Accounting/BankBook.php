<?php

namespace App\Modules\Accounting;

use Illuminate\Support\Facades\DB;

/**
 * The bank account as the company's own books hold it (spec 384): every entry that touches the bank, and the money of
 * clients that no monthly file holds yet. Money out is negative.
 *
 * @phpstan-type BankItem array{key:string,on:string,kind:string,placeId:?string,party:?string,reference:?string,amountMinor:int,undoneOn:?string}
 */
final readonly class BankBook
{
    public function __construct(private MoneyDue $due) {}

    /**
     * What may be found on a statement, by key. An undone payment keeps its day of undoing, so an earlier day still knows it.
     *
     * @return array<string,BankItem>
     */
    public function items(string $companyId, string $startDate): array
    {
        $items = [];
        foreach (DB::table('accounting_bank_opening_items')->where('company_id', $companyId)->orderBy('item_date')->orderBy('id')->get() as $row) {
            $items['opening:'.$row->id] = self::item('opening:'.$row->id, (string) $row->item_date, 'opening', null, $row->party, $row->reference, (int) $row->amount_minor);
        }
        $undone = [];
        $rows = DB::table('accounting_entry_lines as line')->join('accounting_entries as entry', 'entry.id', '=', 'line.entry_id')->join('accounting_accounts as account', 'account.id', '=', 'line.account_id')
            ->where('line.company_id', $companyId)->where('account.account_key', 'bank')->where('entry.entry_date', '>=', $startDate)
            ->groupBy('entry.id', 'entry.source_key', 'entry.entry_date', 'entry.kind', 'entry.place_id', 'entry.party', 'entry.reference')->orderBy('entry.entry_date')->orderBy('entry.source_key')
            ->get(['entry.source_key', 'entry.entry_date', 'entry.kind', 'entry.place_id', 'entry.party', 'entry.reference',
                DB::raw('CAST(SUM(line.debit_minor) AS SIGNED) - CAST(SUM(line.credit_minor) AS SIGNED) as total')]);
        foreach ($rows as $row) {
            $key = (string) $row->source_key;
            if (str_starts_with($key, 'reversal:')) {
                $undone[substr($key, 9)] = (string) $row->entry_date;

                continue;
            }
            $items[$key] = self::item($key, (string) $row->entry_date, (string) $row->kind, $row->place_id, $row->party, $row->reference, (int) $row->total);
        }
        foreach ($this->due->bankReceipts($companyId) as $one) {
            if (! isset($items[$one['key']]) && $one['on'] >= $startDate) {
                $items[$one['key']] = self::item($one['key'], $one['on'], $one['kind'], $one['placeId'], $one['party'], $one['reference'], $one['amountMinor']);
            }
        }
        foreach ($undone as $key => $on) {
            if (isset($items[$key])) {
                $items[$key]['undoneOn'] = $on;
            }
        }

        return $items;
    }

    /**
     * The balance of the books at the end of a day.
     *
     * @param  array<string,BankItem>  $items
     */
    public static function balance(int $openingMinor, array $items, string $day): int
    {
        foreach ($items as $item) {
            // What waited at the start is inside the starting balance already.
            if ($item['kind'] !== 'opening' && self::holds($item, $day)) {
                $openingMinor += $item['amountMinor'];
            }
        }

        return $openingMinor;
    }

    /** @param  BankItem  $item */
    public static function holds(array $item, string $day): bool
    {
        return $item['on'] <= $day && ($item['undoneOn'] === null || $item['undoneOn'] > $day);
    }

    /** @return BankItem */
    private static function item(string $key, string $on, string $kind, ?string $placeId, ?string $party, ?string $reference, int $amount): array
    {
        return ['key' => $key, 'on' => $on, 'kind' => $kind, 'placeId' => $placeId, 'party' => $party, 'reference' => $reference, 'amountMinor' => $amount, 'undoneOn' => null];
    }
}
