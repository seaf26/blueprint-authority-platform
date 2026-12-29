<?php

namespace App\Modules\Site\Services;

use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;
use App\Modules\Foundation\Services\WorkflowEventInbox;
use App\Modules\Foundation\Services\WorkflowOutboxConsumer;
use App\Modules\ProjectNotifications\Services\ProjectNotifications;
use App\Modules\Site\Repositories\Contracts\SiteMeetingMinutesRepository;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Materializes committed meeting-action notices only for accounts pinned by the immutable records. */
final readonly class MaterializeSiteMeetingActionProjectNotification implements WorkflowOutboxConsumer
{
    private const CONSUMER_ID = 'site.meeting-action-project-notification.v1';

    public function __construct(
        private WorkflowEventInbox $inbox,
        private ProjectNotifications $notifications,
        private SiteMeetingMinutesRepository $minutes,
    ) {}

    public function eventTypes(): array
    {
        return ['communications.project-notification.requested'];
    }

    public function supports(WorkflowOutboxMessagePublished $event): bool
    {
        $intent = $event->payload['project_notification'] ?? null;

        return $event->eventType === 'communications.project-notification.requested'
            && $event->schemaVersion === 1 && is_array($intent)
            && ($intent['source_type'] ?? null) === SiteMeetingActionProjectNotificationResolver::SOURCE_TYPE;
    }

    public function consume(WorkflowOutboxMessagePublished $event): void
    {
        $intent = $event->payload['project_notification'] ?? null;
        $this->inbox->consume(self::CONSUMER_ID, $event->eventId, function () use ($event, $intent): void {
            $parsed = $this->parse($intent, $event);
            if ($parsed === null) {
                $this->attempt($event, null, null, null, 'failed', 'invalid-intent');

                return;
            }

            $action = $this->minutes->action($parsed['source_record_id']);
            $minutes = $action === null ? null : $this->minutes->minutes($action->meeting_minutes_id);
            $sourceEvent = DB::table('outbox_messages')
                ->where('event_id', $parsed['source_event_id'])
                ->where('event_type', 'workflow.transition.committed')
                ->where('aggregate_type', 'site.meeting-action')
                ->where('aggregate_id', $parsed['source_record_id'])
                ->where('scope_company_id', $event->scopeCompanyId)
                ->where('scope_project_id', $parsed['project_id'])
                ->first(['occurred_at']);
            $sourceCurrent = $action !== null && $minutes !== null && $sourceEvent !== null
                && $minutes->contract_id === $parsed['contract_id'] && $minutes->project_id === $parsed['project_id']
                && $action->meeting_minutes_id === $parsed['meeting_minutes_id']
                && (int) $action->business_version === $parsed['source_business_version']
                && (int) $minutes->business_version === $parsed['meeting_minutes_business_version']
                && (int) $action->meeting_minutes_business_version === $parsed['meeting_minutes_business_version']
                && Carbon::parse($sourceEvent->occurred_at)->equalTo(Carbon::parse($event->occurredAt))
                && in_array($parsed['recipient_account_id'], [$action->owner_customer_account_id, $minutes->issued_by_customer_account_id], true);
            if (! $sourceCurrent || ! $this->notifications->recordIfCurrent(
                $parsed['source_event_id'], $parsed['project_id'], $parsed['recipient_account_id'],
                SiteMeetingActionProjectNotificationResolver::SOURCE_TYPE, $parsed['source_record_id'],
                $parsed['source_business_version'], Carbon::parse($event->occurredAt),
            )) {
                $this->attempt($event, $parsed['source_event_id'], $parsed['recipient_account_id'], $parsed['contract_id'], 'suppressed', 'current-authority-unavailable');

                return;
            }

            $this->attempt($event, $parsed['source_event_id'], $parsed['recipient_account_id'], $parsed['contract_id'], 'materialized', null);
        });
    }

    /** @return array{contract_id:string,meeting_minutes_business_version:int,meeting_minutes_id:string,project_id:string,recipient_account_id:string,source_business_version:int,source_event_id:string,source_record_id:string}|null */
    private function parse(mixed $intent, WorkflowOutboxMessagePublished $event): ?array
    {
        if (! is_array($intent)) {
            return null;
        }
        $keys = array_keys($intent);
        sort($keys);
        $expected = ['contract_id', 'meeting_minutes_business_version', 'meeting_minutes_id', 'project_id', 'recipient_account_id', 'source_business_version', 'source_event_id', 'source_record_id', 'source_type'];
        sort($expected);
        if ($keys !== $expected || ! Str::isUuid($intent['contract_id'] ?? null) || ! Str::isUuid($intent['meeting_minutes_id'] ?? null)
            || ! Str::isUuid($intent['project_id'] ?? null) || ! Str::isUuid($intent['recipient_account_id'] ?? null)
            || ! Str::isUuid($intent['source_event_id'] ?? null) || ! Str::isUuid($intent['source_record_id'] ?? null)
            || ! is_int($intent['source_business_version'] ?? null) || $intent['source_business_version'] < 1
            || ! is_int($intent['meeting_minutes_business_version'] ?? null) || $intent['meeting_minutes_business_version'] < 1
            || $intent['source_type'] !== SiteMeetingActionProjectNotificationResolver::SOURCE_TYPE
            || ! Str::isUuid($event->scopeCompanyId ?? null) || $event->scopeProjectId !== $intent['project_id']
            || $event->aggregateType !== 'site.meeting-action' || $event->aggregateId !== $intent['source_record_id']
            || $event->eventId === $intent['source_event_id']) {
            return null;
        }

        return [
            'contract_id' => $intent['contract_id'], 'meeting_minutes_business_version' => $intent['meeting_minutes_business_version'],
            'meeting_minutes_id' => $intent['meeting_minutes_id'], 'project_id' => $intent['project_id'],
            'recipient_account_id' => $intent['recipient_account_id'], 'source_business_version' => $intent['source_business_version'],
            'source_event_id' => $intent['source_event_id'], 'source_record_id' => $intent['source_record_id'],
        ];
    }

    private function attempt(WorkflowOutboxMessagePublished $event, ?string $sourceEventId, ?string $recipientAccountId, ?string $contractId, string $outcome, ?string $failureCode): void
    {
        $at = now();
        DB::table('site_project_notification_delivery_attempts')->insert([
            'id' => (string) Str::uuid(), 'event_id' => $event->eventId, 'source_event_id' => $sourceEventId,
            'recipient_customer_account_id' => $recipientAccountId, 'contract_id' => $contractId,
            'attempt_number' => $event->attempt, 'outcome' => $outcome, 'failure_code' => $failureCode,
            'recorded_at' => $at, 'created_at' => $at,
        ]);
    }
}
