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

final readonly class TenderAlternativeDecisionNoticeResolver implements ProjectNotificationEventSourceResolver, ProjectNotificationInboxAccessResolver
{
    public const SOURCE_TYPE = 'tender.alternative.decision';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
    ) {}

    public function sourceType(): string
    {
        return self::SOURCE_TYPE;
    }

    public function canReadInbox(string $projectId, string $recipientAccountId): bool
    {
        if (! Str::isUuid($projectId) || ! Str::isUuid($recipientAccountId)) {
            return false;
        }
        $account = $this->authority->activeCustomerAccountForId($recipientAccountId);
        if ($account === null || ! in_array('Contractor', $account->company->company_types, true)) {
            return false;
        }

        foreach (DB::table('tender_registrations as registration')
            ->join('tender_packages as package', 'package.id', '=', 'registration.tender_package_id')
            ->where('registration.project_id', $projectId)
            ->where('registration.company_id', $account->company_id)
            ->where('registration.representative_customer_account_id', $recipientAccountId)
            ->where('registration.state', 'registered')
            ->whereColumn('registration.project_id', 'package.project_id')
            ->where('package.project_id', $projectId)
            ->where('package.state', 'published')
            ->get(['package.id as tender_id']) as $registration) {
            if ($this->hasCurrentGrant($recipientAccountId, $projectId, (string) $registration->tender_id)) {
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
        $account = $this->authority->activeCustomerAccountForId($recipientAccountId);
        if ($account === null || ! in_array('Contractor', $account->company->company_types, true)) {
            return null;
        }
        $source = $this->decisionSource($projectId, $sourceId, $businessVersion, $recipientAccountId, $account->company_id);
        if ($source === null || ! $this->hasCurrentGrant($recipientAccountId, $projectId, (string) $source->tender_id)) {
            return null;
        }

        return [
            'code' => 'tender-alternative-decision-recorded',
            'targetPath' => '/dashboard/tenders/'.rawurlencode((string) $source->tender_id).'/documents',
        ];
    }

    /** @return array{code:string,targetPath:string}|null */
    public function resolveForEvent(
        string $projectId,
        string $sourceId,
        int $businessVersion,
        string $recipientAccountId,
        string $sourceEventId,
    ): ?array {
        if (! Str::isUuid($sourceEventId)) {
            return null;
        }
        $source = DB::table('tender_alternative_decisions as decision')
            ->join('tender_alternatives as alternative', 'alternative.id', '=', 'decision.alternative_id')
            ->join('tender_packages as package', 'package.id', '=', 'alternative.tender_package_id')
            ->join('customer_accounts as decision_actor', 'decision_actor.id', '=', 'decision.decided_by_customer_account_id')
            ->where('alternative.id', $sourceId)
            ->where('decision.alternative_version', $businessVersion)
            ->where('package.project_id', $projectId)
            ->where('package.state', 'published')
            ->whereColumn('package.business_version', 'alternative.package_business_version')
            ->first(['package.id as tender_id', 'decision_actor.company_id as decision_company_id', 'decision.decision', 'decision.command_id']);
        if ($source === null) {
            return null;
        }

        $event = DB::table('outbox_messages')
            ->where('event_id', $sourceEventId)
            ->where('event_type', 'workflow.transition.committed')
            ->where('aggregate_type', 'tender.alternative')
            ->where('aggregate_id', $sourceId)
            ->where('scope_project_id', $projectId)
            ->first(['scope_company_id', 'payload']);
        if ($event === null) {
            return null;
        }
        try {
            $payload = json_decode((string) $event->payload, true, 512, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            return null;
        }

        $record = ['recordType' => 'tender.alternative', 'recordId' => $sourceId, 'businessVersion' => $businessVersion];
        if (! is_array($payload) || ! is_array($payload['producer'] ?? null) || ! is_array($payload['scope'] ?? null)
            || ! is_array($payload['payload'] ?? null) || ! is_array($payload['payload']['result'] ?? null)
            || ($payload['eventId'] ?? null) !== $sourceEventId
            || ($payload['eventType'] ?? null) !== 'workflow.transition.committed'
            || ($payload['schemaVersion'] ?? null) !== 2
            || ($payload['producer']['name'] ?? null) !== 'tender'
            || ($payload['causationId'] ?? null) !== $source->command_id
            || ! Json::sameValue($payload['source'] ?? null, $record)
            || ($payload['scope']['projectId'] ?? null) !== $projectId
            || ($payload['scope']['companyId'] ?? null) !== $source->decision_company_id
            || $event->scope_company_id !== $source->decision_company_id
            || ($payload['scope']['tenderId'] ?? null) !== $source->tender_id
            || ($payload['payload']['transition'] ?? null) !== 'tender.alternative.decision-recorded'
            || ($payload['payload']['result']['alternativeId'] ?? null) !== $sourceId
            || ($payload['payload']['result']['alternativeVersion'] ?? null) !== $businessVersion
            || ($payload['payload']['result']['decision'] ?? null) !== $source->decision
            || ! in_array($source->decision, ['admissible', 'not_admissible'], true)) {
            return null;
        }

        return $this->resolve($projectId, $sourceId, $businessVersion, $recipientAccountId);
    }

    private function decisionSource(string $projectId, string $alternativeId, int $businessVersion, string $recipientAccountId, string $companyId): ?object
    {
        $source = DB::table('tender_alternative_decisions as decision')
            ->join('tender_alternatives as alternative', 'alternative.id', '=', 'decision.alternative_id')
            ->join('tender_packages as package', 'package.id', '=', 'alternative.tender_package_id')
            ->join('tender_sealed_bids as bid', 'bid.id', '=', 'alternative.sealed_bid_id')
            ->leftJoin('tender_bid_revision_heads as bid_head', 'bid_head.base_bid_id', '=', 'bid.id')
            ->join('tender_registrations as registration', 'registration.id', '=', 'bid.registration_id')
            ->join('tender_evaluation_configurations as configuration', 'configuration.id', '=', 'decision.configuration_id')
            ->join('tender_evaluation_committee_members as member', function ($join): void {
                $join->on('member.configuration_id', '=', 'configuration.id')
                    ->on('member.customer_account_id', '=', 'decision.decided_by_customer_account_id')
                    ->on('member.role_reference', '=', 'decision.decider_role_reference');
            })
            ->where('alternative.id', $alternativeId)
            ->where('alternative.project_id', $projectId)
            ->where('alternative.company_id', $companyId)
            ->where('decision.alternative_version', $businessVersion)
            ->where('decision.company_id', $companyId)
            ->where('registration.company_id', $companyId)
            ->where('registration.representative_customer_account_id', $recipientAccountId)
            ->where('registration.state', 'registered')
            ->whereColumn('registration.project_id', 'package.project_id')
            ->whereColumn('bid.company_id', 'alternative.company_id')
            ->where('package.project_id', $projectId)
            ->where('package.state', 'published')
            ->whereColumn('package.business_version', 'alternative.package_business_version')
            ->whereColumn('bid.package_business_version', 'alternative.package_business_version')
            ->whereRaw('COALESCE(bid_head.current_business_version, bid.business_version) = alternative.bid_business_version')
            ->whereColumn('configuration.business_version', 'decision.configuration_business_version')
            ->whereColumn('configuration.package_business_version', 'package.business_version')
            ->whereColumn('configuration.alternative_decision_authority_account_id', 'decision.decided_by_customer_account_id')
            ->whereNotExists(static fn ($query) => $query->selectRaw('1')->from('tender_evaluation_configurations as newer')
                ->whereColumn('newer.tender_package_id', 'configuration.tender_package_id')
                ->whereColumn('newer.package_business_version', 'configuration.package_business_version')
                ->whereColumn('newer.business_version', '>', 'configuration.business_version'))
            ->whereExists(static fn ($query) => $query->selectRaw('1')->from('tender_alternative_events as event')
                ->whereColumn('event.alternative_id', 'alternative.id')
                ->whereColumn('event.alternative_version', 'decision.alternative_version')
                ->where('event.event_type', 'decision-recorded')->where('event.status', 'decided')
                ->whereColumn('event.configuration_id', 'decision.configuration_id')
                ->whereColumn('event.configuration_business_version', 'decision.configuration_business_version'))
            ->whereExists(static fn ($query) => $query->selectRaw('1')->from('tender_prequalification_attempts as attempt')
                ->join('tender_prequalification_decisions as qualification', 'qualification.attempt_id', '=', 'attempt.id')
                ->whereColumn('attempt.registration_id', 'registration.id')->where('attempt.status', 'submitted')
                ->where('qualification.decision', 'Pass')
                ->whereNotExists(static fn ($newer) => $newer->selectRaw('1')->from('tender_prequalification_attempts as later')
                    ->whereColumn('later.registration_id', 'attempt.registration_id')->whereColumn('later.attempt_number', '>', 'attempt.attempt_number')))
            ->first(['package.id as tender_id', 'decision.command_id', 'decision.decided_by_customer_account_id', 'decision.decider_role_reference']);
        if ($source === null || ! $this->hasCurrentEvaluatorGrant(
            (string) $source->decided_by_customer_account_id,
            (string) $source->decider_role_reference,
            $projectId,
            (string) $source->tender_id,
        )) {
            return null;
        }

        return $source;
    }

    private function hasCurrentGrant(string $accountId, string $projectId, string $tenderId): bool
    {
        return $this->access->allows(new ScopedAccessRequest(
            $accountId,
            'tender.bid.submit',
            ScopedGrantScope::tender($projectId, $tenderId),
            AppointmentRequirement::None,
            now(),
            ['contractor-estimator'],
            phase: 'Tender',
            recordState: 'published',
        ));
    }

    private function hasCurrentEvaluatorGrant(string $accountId, string $roleReference, string $projectId, string $tenderId): bool
    {
        return $this->authority->activeCustomerAccountForId($accountId) !== null
            && $this->access->allows(new ScopedAccessRequest(
                $accountId,
                'tender.evaluation.score',
                ScopedGrantScope::tender($projectId, $tenderId),
                AppointmentRequirement::None,
                now(),
                [$roleReference],
                phase: 'Tender',
                recordState: 'published',
            ));
    }
}
