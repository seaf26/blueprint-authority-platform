<?php

namespace App\Modules\Accounting;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Part 6 of spec 370: the file of ready entries for the system that holds the company's official books. */
final readonly class MonthlyFile
{
    public function __construct(private AccountingDesk $desk, private AccountingPlaces $places, private AccountingEntries $entries, private MoneyDue $due) {}

    /**
     * The files made so far, and what the next one would hold.
     *
     * @return array<string,mixed>
     */
    public function index(User $user, mixed $month): array
    {
        $viewer = $this->desk->viewer($user);
        if ($viewer === null || ! $viewer->seesCompanyBooks()) {
            return ['status' => 'inaccessible'];
        }
        $settings = $this->desk->settings($viewer->companyId);
        if ($settings === null) {
            return ['status' => 'notStarted'];
        }
        $month ??= substr(AccountingInput::today(), 0, 7);
        if (! $this->isMonth($month, $settings)) {
            return ['status' => 'invalid'];
        }
        $names = DB::table('customer_accounts')->where('company_id', $viewer->companyId)->pluck('label', 'id');
        $files = DB::table('accounting_exports')->where('company_id', $viewer->companyId)->orderByDesc('file_number')->limit(100)->get()->map(static fn (object $file): array => [
            'id' => (string) $file->id, 'number' => (int) $file->file_number, 'month' => $file->month, 'entries' => (int) $file->entry_count, 'totalMinor' => (int) $file->total_minor,
            'madeBy' => $names[$file->made_by_account_id] ?? null, 'madeAt' => AccountingDesk::at($file->made_at), 'importedAt' => $file->imported_at === null ? null : AccountingDesk::at($file->imported_at),
        ])->values()->all();

        // A Director sees which months were sent. The entries hold every project's costs, so they are the Accountant's.
        return ['status' => 'ready', 'result' => ['month' => $month, 'firstMonth' => substr((string) $settings->start_date, 0, 7), 'thisMonth' => substr(AccountingInput::today(), 0, 7),
            'canMake' => $viewer->isAccountant, 'files' => $files, 'next' => $viewer->isAccountant ? $this->next($viewer->companyId, $settings, $month) : null]];
    }

    /**
     * Locks the entries on the screen into a file.
     *
     * @return array<string,mixed>
     */
    public function make(User $user, mixed $input): array
    {
        return $this->desk->command($user, function (AccountingViewer $viewer, object $settings) use ($input): array {
            if (! $viewer->isAccountant) {
                return ['status' => $viewer->seesCompanyBooks() ? 'denied' : 'inaccessible'];
            }
            if (! AccountingInput::has($input, ['month', 'entries', 'totalMinor']) || ! $this->isMonth($input['month'], $settings)) {
                return ['status' => 'invalid'];
            }
            $next = $this->next($viewer->companyId, $settings, $input['month']);
            if ($next['entries'] === []) {
                return ['status' => 'nothingToSend'];
            }
            // What is locked is exactly what the person was looking at.
            if ($input['entries'] !== count($next['entries']) || $input['totalMinor'] !== $next['totalMinor']) {
                return ['status' => 'conflict'];
            }
            if (! $next['listApproved'] || $next['withoutCode'] !== [] || $next['unsplit'] > 0) {
                return ['status' => 'notReady'];
            }
            [$from, $until] = $this->range($settings, $input['month']);
            foreach ($this->due->unsentEntries($viewer->companyId, $from, $until) as $entry) {
                $this->entries->write($viewer->companyId, $entry);
            }
            $id = (string) Str::uuid();
            DB::table('accounting_exports')->insert(['id' => $id, 'company_id' => $viewer->companyId, 'file_number' => 1 + (int) DB::table('accounting_exports')->where('company_id', $viewer->companyId)->max('file_number'),
                'month' => $input['month'], 'entry_count' => count($next['entries']), 'total_minor' => $next['totalMinor'], 'made_by_account_id' => $viewer->accountId, 'made_at' => now()]);
            $locked = DB::table('accounting_entries')->where('company_id', $viewer->companyId)->whereNull('export_id')->whereBetween('entry_date', [$from, $until])->update(['export_id' => $id]);
            if ($locked !== count($next['entries'])) {
                throw new \LogicException('The file does not hold the entries that were shown.');
            }
            foreach (DB::table('accounting_accounts')->where('company_id', $viewer->companyId)->get() as $account) {
                DB::table('accounting_entry_lines')->where('account_id', $account->id)->whereIn('entry_id', DB::table('accounting_entries')->where('export_id', $id)->select('id'))
                    ->update(['sent_code' => $account->code, 'sent_name_ar' => $account->name_ar, 'sent_name_en' => $account->name_en]);
            }
            $this->desk->record($viewer, 'file', $id, 'made');

            return AccountingDesk::saved($id, 1);
        });
    }

    /**
     * The rows of a file that was made: the same every time.
     *
     * @return array<string,mixed>
     */
    public function show(User $user, string $fileId): array
    {
        $viewer = $this->desk->viewer($user);
        $file = $viewer === null || ! $viewer->isAccountant ? null : DB::table('accounting_exports')->where('id', $fileId)->where('company_id', $viewer->companyId)->first();
        if ($viewer === null || $file === null) {
            return ['status' => 'inaccessible'];
        }
        $places = $this->places->all($viewer->companyId);
        $lines = [];
        foreach (DB::table('accounting_entry_lines as line')->join('accounting_entries as entry', 'entry.id', '=', 'line.entry_id')->where('entry.export_id', $file->id)->orderBy('line.id')->get(['line.*']) as $line) {
            $lines[$line->entry_id][] = ['code' => $line->sent_code, 'nameAr' => $line->sent_name_ar, 'nameEn' => $line->sent_name_en, 'debitMinor' => (int) $line->debit_minor, 'creditMinor' => (int) $line->credit_minor];
        }
        $entries = [];
        foreach (DB::table('accounting_entries')->where('export_id', $file->id)->orderBy('entry_date')->orderBy('source_key')->get() as $entry) {
            $entries[] = ['date' => $entry->entry_date, 'kind' => $entry->kind, 'reference' => $entry->reference, 'party' => $entry->party,
                'place' => $entry->place_id === null ? null : ($places[$entry->place_id]['label'] ?? null), 'lines' => $lines[$entry->id] ?? []];
        }

        return ['status' => 'ready', 'result' => ['id' => (string) $file->id, 'number' => (int) $file->file_number, 'month' => $file->month, 'totalMinor' => (int) $file->total_minor, 'entries' => $entries]];
    }

    /**
     * The Accountant says the file is in the company's own system.
     *
     * @return array<string,mixed>
     */
    public function imported(User $user, string $fileId): array
    {
        return $this->desk->command($user, function (AccountingViewer $viewer) use ($fileId): array {
            $file = $viewer->isAccountant ? DB::table('accounting_exports')->where('id', $fileId)->where('company_id', $viewer->companyId)->first() : null;
            if ($file === null) {
                return ['status' => 'inaccessible'];
            }
            if ($file->imported_at === null) {
                DB::table('accounting_exports')->where('id', $file->id)->update(['imported_at' => now(), 'imported_by_account_id' => $viewer->accountId]);
                $this->desk->record($viewer, 'file', (string) $file->id, 'imported');
            }

            return AccountingDesk::saved((string) $file->id, 2);
        });
    }

    /** @return array{entries:list<array<string,mixed>>,totalMinor:int,listApproved:bool,withoutCode:list<array{id:string,nameAr:string,nameEn:string}>,unsplit:int} */
    private function next(string $companyId, object $settings, string $month): array
    {
        [$from, $until] = $this->range($settings, $month);
        $rows = DB::table('accounting_entries')->where('company_id', $companyId)->whereNull('export_id')->whereBetween('entry_date', [$from, $until])->get();
        $lines = $rows->isEmpty() ? collect() : DB::table('accounting_entry_lines')->whereIn('entry_id', $rows->pluck('id'))->get()->groupBy('entry_id');
        $entries = [...$rows->map(static fn (object $row): array => ['placeId' => $row->place_id, 'date' => $row->entry_date, 'kind' => $row->kind, 'sourceKey' => $row->source_key, 'reference' => $row->reference, 'party' => $row->party,
            'lines' => $lines->get($row->id, collect())->map(static fn (object $line): array => [(string) $line->account_id, (int) $line->debit_minor, (int) $line->credit_minor])->values()->all()])->all(),
            ...$this->due->unsentEntries($companyId, $from, $until)];
        usort($entries, static fn (array $a, array $b): int => [$a['date'], $a['sourceKey']] <=> [$b['date'], $b['sourceKey']]);
        $places = $this->places->all($companyId);
        $used = [];
        $shown = [];
        foreach ($entries as $entry) {
            foreach ($entry['lines'] as $line) {
                $used[$line[0]] = true;
            }
            $shown[] = ['date' => $entry['date'], 'kind' => $entry['kind'], 'reference' => $entry['reference'], 'party' => $entry['party'],
                'place' => $entry['placeId'] === null ? null : ($places[$entry['placeId']]['label'] ?? null), 'totalMinor' => array_sum(array_column($entry['lines'], 1))];
        }

        return [
            'entries' => $shown, 'totalMinor' => array_sum(array_column($shown, 'totalMinor')), 'listApproved' => $settings->list_approved_at !== null,
            'withoutCode' => DB::table('accounting_accounts')->where('company_id', $companyId)->whereIn('id', array_keys($used))->whereNull('code')->orderBy('sort_order')->get()
                ->map(static fn (object $row): array => ['id' => (string) $row->id, 'nameAr' => $row->name_ar, 'nameEn' => $row->name_en])->values()->all(),
            'unsplit' => $this->due->unsplit($companyId, $from, $until),
        ];
    }

    private function isMonth(mixed $month, object $settings): bool
    {
        return is_string($month) && preg_match('/^20\d{2}-(0[1-9]|1[0-2])$/', $month) === 1
            && $month >= substr((string) $settings->start_date, 0, 7) && $month <= substr(AccountingInput::today(), 0, 7);
    }

    /**
     * From the start date, so an entry that came late still goes, in the next file. Never past today: a dated cheque waits for its day.
     *
     * @return array{0:string,1:string}
     */
    private function range(object $settings, string $month): array
    {
        return [(string) $settings->start_date, min(date('Y-m-t', (int) strtotime($month.'-01')), AccountingInput::today())];
    }
}
