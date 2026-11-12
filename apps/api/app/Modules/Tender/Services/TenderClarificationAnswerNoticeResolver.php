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

final readonly class TenderClarificationAnswerNoticeResolver implements ProjectNotificationSourceResolver
{
    public const SOURCE_TYPE = 'tender.clarification.answered';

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
        if (! Str::isUuid($projectId) || ! Str::isUuid($sourceId) || ! Str::isUuid($recipientAccountId) || $businessVersion < 1) {
            return null;
        }
        $account = $this->authority->activeCustomerAccountForId($recipientAccountId);
        if ($account === null || ! in_array('Contractor', $account->company->company_types, true)) {
            return null;
        }

        $response = DB::table('tender_clarification_responses as response')
            ->join('tender_clarifications as clarification', 'clarification.id', '=', 'response.clarification_id')
            ->join('tender_packages as package', 'package.id', '=', 'clarification.tender_package_id')
            ->where('response.id', $sourceId)
            ->where('response.response_version', $businessVersion)
            ->where('clarification.project_id', $projectId)
            ->where('clarification.requester_company_id', $account->company_id)
            ->where('clarification.requester_customer_account_id', $recipientAccountId)
            ->whereIn('response.disposition', ['answered', 'out_of_scope'])
            ->whereColumn('clarification.status', 'response.disposition')
            ->whereRaw('response.response_version = (select max(latest.response_version) from tender_clarification_responses as latest where latest.clarification_id = clarification.id)')
            ->where('package.project_id', $projectId)
            ->where('package.state', 'published')
            ->first(['clarification.id as clarification_id', 'clarification.tender_package_id']);
        if ($response === null) {
            return null;
        }

        $tenderId = (string) $response->tender_package_id;
        $registration = DB::table('tender_registrations')
            ->where('tender_package_id', $tenderId)
            ->where('project_id', $projectId)
            ->where('company_id', $account->company_id)
            ->where('representative_customer_account_id', $recipientAccountId)
            ->where('state', 'registered')
            ->exists();
        if (! $registration || ! $this->access->allows(new ScopedAccessRequest(
            $recipientAccountId,
            'tender.clarification.submit',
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
            'code' => 'tender-clarification-answered',
            'targetPath' => '/dashboard/tenders/'.rawurlencode($tenderId).'/documents#clarification-'.rawurlencode((string) $response->clarification_id),
        ];
    }
}
