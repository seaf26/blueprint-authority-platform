<?php

namespace App\Modules\Stock;

/**
 * Who has to approve a count or waste (spec 372). A site store: the Site Manager, and above the company's limit the
 * Contractor Director too. The main store, or a record the Site Manager made: the Director. Never the person who made it.
 */
final class StockApproval
{
    /** Whether a loss or difference is larger than the company's share of $base. No limit set: always. */
    public static function overLimit(int $change, int $base, mixed $limitPct): bool
    {
        if ($change === 0) {
            return false;
        }

        return $limitPct === null || abs($change) * 10000 > (int) round((float) $limitPct * 100) * max($base, 0);
    }

    /** @return array{needs_manager:bool,needs_director:bool} */
    public static function needs(object $store, StockViewer $maker, bool $over): array
    {
        $manager = $store->kind !== 'main' && ! $maker->isSiteManager($store);

        return ['needs_manager' => $manager, 'needs_director' => ! $manager || $over];
    }

    /** The approval this person can give now: manager, director or null. */
    public static function turn(object $record, object $store, StockViewer $viewer, string $makerId): ?string
    {
        if ($viewer->accountId === $makerId) {
            return null;
        }
        if ($record->needs_manager && $record->manager_approved_by_account_id === null) {
            return $viewer->isSiteManager($store) ? 'manager' : null;
        }

        return $record->needs_director && $record->director_approved_by_account_id === null && $viewer->isDirector($store) ? 'director' : null;
    }

    /** Why this person has no turn: their own record, or not their role. */
    public static function refusal(StockViewer $viewer, string $makerId): string
    {
        return $viewer->accountId === $makerId ? 'ownRecord' : 'denied';
    }

    /**
     * Gives every approval this person's roles allow, so someone who is both does it once.
     *
     * @return array{values:array<string,mixed>,done:bool}
     */
    public static function approve(object $record, object $store, StockViewer $viewer, string $makerId): array
    {
        $after = clone $record;
        $values = [];
        while (($turn = self::turn($after, $store, $viewer, $makerId)) !== null) {
            $column = $turn.'_approved_by_account_id';
            $after->{$column} = $viewer->accountId;
            $values += [$column => $viewer->accountId, $turn.'_approved_at' => now()];
        }

        return ['values' => $values, 'done' => self::missing($after) === null];
    }

    /** Whether this person's approval is already there: a repeated request changes nothing. */
    public static function gave(object $record, object $store, StockViewer $viewer, string $makerId): bool
    {
        return self::turn($record, $store, $viewer, $makerId) === null
            && in_array($viewer->accountId, [$record->manager_approved_by_account_id, $record->director_approved_by_account_id], true)
            && in_array($record->state, ['waiting', 'approved'], true);
    }

    /** Whose approval is still missing: manager, director or null. */
    public static function missing(object $record): ?string
    {
        return match (true) {
            $record->needs_manager && $record->manager_approved_by_account_id === null => 'manager',
            $record->needs_director && $record->director_approved_by_account_id === null => 'director',
            default => null,
        };
    }
}
