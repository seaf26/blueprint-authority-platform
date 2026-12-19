<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * One-off fill of missing Arabic and English names and descriptions on one company's rate library items (spec 359).
 *
 * It only fills a field that is blank in the database; text that is already there is never overwritten. Rows are
 * matched by item code inside the given company. Without --apply it is a dry run that writes nothing.
 */
class FillRateItemTranslations extends Command
{
    protected $signature = 'company-rates:fill-translations
        {companyId : The company UUID that owns the rate items}
        {file : CSV file with the header: code,name_ar,name_en,description_ar,description_en}
        {--apply : Write the changes. Without this flag nothing is written.}';

    protected $description = 'Fill blank Arabic/English names and descriptions on a company rate library from a CSV (dry run unless --apply).';

    /** Column name => maximum length, matching the database columns. */
    private const FIELDS = [
        'name_ar' => 200,
        'name_en' => 200,
        'description_ar' => 300,
        'description_en' => 300,
    ];

    public function handle(): int
    {
        $companyId = (string) $this->argument('companyId');
        $path = (string) $this->argument('file');

        if (! is_file($path) || ! is_readable($path)) {
            $this->error("File not found or not readable: {$path}");

            return self::FAILURE;
        }

        $rows = $this->readCsv($path);
        if ($rows === null) {
            return self::FAILURE;
        }

        $items = DB::table('company_rate_items')
            ->where('company_id', $companyId)
            ->whereIn('code', array_keys($rows))
            ->get(['id', 'code', 'record_version', ...array_keys(self::FIELDS)])
            ->keyBy('code');

        $changes = [];
        $counts = ['filled' => 0, 'kept' => 0, 'too_long' => 0, 'missing_item' => 0, 'unchanged' => 0];

        foreach ($rows as $code => $values) {
            $item = $items->get($code);
            if ($item === null) {
                $counts['missing_item']++;
                $this->warn("No item with code {$code} in this company.");

                continue;
            }

            $update = [];
            foreach (self::FIELDS as $field => $max) {
                $new = $values[$field] ?? '';
                if ($new === '') {
                    continue;
                }
                if (trim((string) $item->{$field}) !== '') {
                    $counts['kept']++;

                    continue;
                }
                if (mb_strlen($new) > $max) {
                    $counts['too_long']++;
                    $this->warn("{$code} {$field} is longer than {$max} characters; skipped.");

                    continue;
                }
                $update[$field] = $new;
                $counts['filled']++;
            }

            if ($update === []) {
                $counts['unchanged']++;

                continue;
            }
            $changes[] = ['id' => $item->id, 'version' => (int) $item->record_version, 'code' => $code, 'update' => $update];
        }

        $this->table(['Result', 'Count'], collect($counts)->map(fn ($n, $k) => [$k, $n])->values()->all());

        foreach (array_slice($changes, 0, 20) as $change) {
            $this->line("{$change['code']}: ".implode(', ', array_keys($change['update'])));
        }
        if (count($changes) > 20) {
            $this->line('… and '.(count($changes) - 20).' more items.');
        }

        if (! $this->option('apply')) {
            $this->info('Dry run: nothing was written. Run again with --apply to save these changes.');

            return self::SUCCESS;
        }

        $hasUpdatedAt = Schema::hasColumn('company_rate_items', 'updated_at');
        $written = 0;

        DB::transaction(function () use ($changes, $hasUpdatedAt, &$written): void {
            foreach ($changes as $change) {
                $values = $change['update'] + ['record_version' => $change['version'] + 1];
                if ($hasUpdatedAt) {
                    $values['updated_at'] = now();
                }

                // Only write if nobody changed the row since it was read (record_version guards the edit).
                $written += DB::table('company_rate_items')
                    ->where('id', $change['id'])
                    ->where('record_version', $change['version'])
                    ->update($values);
            }
        });

        $this->info("Saved {$written} of ".count($changes).' items.');
        if ($written !== count($changes)) {
            $this->warn('Some items changed while this ran and were skipped. Run the command again to fill them.');
        }

        return self::SUCCESS;
    }

    /**
     * @return array<string, array<string, string>>|null rows keyed by item code, or null when the file is invalid
     */
    private function readCsv(string $path): ?array
    {
        $handle = fopen($path, 'rb');
        if ($handle === false) {
            $this->error("Could not open {$path}");

            return null;
        }

        $header = null;
        $rows = [];
        $line = 0;
        while (($data = fgetcsv($handle)) !== false) {
            $line++;
            if ($header === null) {
                // Strip a UTF-8 byte-order mark from the first cell, if present.
                $data[0] = preg_replace('/^\xEF\xBB\xBF/', '', (string) $data[0]);
                $header = array_map(fn ($cell) => strtolower(trim((string) $cell)), $data);
                if (! in_array('code', $header, true)) {
                    $this->error('The first row must be a header with a "code" column.');
                    fclose($handle);

                    return null;
                }

                continue;
            }

            $row = array_combine($header, array_pad(array_slice($data, 0, count($header)), count($header), '')) ?: [];
            $code = trim((string) ($row['code'] ?? ''));
            if ($code === '') {
                continue;
            }
            if (isset($rows[$code])) {
                fclose($handle);
                $this->error("Code {$code} appears twice in the file (line {$line}). Fix the file first.");

                return null;
            }

            $rows[$code] = [];
            foreach (array_keys(self::FIELDS) as $field) {
                $rows[$code][$field] = trim((string) ($row[$field] ?? ''));
            }
        }
        fclose($handle);

        if ($rows === []) {
            $this->error('The file has no item rows.');

            return null;
        }

        return $rows;
    }
}
