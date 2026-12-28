<?php

namespace App\Modules\Payments\Services;

use App\Modules\Contracts\DTOs\ContractPaymentRules;
use App\Modules\Contracts\DTOs\PaymentRulesStart;
use App\Modules\Contracts\Services\ContractCompletionStanding;
use App\Support\Money;
use Illuminate\Support\Facades\DB;

/**
 * Giving the retention back (spec 363, section 6): a first part once the work is complete, the rest once the defects period
 * has ended and no defect is open. It is counted as returned when the Owner approves it; paying it is a step of its own.
 */
final readonly class RetentionRelease
{
    public const COMPLETION = 'completion';

    public const REST = 'rest';

    /** The part is the payment's sequence number, so the database itself refuses a second one. */
    public const SEQUENCES = [self::COMPLETION => 1, self::REST => 2];

    public function __construct(private ContractCompletionStanding $completion) {}

    /**
     * All the retention this contract will ever hold, once the rest has been returned: later certificates take no more.
     * Null while retention is still being held.
     */
    public static function closedAtMinor(string $contractId, bool $forUpdate = false): ?int
    {
        $releases = DB::table('payment_contract_payables')->where('contract_id', $contractId)->where('kind', ContractPayments::RETENTION)
            ->when($forUpdate, static fn ($query) => $query->lockForUpdate())->pluck('base_minor', 'sequence');

        return isset($releases[self::SEQUENCES[self::REST]]) ? (int) $releases->sum() : null;
    }

    /** What was held when rules were agreed on a signed contract counts as taken. @return array{taken:int,returned:int,held:int} */
    public static function position(string $contractId): array
    {
        $latest = DB::table('payment_certificate_calculations')->where('contract_id', $contractId)->orderByDesc('certificate_number')->value('calculation');
        $taken = (PaymentRulesStart::forContract($contractId)->retentionHeldMinor ?? 0)
            + ($latest === null ? 0 : (int) json_decode((string) $latest, true, 32, JSON_THROW_ON_ERROR)['to_date']['retention']);
        $returned = (int) DB::table('payment_contract_payables')->where('contract_id', $contractId)->where('kind', ContractPayments::RETENTION)->sum('base_minor');

        return ['taken' => $taken, 'returned' => $returned, 'held' => max(0, $taken - $returned)];
    }

    /**
     * Both parts as they stand now. `state` is one of:
     * not-needed (nothing is returned at completion, or no retention is held on this contract), approved (its payment says
     * the rest), with-rest (everything is due, so the first part goes with the rest), blocked (`missing` says why),
     * nothing-held, or open.
     *
     * @return array{standing:array<string,mixed>,parts:array<string,array{state:string,missing:list<string>,amount_minor:int}>}
     */
    public function parts(ContractPaymentRules $rules, string $contractId): array
    {
        $standing = $this->completion->forContract($contractId);
        $position = self::position($contractId);
        $approved = DB::table('payment_contract_payables')->where('contract_id', $contractId)->where('kind', ContractPayments::RETENTION)->pluck('sequence')->map(intval(...))->all();
        $none = $rules->retentionBasisPoints === 0 && $position['taken'] === 0;

        $toComplete = array_keys(array_filter([
            'completion-certificate' => ! $standing['issued'],
            'completion-countersign' => $standing['issued'] && ! $standing['countersigned'],
            'completion-date' => $standing['issued'] && $standing['completed_on'] > now()->toDateString(),
            'defects-period' => ! $standing['period_set'],
        ]));
        $toFinish = [...$toComplete, ...array_keys(array_filter([
            'defects-period-running' => $standing['in_force'] && ! $standing['period_ended'],
            'open-defects' => $standing['open_defects'] > 0,
        ]))];
        $restApproved = in_array(self::SEQUENCES[self::REST], $approved, true);
        $part = static fn (bool $isApproved, bool $notNeeded, bool $withRest, array $missing, int $amount): array => match (true) {
            $isApproved => ['state' => 'approved', 'missing' => [], 'amount_minor' => 0],
            $notNeeded => ['state' => 'not-needed', 'missing' => [], 'amount_minor' => 0],
            $withRest => ['state' => 'with-rest', 'missing' => [], 'amount_minor' => 0],
            $missing !== [] => ['state' => 'blocked', 'missing' => $missing, 'amount_minor' => 0],
            $amount === 0 => ['state' => 'nothing-held', 'missing' => [], 'amount_minor' => 0],
            default => ['state' => 'open', 'missing' => [], 'amount_minor' => $amount],
        };

        return ['standing' => $standing, 'parts' => [
            self::COMPLETION => $part(
                in_array(self::SEQUENCES[self::COMPLETION], $approved, true), $none || $rules->completionReleaseBasisPoints === 0,
                $restApproved || $toFinish === [], $toComplete, Money::basisPointShareMinor($position['held'], $rules->completionReleaseBasisPoints),
            ),
            self::REST => $part($restApproved, $none, false, $toFinish, $position['held']),
        ]];
    }
}
