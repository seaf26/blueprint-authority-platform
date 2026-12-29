<?php

namespace App\Modules\Tender\Services;

use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationEventSourceResolver;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationInboxAccessResolver;
use App\Support\Json;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use JsonException;

final readonly class TenderEvaluationConfigurationNoticeResolver implements ProjectNotificationEventSourceResolver, ProjectNotificationInboxAccessResolver
{
    public const SOURCE_TYPE = 'tender.evaluation.configuration-assigned';

    private const EVALUATOR_ROLES = ['owner-technical-evaluator', 'owner-tender-committee-chair', 'owner-tender-committee-member', 'design-project-director'];

    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access) {}

    public function sourceType(): string
    {
        return self::SOURCE_TYPE;
    }

    public function canReadInbox(string $projectId, string $recipientAccountId): bool
    {
        if (! Str::isUuid($projectId) || ! Str::isUuid($recipientAccountId) || $this->authority->activeCustomerAccountForId($recipientAccountId) === null) {
            return false;
        }

        $rows = DB::table('tender_evaluation_configurations as config')
            ->join('tender_packages as package', 'package.id', '=', 'config.tender_package_id')
            ->join('tender_evaluation_committee_members as member', 'member.configuration_id', '=', 'config.id')
            ->where('package.project_id', $projectId)->where('package.state', 'published')
            ->whereColumn('config.package_business_version', 'package.business_version')
            ->whereNotExists(fn ($query) => $query->selectRaw('1')->from('tender_evaluation_configurations as newer')
                ->whereColumn('newer.tender_package_id', 'config.tender_package_id')->whereColumn('newer.business_version', '>', 'config.business_version'))
            ->where('member.customer_account_id', $recipientAccountId)->get(['package.id as tender_id']);
        foreach ($rows as $row) {
            if ($this->hasCurrentGrant($recipientAccountId, $projectId, (string) $row->tender_id)) {
                return true;
            }
        }

        return false;
    }

    /** @return array{code:string,targetPath:string}|null */
    public function resolve(string $projectId, string $sourceId, int $businessVersion, string $recipientAccountId): ?array
    {
        if (! Str::isUuid($projectId) || ! Str::isUuid($sourceId) || ! Str::isUuid($recipientAccountId) || $businessVersion < 1) {
            return null;
        }
        $source = DB::table('tender_evaluation_configurations as config')
            ->join('tender_packages as package', 'package.id', '=', 'config.tender_package_id')
            ->join('tender_evaluation_committee_members as member', 'member.configuration_id', '=', 'config.id')
            ->where('config.id', $sourceId)->where('config.business_version', $businessVersion)
            ->where('package.project_id', $projectId)->where('package.state', 'published')
            ->whereColumn('config.package_business_version', 'package.business_version')
            ->where('member.customer_account_id', $recipientAccountId)
            ->whereNotExists(fn ($query) => $query->selectRaw('1')->from('tender_evaluation_configurations as newer')
                ->whereColumn('newer.tender_package_id', 'config.tender_package_id')->whereColumn('newer.business_version', '>', 'config.business_version'))
            ->first(['package.id as tender_id']);
        if ($source === null || $this->authority->activeCustomerAccountForId($recipientAccountId) === null
            || ! $this->hasCurrentGrant($recipientAccountId, $projectId, (string) $source->tender_id)) {
            return null;
        }

        return ['code' => 'tender-evaluation-committee-assigned', 'targetPath' => '/dashboard/tenders/'.rawurlencode((string) $source->tender_id).'/evaluation/technical'];
    }

    public function resolveForEvent(string $projectId, string $sourceId, int $businessVersion, string $recipientAccountId, string $sourceEventId): ?array
    {
        if (! Str::isUuid($sourceEventId)) {
            return null;
        }
        $source = DB::table('tender_evaluation_configurations as config')
            ->join('tender_packages as package', 'package.id', '=', 'config.tender_package_id')
            ->where('config.id', $sourceId)->where('config.business_version', $businessVersion)
            ->where('package.project_id', $projectId)->first(['config.command_id', 'config.package_business_version', 'config.amendment_allowed', 'package.id as tender_id', 'package.owner_company_id']);
        if ($source === null) {
            return null;
        }
        $event = DB::table('outbox_messages')->where('event_id', $sourceEventId)->where('event_type', 'workflow.transition.committed')
            ->where('aggregate_type', 'tender.evaluation-configuration')->where('aggregate_id', $sourceId)->where('scope_project_id', $projectId)
            ->first(['scope_company_id', 'payload']);
        if ($event === null) {
            return null;
        }
        try {
            $payload = json_decode((string) $event->payload, true, 512, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            return null;
        }
        $record = ['recordType' => 'tender.evaluation-configuration', 'recordId' => $sourceId, 'businessVersion' => $businessVersion];
        if (! is_array($payload) || ! is_array($payload['producer'] ?? null) || ! is_array($payload['scope'] ?? null)
            || ! is_array($payload['payload'] ?? null) || ($payload['eventId'] ?? null) !== $sourceEventId
            || ($payload['eventType'] ?? null) !== 'workflow.transition.committed' || ($payload['schemaVersion'] ?? null) !== 2
            || ($payload['producer']['name'] ?? null) !== 'tender' || ($payload['causationId'] ?? null) !== $source->command_id
            || ! Json::sameValue($payload['source'] ?? null, $record) || ($payload['scope']['projectId'] ?? null) !== $projectId
            || ($payload['scope']['companyId'] ?? null) !== $source->owner_company_id || ($payload['scope']['tenderId'] ?? null) !== $source->tender_id
            || $event->scope_company_id !== $source->owner_company_id
            || ($payload['payload']['transition'] ?? null) !== 'tender.evaluation.configure'
            || ($payload['payload']['result']['recordId'] ?? null) !== $sourceId
            || ($payload['payload']['result']['businessVersion'] ?? null) !== $businessVersion) {
            return null;
        }

        return $this->resolve($projectId, $sourceId, $businessVersion, $recipientAccountId);
    }

    private function hasCurrentGrant(string $accountId, string $projectId, string $tenderId): bool
    {
        return $this->access->allows(new ScopedAccessRequest($accountId, 'tender.evaluation.score', ScopedGrantScope::tender($projectId, $tenderId), AppointmentRequirement::None, now(), self::EVALUATOR_ROLES, phase: 'Tender', recordState: 'published'));
    }
}
