<?php

namespace App\Modules\Accounting;

use App\Models\User;
use Closure;
use Illuminate\Support\Facades\DB;

/**
 * What every accounting command shares (spec 370): the person, one lock on the company's books for the whole step, and
 * the company's own history. A command answers with a status; anything but "saved" changes nothing.
 */
final readonly class AccountingDesk
{
    public function __construct(private AccountingAccess $access) {}

    public function viewer(User $user): ?AccountingViewer
    {
        return $this->access->viewer($user);
    }

    /**
     * @param  Closure(AccountingViewer,object):array<string,mixed>  $step
     * @return array<string,mixed>
     */
    public function command(User $user, Closure $step): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }

        return DB::transaction(function () use ($viewer, $step): array {
            $settings = DB::table('accounting_settings')->where('company_id', $viewer->companyId)->lockForUpdate()->first();

            return $settings === null ? ['status' => 'notStarted'] : $step($viewer, $settings);
        });
    }

    public function settings(string $companyId): ?object
    {
        return DB::table('accounting_settings')->where('company_id', $companyId)->first();
    }

    public function record(AccountingViewer $viewer, string $kind, string $id, string $action, ?string $reason = null): void
    {
        DB::table('accounting_events')->insert([
            'company_id' => $viewer->companyId, 'record_kind' => $kind, 'record_id' => $id, 'action' => $action, 'reason' => $reason,
            'actor_account_id' => $viewer->accountId, 'occurred_at' => now(),
        ]);
    }

    /** @return list<array{action:string,by:?string,at:string,reason:?string}> */
    public function history(string $companyId, string $kind, string $id): array
    {
        return DB::table('accounting_events as event')->leftJoin('customer_accounts as account', 'account.id', '=', 'event.actor_account_id')
            ->where('event.company_id', $companyId)->where('event.record_kind', $kind)->where('event.record_id', $id)->orderBy('event.id')->limit(100)
            ->get(['event.action', 'event.reason', 'event.occurred_at', 'account.label'])
            ->map(static fn (object $row): array => ['action' => $row->action, 'by' => $row->label, 'at' => self::at($row->occurred_at), 'reason' => $row->reason])->values()->all();
    }

    /** @return array<string,mixed> */
    public static function saved(string $id, int $version): array
    {
        return ['status' => 'saved', 'result' => ['id' => $id, 'recordVersion' => $version]];
    }

    public static function at(mixed $timestamp): string
    {
        return str_replace(' ', 'T', substr((string) $timestamp, 0, 19)).'Z';
    }
}
