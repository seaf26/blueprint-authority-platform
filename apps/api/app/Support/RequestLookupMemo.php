<?php

namespace App\Support;

use Closure;

/**
 * Per-request memory for read-only identity lookups (account, company, login identity, project reference).
 *
 * One API request checks access many times and used to re-read the same rows each time (about ten times per request).
 * This keeps the first answer for the rest of the request. It is bound as a scoped instance, and AppServiceProvider
 * forgets everything when the request ends and as soon as any write touches one of the remembered tables, so a request
 * never sees an older value than the database holds after its own writes. Locked reads ("for update") never go
 * through it. Long-lived streams must call forgetAll() before each access recheck, because changes made by other
 * requests do not reach this memory.
 */
final class RequestLookupMemo
{
    /** Tables whose rows are remembered here; any write to one of them empties the memory. */
    public const TABLES = ['customer_accounts', 'companies', 'customer_account_login_identities', 'projects'];

    /** @var array<string, mixed> */
    private array $values = [];

    /**
     * @template T
     *
     * @param  Closure(): T  $load
     * @return T
     */
    public function remember(string $key, Closure $load): mixed
    {
        if (array_key_exists($key, $this->values)) {
            return $this->values[$key];
        }

        return $this->values[$key] = $load();
    }

    public function forgetAll(): void
    {
        $this->values = [];
    }

    /** True when the SQL statement writes to a remembered table. */
    public static function writesRememberedTable(string $sql): bool
    {
        if (preg_match('/^\s*(insert|update|delete|replace|truncate|alter|drop)\b/i', $sql) !== 1) {
            return false;
        }
        foreach (self::TABLES as $table) {
            if (stripos($sql, $table) !== false) {
                return true;
            }
        }

        return false;
    }
}
