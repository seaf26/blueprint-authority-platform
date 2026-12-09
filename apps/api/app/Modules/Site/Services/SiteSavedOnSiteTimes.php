<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * "Saved on site at" for site work that waited on a phone without signal (spec 347 phase 5).
 *
 * The phone sends it once, right after the record itself arrived. Only the person who sent the record may set it, only
 * once, and only to a time no later than the record's arrival (plus a small allowance for a phone clock running fast)
 * and no earlier than the 8 days a phone keeps unsent work. The server's arrival time stays the official time.
 * Anyone in a company that is a party to the contract (owner, awarded contractor, appointed consultant) may read it.
 */
final readonly class SiteSavedOnSiteTimes
{
    public const RECORD_TYPES = ['inspection-request', 'daily-report', 'ncr', 'ncr-response'];

    public const MAX_READ_IDS = 100;

    /** A phone clock a few minutes fast must not make honest work look impossible. */
    private const CLOCK_ALLOWANCE_MINUTES = 10;

    /** A phone wipes unsent work after 7 days without sync; one more day covers time zones and the last send. */
    private const OLDEST_DAYS = 8;

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private SiteContractSourceReader $contracts,
    ) {}

    /** @return array{status:'committed'|'replayed'|'conflict'|'out-of-range'|'inaccessible',savedOnSiteAt?:string,arrivedAt?:string} */
    public function record(User $user, string $contractId, string $recordType, string $recordId, string $savedOnSiteAt): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null) {
            return ['status' => 'inaccessible'];
        }
        $source = $this->source($contract, $recordType, $recordId);
        if ($source === null || $source['senderId'] !== $account->id) {
            return ['status' => 'inaccessible'];
        }

        $saved = Carbon::parse($savedOnSiteAt)->utc();
        $arrived = Carbon::parse($source['arrivedAt'])->utc();
        if ($saved->greaterThan($arrived->copy()->addMinutes(self::CLOCK_ALLOWANCE_MINUTES))
            || $saved->lessThan($arrived->copy()->subDays(self::OLDEST_DAYS))) {
            return ['status' => 'out-of-range'];
        }

        $existing = $this->row($recordType, $recordId);
        if ($existing === null) {
            try {
                DB::table('site_saved_on_site_times')->insert([
                    'record_type' => $recordType,
                    'record_id' => $recordId,
                    'project_id' => $contract->projectId,
                    'contract_id' => $contract->id,
                    'saved_on_site_at' => $saved,
                    'arrived_at' => $arrived,
                    'recorded_by_customer_account_id' => $account->id,
                    'recorded_at' => now(),
                ]);

                return ['status' => 'committed', 'savedOnSiteAt' => $saved->toIso8601ZuluString(), 'arrivedAt' => $arrived->toIso8601ZuluString()];
            } catch (UniqueConstraintViolationException) {
                $existing = $this->row($recordType, $recordId);
            }
        }
        if ($existing === null || ! Carbon::parse($existing->saved_on_site_at)->equalTo($saved)) {
            return ['status' => 'conflict'];
        }

        return ['status' => 'replayed', 'savedOnSiteAt' => $saved->toIso8601ZuluString(), 'arrivedAt' => $arrived->toIso8601ZuluString()];
    }

    /**
     * The kept times among the given records of this contract. Records without one, or not on this contract, are left out.
     *
     * @param  list<string>  $recordIds
     * @return array{status:'ready'|'inaccessible',items?:list<array{recordId:string,savedOnSiteAt:string,arrivedAt:string}>}
     */
    public function read(User $user, string $contractId, string $recordType, array $recordIds): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null || ! $this->isParty($account->company_id, $contract)) {
            return ['status' => 'inaccessible'];
        }

        $items = DB::table('site_saved_on_site_times')
            ->where('contract_id', $contract->id)
            ->where('record_type', $recordType)
            ->whereIn('record_id', $recordIds)
            ->orderBy('record_id')
            ->get(['record_id', 'saved_on_site_at', 'arrived_at'])
            ->map(fn (object $row): array => [
                'recordId' => (string) $row->record_id,
                'savedOnSiteAt' => Carbon::parse($row->saved_on_site_at)->utc()->toIso8601ZuluString(),
                'arrivedAt' => Carbon::parse($row->arrived_at)->utc()->toIso8601ZuluString(),
            ])->values()->all();

        return ['status' => 'ready', 'items' => $items];
    }

    private function isParty(string $companyId, SiteContractSnapshot $contract): bool
    {
        return $companyId === $contract->ownerCompanyId
            || $companyId === $contract->awardedCompanyId
            || $this->contracts->activeExecutionAppointmentId($companyId, $contract->projectId, $contract->id, now()) !== null;
    }

    /** @return array{senderId:string,arrivedAt:string}|null The sent record on this contract, its sender and server arrival time. */
    private function source(SiteContractSnapshot $contract, string $recordType, string $recordId): ?array
    {
        $row = match ($recordType) {
            'inspection-request' => DB::table('site_inspection_requests')->where('id', $recordId)->where('contract_id', $contract->id)
                ->first(['submitted_by_customer_account_id as sender', 'submitted_at as arrived']),
            'daily-report' => DB::table('site_daily_reports')->where('id', $recordId)->where('contract_id', $contract->id)->where('state', '!=', 'draft')
                ->first(['author_customer_account_id as sender', 'submitted_at as arrived']),
            'ncr' => DB::table('site_manual_ncrs')->where('id', $recordId)->where('contract_id', $contract->id)
                ->first(['issued_by_customer_account_id as sender', 'issued_at as arrived']),
            'ncr-response' => DB::table('site_manual_ncr_responses as response')
                ->join('site_manual_ncrs as ncr', 'ncr.id', '=', 'response.ncr_id')
                ->where('response.id', $recordId)->where('ncr.contract_id', $contract->id)
                ->first(['response.submitted_by_customer_account_id as sender', 'response.submitted_at as arrived']),
            default => null,
        };
        if ($row === null || $row->arrived === null) {
            return null;
        }

        return ['senderId' => (string) $row->sender, 'arrivedAt' => (string) $row->arrived];
    }

    private function row(string $recordType, string $recordId): ?object
    {
        return DB::table('site_saved_on_site_times')->where('record_type', $recordType)->where('record_id', $recordId)->first();
    }
}
