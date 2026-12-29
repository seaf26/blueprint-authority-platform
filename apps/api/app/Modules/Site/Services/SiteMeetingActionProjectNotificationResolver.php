<?php

namespace App\Modules\Site\Services;

use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationEventSourceResolver;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationInboxAccessResolver;
use App\Modules\Site\Repositories\Contracts\SiteMeetingMinutesRepository;
use App\Support\Json;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use JsonException;

final readonly class SiteMeetingActionProjectNotificationResolver implements ProjectNotificationEventSourceResolver, ProjectNotificationInboxAccessResolver
{
    public const SOURCE_TYPE = 'site.meeting-action.completed';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteMeetingMinutesRepository $minutes,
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
        foreach (DB::table('project_notifications')->where('project_id', $projectId)
            ->where('recipient_customer_account_id', $recipientAccountId)->where('source_type', self::SOURCE_TYPE)
            ->orderByDesc('occurred_at')->limit(100)->get(['source_record_id', 'source_business_version', 'source_event_id']) as $row) {
            if ($this->resolveForEvent($projectId, $row->source_record_id, (int) $row->source_business_version, $recipientAccountId, $row->source_event_id) !== null) {
                return true;
            }
        }

        return false;
    }

    public function resolve(string $projectId, string $sourceId, int $businessVersion, string $recipientAccountId): ?array
    {
        return null;
    }

    /** @return array{code:string,targetPath:string}|null */
    public function resolveForEvent(string $projectId, string $sourceId, int $businessVersion, string $recipientAccountId, string $sourceEventId): ?array
    {
        if (! Str::isUuid($projectId) || ! Str::isUuid($sourceId) || ! Str::isUuid($recipientAccountId)
            || ! Str::isUuid($sourceEventId) || $businessVersion < 1) {
            return null;
        }
        $action = $this->minutes->action($sourceId);
        $minutes = $action === null ? null : $this->minutes->minutes($action->meeting_minutes_id);
        $contract = $minutes === null ? null : $this->contracts->contractForSite($minutes->contract_id);
        $account = $this->authority->activeCustomerAccountForId($recipientAccountId);
        $event = DB::table('outbox_messages')->where('event_id', $sourceEventId)->where('event_type', 'workflow.transition.committed')
            ->where('aggregate_type', 'site.meeting-action')->where('aggregate_id', $sourceId)->where('scope_project_id', $projectId)
            ->first(['scope_company_id', 'payload', 'occurred_at']);
        $completion = DB::table('site_meeting_action_completions')->where('action_id', $sourceId)->first(['command_id', 'completed_by_customer_account_id', 'completed_by_company_id']);
        $command = $completion === null ? null : DB::table('site_meeting_commands')->where('command_id', $completion->command_id)->first(['command_type', 'meeting_minutes_id', 'actor_customer_account_id', 'result']);
        if ($action === null || $minutes === null || $contract === null || $account === null || $event === null || $completion === null || $command === null
            || $contract->projectId !== $projectId || $minutes->project_id !== $projectId || $action->meeting_minutes_id !== $minutes->id
            || (int) $action->business_version !== $businessVersion || (int) $minutes->business_version !== (int) $action->meeting_minutes_business_version
            || $action->completed_at === null || ! in_array($recipientAccountId, [$action->owner_customer_account_id, $minutes->issued_by_customer_account_id], true)
            || ($recipientAccountId === $action->owner_customer_account_id && $account->company_id !== $action->owner_company_id)
            || ($recipientAccountId === $minutes->issued_by_customer_account_id && $account->company_id !== $minutes->issued_by_company_id)
            || $contract->id !== $minutes->contract_id || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || (int) $minutes->contract_business_version !== $contract->businessVersion
            || $completion->completed_by_customer_account_id !== $action->owner_customer_account_id
            || $completion->completed_by_company_id !== $action->owner_company_id
            || $command->command_type !== 'site.meeting.action.complete' || $command->meeting_minutes_id !== $minutes->id
            || $command->actor_customer_account_id !== $completion->completed_by_customer_account_id) {
            return null;
        }
        try {
            $payload = json_decode((string) $event->payload, true, 512, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            return null;
        }
        $record = ['recordType' => 'site-meeting-action', 'recordId' => $sourceId, 'businessVersion' => $businessVersion];
        $commandResult = json_decode((string) $command->result, true);
        $completionEvidence = $action->completion_evidence_file_version_ids;
        if (! is_array($payload) || ! is_string($payload['occurredAt'] ?? null)) {
            return null;
        }
        try {
            // The saved event keeps fractions of a second that the completed_at column drops.
            $sourceOccurredAt = Carbon::parse($payload['occurredAt'])->startOfSecond();
        } catch (\Throwable) {
            return null;
        }
        if (($payload['eventId'] ?? null) !== $sourceEventId
            || ($payload['eventType'] ?? null) !== 'workflow.transition.committed' || ($payload['schemaVersion'] ?? null) !== 2
            || ($payload['producer']['name'] ?? null) !== 'site-contract' || ($payload['payload']['transition'] ?? null) !== 'site.meeting.action.complete'
            || ! Json::sameValue($payload['source'] ?? null, $record) || ! Json::sameValue($payload['payload']['result'] ?? null, $record)
            || ($payload['scope']['projectId'] ?? null) !== $projectId || ($payload['scope']['contractId'] ?? null) !== $contract->id
            || ($event->scope_company_id !== $completion->completed_by_company_id)
            || ($payload['attribution']['actorId'] ?? null) !== $completion->completed_by_customer_account_id
            || ($payload['attribution']['organisationId'] ?? null) !== $completion->completed_by_company_id
            || ($payload['causationId'] ?? null) !== $completion->command_id
            || ! $sourceOccurredAt->equalTo(Carbon::parse($action->completed_at))
            || ! Carbon::parse($event->occurred_at)->equalTo(Carbon::parse($action->completed_at))
            || ! is_array($commandResult) || ($commandResult['outcome'] ?? null) !== 'committed'
            || ! Json::sameValue($commandResult['ref'] ?? null, $record) || ($commandResult['state'] ?? null) !== 'completed'
            || ($commandResult['completionEvidenceFileVersionIds'] ?? null) !== $completionEvidence) {
            return null;
        }
        $roleIds = $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $account->id, 'site.meeting.read', ScopedGrantScope::contract($projectId, $contract->id), AppointmentRequirement::None, now(), phase: 'Execution',
        ));
        if ($roleIds === []) {
            return null;
        }

        return [
            'code' => 'site-meeting-action-completed',
            'targetPath' => '/dashboard/site?projectId='.$projectId.'&contractId='.$contract->id.'&meetingMinutesId='.$minutes->id.'#site-meeting-minutes',
        ];
    }
}
