<?php

namespace Tests\Feature\Accounting;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Route;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route as Routes;
use Tests\Support\SeedsAccountingCompany;
use Tests\TestCase;

/** What the release promises a company: nothing starts by itself, and the records the app already has stay as they are. */
final class AccountingPromisesTest extends TestCase
{
    use RefreshDatabase;
    use SeedsAccountingCompany;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedAccounting();
    }

    public function test_nothing_is_recorded_until_an_accountant_starts_the_books(): void
    {
        $claim = $this->certificate(1, '100', 360_000_000, 200_000_000);
        $before = $this->otherTables();
        $commands = $this->commands($claim);
        $this->assertGreaterThan(30, count($commands));
        foreach ($commands as [$method, $path]) {
            // The Accountant of the company hears that the books are not started, whatever was sent.
            $response = str_contains($path, '/papers/') ? $this->paper('accountant', explode('/', $path)[2], $claim) : $this->send('accountant', $path, [], $method);
            $response->assertStatus(409)->assertJsonPath('error.code', 'NOT_STARTED');
            foreach (['director', 'manager', 'siteManager', 'admin', 'plain', 'owner', 'ownerFinance', 'engineer', 'consultantWithRole'] as $who) {
                $this->assertContains($this->send($who, $path, [], $method)->status(), [403, 404, 409, 422], "{$who} {$method} {$path}");
            }
        }
        foreach (array_keys(self::people()) as $who) {
            foreach (['', '/bills', '/money-due', '/petty-cash', '/costs', '/monthly-files', '/bank'] as $page) {
                $this->read($who, $page);
            }
            $items = $this->as($who)->getJson('/api/v1/me/notifications')->json('data.items') ?? [];
            $this->assertNotContains('accounting', array_column($items, 'kind'), $who);
            if ($who !== 'accountant' && $who !== 'accountant2' && $who !== 'rival') {
                $this->assertContains($this->send($who, '/commands:start', ['startDate' => '2026-11-01'])->status(), [403, 404], $who);
            }
        }
        $this->assertSame([], $this->filledTables());
        $this->read('director')->assertOk()->assertJsonPath('data.started', false)->assertJsonPath('data.canStart', false)->assertJsonPath('data.accounts', [])->assertJsonPath('data.waiting', []);
        $this->read('accountant')->assertOk()->assertJsonPath('data.canStart', true);
        $this->assertSame($before, $this->otherTables());

        // The first step names the person who took it, and starts this company only.
        $this->startBooks();
        $this->assertSame([self::uid(2)], DB::table('accounting_settings')->pluck('company_id')->all());
        $this->assertSame([[self::uid(2), 'started', self::uid(11)]], DB::table('accounting_events')->get()->map(static fn (object $row): array => [$row->company_id, $row->action, $row->actor_account_id])->all());
        $this->assertEqualsCanonicalizing(['accounting_accounts', 'accounting_events', 'accounting_settings'], $this->filledTables());
        $this->read('rival')->assertJsonPath('data.started', false);
    }

    public function test_a_month_in_the_books_leaves_every_other_record_as_it_was(): void
    {
        $certificate = $this->certificate(1, '87.5', 308_000_000, 200_000_000);
        $before = $this->otherTables();
        $this->startBooks();
        $this->finishList();
        $bill = $this->waitingBill();
        $this->step('director', $bill, 'approve', 2)->assertOk();
        $parts = ['workMinor' => 350_000_000, 'vatMinor' => 35_000_000, 'retentionMinor' => 35_000_000, 'advanceMinor' => 35_000_000, 'deductionMinor' => 7_000_000];
        $this->send('accountant', "/certificates/{$certificate}/parts", $parts + ['recordVersion' => 0], 'PUT')->assertOk();
        $next = $this->read('accountant', '/monthly-files?month=2026-12')->assertOk()->json('data.next');
        $this->send('accountant', '/monthly-files', ['month' => '2026-12', 'entries' => count($next['entries']), 'totalMinor' => $next['totalMinor']])->assertOk();
        $this->assertGreaterThan(0, DB::table('accounting_entries')->where('source_key', 'like', "%{$certificate}%")->count());

        $this->assertSame($before, $this->otherTables());
    }

    public function test_no_tax_rate_and_no_account_code_is_filled_in(): void
    {
        $this->startBooks();
        $this->assertSame(0, DB::table('accounting_accounts')->whereNotNull('code')->count());
        $this->read('accountant')->assertJsonPath('data.settings.directorLimitMinor', null)->assertJsonPath('data.settings.listApproved', false);
        foreach ($this->tables('accounting_') as $table) {
            foreach (DB::getSchemaBuilder()->getColumnListing($table) as $column) {
                $this->assertDoesNotMatchRegularExpression('/rate|percent|basis_points/', $column, $table);
            }
        }
    }

    /** @return list<array{0:string,1:string}> every address that can write, except the start itself */
    private function commands(string $id): array
    {
        $commands = [];
        foreach (Routes::getRoutes()->getRoutes() as $route) {
            /** @var Route $route */
            if (! str_starts_with($route->uri(), 'api/v1/company/accounting') || $route->methods()[0] === 'GET' || str_ends_with($route->uri(), 'commands:start')) {
                continue;
            }
            $path = substr($route->uri(), strlen('api/v1/company/accounting'));
            $choices = [''];
            foreach (['step', 'kind'] as $name) {
                if (str_contains($path, '{'.$name.'}')) {
                    $choices = array_map(static fn (string $one): string => '{'.$name.'}='.$one, explode('|', $route->wheres[$name]));
                }
            }
            foreach ($choices as $choice) {
                [$name, $value] = $choice === '' ? ['', ''] : explode('=', $choice);
                $commands[] = [$route->methods()[0], (string) preg_replace('/\{\w+\}/', $id, $name === '' ? $path : str_replace($name, $value, $path))];
            }
        }

        return $commands;
    }

    /** @return list<string> */
    private function tables(string $prefix = ''): array
    {
        $names = array_map(static fn (object $row): string => (string) array_values((array) $row)[0], DB::select("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'"));

        return array_values(array_filter($names, static fn (string $name): bool => str_starts_with($name, $prefix)));
    }

    /** @return list<string> */
    private function filledTables(): array
    {
        return array_values(array_filter($this->tables('accounting_'), static fn (string $table): bool => DB::table($table)->exists()));
    }

    /** @return array<string,string> every table of the app that is not the module's own => a checksum of its rows */
    private function otherTables(): array
    {
        $marks = [];
        foreach ($this->tables() as $table) {
            // Reading the bell or signing in may write its own small records; nothing else may move.
            if (! str_starts_with($table, 'accounting_') && ! in_array($table, ['cache', 'cache_locks', 'sessions', 'jobs'], true)) {
                $marks[$table] = hash('sha256', (string) json_encode(DB::table($table)->get()->map(static fn (object $row): string => md5(serialize((array) $row)))->sort()->values()));
            }
        }
        $this->assertGreaterThan(100, count($marks));
        $this->assertArrayHasKey('payment_ipc_claim_approved_payables', $marks);

        return $marks;
    }
}
