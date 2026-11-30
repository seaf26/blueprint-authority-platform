<?php

namespace App\Modules\Tender\Services;

use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationEventSourceResolver;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationInboxAccessResolver;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use JsonException;

final readonly class TenderPrequalificationDecisionNoticeResolver implements ProjectNotificationEventSourceResolver, ProjectNotificationInboxAccessResolver
{
    public const SOURCE_TYPE = 'tender.prequalification.decision';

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
            ->where('package.project_id', $projectId)
            ->where('package.state', 'published')
            ->get(['package.id as tender_id']) as $registration) {
            if ($this->access->allows(new ScopedAccessRequest(
                $recipientAccountId,
                'tender.prequalification.submit',
                ScopedGrantScope::tender($projectId, (string) $registration->tender_id),
                AppointmentRequirement::None,
                now(),
                ['contractor-contracts-manager'],
                phase: 'Tender',
                recordState: 'published',
            ))) {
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

        $decision = DB::table('tender_prequalification_decisions as decision')
            ->join('tender_prequalification_attempts as attempt', 'attempt.id', '=', 'decision.attempt_id')
            ->join('tender_registrations as registration', 'registration.id', '=', 'attempt.registration_id')
            ->join('tender_packages as package', 'package.id', '=', 'attempt.tender_package_id')
            ->where('decision.id', $sourceId)
            ->where('package.project_id', $projectId)
            ->where('package.state', 'published')
            ->where('package.business_version', $businessVersion)
            ->where('attempt.company_id', $account->company_id)
            ->where('registration.project_id', $projectId)
            ->where('registration.company_id', $account->company_id)
            ->where('registration.representative_customer_account_id', $recipientAccountId)
            ->where('registration.state', 'registered')
            ->where('attempt.status', 'submitted')
            ->first(['attempt.tender_package_id']);
        if ($decision === null) {
            return null;
        }

        $tenderId = (string) $decision->tender_package_id;
        if (! $this->access->allows(new ScopedAccessRequest(
            $recipientAccountId,
            'tender.prequalification.submit',
            ScopedGrantScope::tender($projectId, $tenderId),
            AppointmentRequirement::None,
            now(),
            ['contractor-contracts-manager'],
            phase: 'Tender',
            recordState: 'published',
        ))) {
            return null;
        }

        return [
            'code' => 'tender-prequalification-decision-recorded',
            'targetPath' => '/dashboard/tenders/'.rawurlencode($tenderId).'/prequalification',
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

        $source = DB::table('tender_prequalification_decisions as decision')
            ->join('tender_prequalification_attempts as attempt', 'attempt.id', '=', 'decision.attempt_id')
            ->join('tender_packages as package', 'package.id', '=', 'attempt.tender_package_id')
            ->where('decision.id', $sourceId)
            ->where('package.project_id', $projectId)
            ->where('package.state', 'published')
            ->where('package.business_version', $businessVersion)
            ->first(['package.id as tender_id', 'package.owner_company_id', 'decision.decision', 'decision.command_id']);
        if ($source === null) {
            return null;
        }

        $event = DB::table('outbox_messages')
            ->where('event_id', $sourceEventId)
            ->where('event_type', 'workflow.transition.committed')
            ->where('aggregate_type', 'tender.qualification')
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

        $record = ['recordType' => 'tender.qualification', 'recordId' => $sourceId, 'businessVersion' => $businessVersion];
        if (! is_array($payload)
            || ! is_array($payload['producer'] ?? null)
            || ! is_array($payload['scope'] ?? null)
            || ! is_array($payload['payload'] ?? null)
            || ($payload['eventId'] ?? null) !== $sourceEventId
            || ($payload['eventType'] ?? null) !== 'workflow.transition.committed'
            || ($payload['schemaVersion'] ?? null) !== 2
            || ($payload['producer']['name'] ?? null) !== 'tender'
            || ($payload['causationId'] ?? null) !== $source->command_id
            || $this->sameJson($payload['source'] ?? null, $record) !== true
            || ($payload['scope']['projectId'] ?? null) !== $projectId
            || ($payload['scope']['companyId'] ?? null) !== $source->owner_company_id
            || ($payload['scope']['tenderId'] ?? null) !== $source->tender_id
            || $event->scope_company_id !== $source->owner_company_id
            || ($payload['payload']['transition'] ?? null) !== 'tender.prequalification.evaluate'
            || $this->sameJson($payload['payload']['result'] ?? null, $record) !== true
            || ($payload['payload']['decision'] ?? null) !== $source->decision
            || ! in_array($source->decision, ['Pass', 'Fail'], true)) {
            return null;
        }

        return $this->resolve($projectId, $sourceId, $businessVersion, $recipientAccountId);
    }

    /** @param array<string, mixed> $right */
    private function sameJson(mixed $left, array $right): bool
    {
        return is_array($left)
            && $left === $right;
    }
}
