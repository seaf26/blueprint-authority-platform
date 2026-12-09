<?php

namespace App\Modules\Projects\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Payments\Services\ListIpcPaymentStatusHistory;
use App\Modules\Tender\Services\TenderOpeningAward;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Owner decision 2026-12-06 (reports and exports): anyone who can see a project-wide list may download exactly
 * those rows, and every download is recorded once and shown in the project activity log.
 *
 * The caller must be able to read the named list right now, by the same rule its screen uses. Only the list,
 * format, row count and filter are kept; the exported rows themselves are not stored again.
 */
final readonly class RecordProjectExport
{
    /** List => the activity-log phase its download is shown under. */
    public const LISTS = ['activity-log' => 'project', 'payment-ledger' => 'payments', 'payment-accounting' => 'payments', 'award-report' => 'tender'];

    /** Lists that belong to one contract of the project. */
    public const CONTRACT_LISTS = ['payment-ledger', 'payment-accounting'];

    /** Lists that belong to one tender of the project. */
    public const TENDER_LISTS = ['award-report'];

    /** Lists that are printed (and saved as PDF by the browser) rather than downloaded as CSV. */
    public const PRINT_LISTS = ['award-report'];

    public const MAX_ROWS = 100000;

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ProjectActivityLog $activityLog,
        private SiteContractSourceReader $contracts,
        private ListIpcPaymentStatusHistory $paymentHistory,
        private TenderOpeningAward $tenderAward,
    ) {}

    /**
     * @param  array<string,string>  $filter
     * @return array{status:'recorded',exportId:string,recordedAt:string}|array{status:'not-found'}
     */
    public function record(User $user, string $projectId, string $list, ?string $contractId, ?string $tenderId, int $rowCount, array $filter): array
    {
        $account = $this->authority->customerAccountFor($user);
        $phase = self::LISTS[$list] ?? null;
        if ($account === null || $phase === null || ! $this->canSee($user, $projectId, $list, $contractId, $tenderId)) {
            return ['status' => 'not-found'];
        }

        if ($tenderId !== null) {
            $filter['tender'] = $tenderId;
        }
        $exportId = (string) Str::uuid();
        $at = CarbonImmutable::now();
        DB::table('project_export_audits')->insert([
            'id' => (string) Str::uuid(),
            'phase' => $phase,
            'action' => $phase.'.export.'.$list,
            'actor_customer_account_id' => $account->id,
            'company_id' => $account->company_id,
            'project_id' => $projectId,
            'contract_id' => $contractId,
            'record_id' => $exportId,
            'metadata' => json_encode(['list' => $list, 'format' => in_array($list, self::PRINT_LISTS, true) ? 'print' : 'csv', 'row_count' => $rowCount, 'filter' => (object) $filter], JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
        ]);

        return ['status' => 'recorded', 'exportId' => $exportId, 'recordedAt' => $at->toISOString()];
    }

    private function canSee(User $user, string $projectId, string $list, ?string $contractId, ?string $tenderId): bool
    {
        if (in_array($list, self::CONTRACT_LISTS, true)) {
            $contract = $contractId === null ? null : $this->contracts->contractForSite($contractId);
            if ($contract === null || $contract->projectId !== $projectId) {
                return false;
            }
        }

        return match ($list) {
            'activity-log' => $this->activityLog->viewerSide($user, $projectId) !== null,
            // The ledger on the Payments page is built from the approved-certificate history; same reader, same rule.
            // The accounting file is the same certificates with their verified payments (gap plan step 1, 9 Dec 2026).
            'payment-ledger', 'payment-accounting' => $this->paymentHistory->execute($user, (string) $contractId)['status'] === 'ready',
            // The award report is printed from the opening-session read; same reader, same rule, and only once bids are opened.
            'award-report' => $tenderId !== null && $this->tenderOpened($user, $projectId, $tenderId),
            default => false,
        };
    }

    private function tenderOpened(User $user, string $projectId, string $tenderId): bool
    {
        $read = $this->tenderAward->read($user, $tenderId);

        return $read['status'] === 'ok' && isset($read['data']) && $read['data']['project_id'] === $projectId && $read['data']['session'] !== null;
    }
}
