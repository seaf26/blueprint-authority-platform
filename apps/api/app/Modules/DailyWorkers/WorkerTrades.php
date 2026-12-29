<?php

namespace App\Modules\DailyWorkers;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** A company's own list of trades, in Arabic and English, beginning with a starter set (spec 373). Decides no access. */
final readonly class WorkerTrades
{
    /** @return list<array{id:string,nameAr:?string,nameEn:?string}> */
    public function all(string $companyId): array
    {
        if (! DB::table('company_worker_trades')->where('company_id', $companyId)->whereNotNull('code')->exists()) {
            $this->addStarterSet($companyId);
        }

        return DB::table('company_worker_trades')->where('company_id', $companyId)->orderBy('position')->orderBy('created_at')->orderBy('id')->get(['id', 'name_ar', 'name_en'])
            ->map(static fn (object $trade): array => ['id' => (string) $trade->id, 'nameAr' => $trade->name_ar, 'nameEn' => $trade->name_en])->all();
    }

    public function exists(string $companyId, string $tradeId): bool
    {
        return DB::table('company_worker_trades')->where('company_id', $companyId)->where('id', $tradeId)->exists();
    }

    /** False when the company already has a trade by that name. */
    public function add(string $companyId, string $accountId, ?string $nameAr, ?string $nameEn): bool
    {
        $this->all($companyId);

        return DB::transaction(function () use ($companyId, $accountId, $nameAr, $nameEn): bool {
            DB::table('companies')->where('id', $companyId)->lockForUpdate()->first(['id']);
            foreach (['name_ar' => $nameAr, 'name_en' => $nameEn] as $column => $name) {
                if ($name !== null && DB::table('company_worker_trades')->where('company_id', $companyId)->where($column, $name)->exists()) {
                    return false;
                }
            }
            DB::table('company_worker_trades')->insert([
                'id' => (string) Str::uuid(), 'company_id' => $companyId, 'code' => null, 'name_ar' => $nameAr, 'name_en' => $nameEn,
                'position' => 1000, 'created_by_account_id' => $accountId, 'created_at' => now(), 'updated_at' => now(),
            ]);

            return true;
        });
    }

    private function addStarterSet(string $companyId): void
    {
        $rows = [];
        foreach (WorkerValues::STARTER_TRADES as $code => [$ar, $en]) {
            $rows[] = [
                'id' => (string) Str::uuid(), 'company_id' => $companyId, 'code' => $code, 'name_ar' => $ar, 'name_en' => $en,
                'position' => count($rows) + 1, 'created_by_account_id' => null, 'created_at' => now(), 'updated_at' => now(),
            ];
        }
        // Two people opening the page at once: the second set is ignored, line by line.
        DB::table('company_worker_trades')->insertOrIgnore($rows);
    }
}
