<?php

namespace App\Modules\Tender\Services;

use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationSourceResolver;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class TenderDeadlineExtensionNoticeResolver implements ProjectNotificationSourceResolver
{
    public const SOURCE_TYPE = 'tender.bid-deadline.extended';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
    ) {}

    public function sourceType(): string
    {
        return self::SOURCE_TYPE;
    }

    /** @return array{code:string,targetPath:string}|null */
    public function resolve(string $projectId, string $sourceId, int $businessVersion, string $recipientAccountId): ?array
    {
        if (! Str::isUuid($projectId) || ! Str::isUuid($sourceId) || ! Str::isUuid($recipientAccountId) || $businessVersion < 2) {
            return null;
        }

        $account = $this->authority->activeCustomerAccountForId($recipientAccountId);
        if ($account === null || ! in_array('Contractor', $account->company->company_types, true)) {
            return null;
        }

        $deadline = DB::table('tender_bid_deadline_versions')
            ->where('id', $sourceId)
            ->where('project_id', $projectId)
            ->where('business_version', $businessVersion)
            ->first(['tender_package_id']);
        if ($deadline === null) {
            return null;
        }

        $tenderId = (string) $deadline->tender_package_id;
        $package = DB::table('tender_packages')
            ->where('id', $tenderId)
            ->where('project_id', $projectId)
            ->where('state', 'published')
            ->first(['id']);
        $registration = DB::table('tender_registrations')
            ->where('tender_package_id', $tenderId)
            ->where('project_id', $projectId)
            ->where('company_id', $account->company_id)
            ->where('representative_customer_account_id', $recipientAccountId)
            ->where('state', 'registered')
            ->first(['id']);

        if ($package === null || $registration === null || ! $this->access->allows(new ScopedAccessRequest(
            $recipientAccountId,
            'tender.status.read',
            ScopedGrantScope::tender($projectId, $tenderId),
            AppointmentRequirement::None,
            now(),
            ['contractor-estimator'],
            phase: 'Tender',
            recordState: 'published',
        ))) {
            return null;
        }

        return [
            'code' => 'tender-bid-deadline-extended',
            'targetPath' => '/dashboard/tenders/'.rawurlencode($tenderId).'/status',
        ];
    }
}
