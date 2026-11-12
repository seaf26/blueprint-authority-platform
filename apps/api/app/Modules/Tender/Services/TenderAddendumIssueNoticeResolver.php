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

final readonly class TenderAddendumIssueNoticeResolver implements ProjectNotificationSourceResolver
{
    public const SOURCE_TYPE = 'tender.addendum.issued';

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
        if (! Str::isUuid($projectId) || ! Str::isUuid($sourceId) || ! Str::isUuid($recipientAccountId) || $businessVersion !== 1) {
            return null;
        }

        $account = $this->authority->activeCustomerAccountForId($recipientAccountId);
        if ($account === null || ! in_array('Contractor', $account->company->company_types, true)) {
            return null;
        }

        $addendum = DB::table('tender_addenda as addendum')
            ->join('tender_packages as package', 'package.id', '=', 'addendum.tender_package_id')
            ->join('tender_addendum_recipients as recipient', function ($join) use ($projectId, $account): void {
                $join->on('recipient.addendum_id', '=', 'addendum.id')
                    ->on('recipient.tender_package_id', '=', 'addendum.tender_package_id')
                    ->where('recipient.project_id', '=', $projectId)
                    ->where('recipient.company_id', '=', $account->company_id);
            })
            ->where('addendum.id', $sourceId)
            ->where('package.project_id', $projectId)
            ->where('package.state', 'published')
            ->where('addendum.business_version', $businessVersion)
            ->first(['addendum.tender_package_id']);
        if ($addendum === null) {
            return null;
        }

        $tenderId = (string) $addendum->tender_package_id;
        $registration = DB::table('tender_registrations')
            ->where('tender_package_id', $tenderId)
            ->where('project_id', $projectId)
            ->where('company_id', $account->company_id)
            ->where('representative_customer_account_id', $recipientAccountId)
            ->where('state', 'registered')
            ->exists();
        if (! $registration || ! $this->access->allows(new ScopedAccessRequest(
            $recipientAccountId,
            'tender.documents.read',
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
            'code' => 'tender-addendum-issued',
            'targetPath' => '/dashboard/tenders/'.rawurlencode($tenderId).'/documents',
        ];
    }
}
