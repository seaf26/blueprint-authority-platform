<?php

namespace App\Modules\Contracts\Services;

use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationSourceResolver;
use Illuminate\Support\Facades\DB;

final readonly class ContractProgrammeDecisionNoticeResolver implements ProjectNotificationSourceResolver
{
    public const SOURCE_TYPE = 'contracts.programme.decision';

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
        $account = $this->authority->activeCustomerAccountForId($recipientAccountId);
        if ($account === null) {
            return null;
        }

        $revision = DB::table('contract_programme_revisions as revisions')
            ->join('contracts', 'contracts.id', '=', 'revisions.contract_id')
            ->join('contract_programme_reviews as reviews', function ($join): void {
                $join->on('reviews.programme_revision_id', '=', 'revisions.id')
                    ->on('reviews.contract_id', '=', 'revisions.contract_id')
                    ->on('reviews.project_id', '=', 'revisions.project_id')
                    ->on('reviews.programme_business_version', '=', 'revisions.business_version')
                    ->on('reviews.decision', '=', 'revisions.status')
                    ->whereColumn('reviews.actor_customer_account_id', '!=', 'revisions.created_by_customer_account_id');
            })
            ->where('contracts.project_id', $projectId)
            ->where('revisions.id', $sourceId)
            ->where('revisions.business_version', $businessVersion)
            ->where('revisions.created_by_customer_account_id', $recipientAccountId)
            ->whereIn('revisions.status', ['Approved', 'Rejected'])
            ->first([
                'contracts.id as contract_id',
                'contracts.project_id',
                'contracts.awarded_company_id',
                'contracts.state',
                'revisions.status',
            ]);

        if ($revision === null || $account->company_id !== $revision->awarded_company_id
            || $this->access->authorizedRoleIds(new ScopedAccessRequest(
                $recipientAccountId,
                'contract.programme.read',
                ScopedGrantScope::contract($projectId, $revision->contract_id),
                AppointmentRequirement::None,
                now(),
                ['contractor-site-manager'],
                phase: 'Contracts',
                recordState: $revision->state,
            )) === []) {
            return null;
        }

        return [
            'code' => $revision->status === 'Approved' ? 'contract-programme-approved' : 'contract-programme-returned',
            'targetPath' => '/dashboard/projects/'.rawurlencode($projectId).'/contracts/'.rawurlencode($revision->contract_id).'/programme#programme-revision-'.rawurlencode($sourceId),
        ];
    }
}
