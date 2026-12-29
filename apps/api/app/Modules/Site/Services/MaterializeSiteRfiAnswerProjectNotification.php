<?php

namespace App\Modules\Site\Services;

use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;
use App\Modules\Foundation\Services\WorkflowEventInbox;
use App\Modules\Foundation\Services\WorkflowOutboxConsumer;
use App\Modules\ProjectNotifications\Services\ProjectNotifications;
use App\Modules\Site\Repositories\Contracts\SiteRfiRepository;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Database-only delivery of a committed Site RFI answer notice into Project Notifications. */
final readonly class MaterializeSiteRfiAnswerProjectNotification implements WorkflowOutboxConsumer
{
    private const CONSUMER_ID = 'site.rfi-answer-project-notification.v1';

    public function __construct(
        private WorkflowEventInbox $inbox,
        private ProjectNotifications $notifications,
        private SiteRfiRepository $rfis,
        private SiteContractSourceReader $contracts,
    ) {}

    public function eventTypes(): array
    {
        return ['communications.project-notification.requested'];
    }

    public function supports(WorkflowOutboxMessagePublished $event): bool
    {
        $intent = $event->payload['project_notification'] ?? null;

        return $event->eventType === 'communications.project-notification.requested'
            && $event->schemaVersion === 1
            && is_array($intent)
            && ($intent['source_type'] ?? null) === SiteRfiAnswerProjectNotificationResolver::SOURCE_TYPE;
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

            if (! $this->sourceEventHasSameScope($event, $parsed)) {
                $this->attempt($event, $parsed['source_event_id'], $parsed['recipient_account_id'], $parsed['contract_id'], 'suppressed', 'source-scope-unavailable');

                return;
            }

            if (! $this->notifications->recordIfCurrent(
                $parsed['source_event_id'],
                $parsed['project_id'],
                $parsed['recipient_account_id'],
                SiteRfiAnswerProjectNotificationResolver::SOURCE_TYPE,
                $parsed['source_record_id'],
                $parsed['source_business_version'],
                Carbon::parse($event->occurredAt),
            )) {
                $this->attempt($event, $parsed['source_event_id'], $parsed['recipient_account_id'], $parsed['contract_id'], 'suppressed', 'current-authority-unavailable');

                return;
            }

            $this->attempt($event, $parsed['source_event_id'], $parsed['recipient_account_id'], $parsed['contract_id'], 'materialized', null);
        });
    }

    /** @return array{contract_id:string,project_id:string,recipient_account_id:string,source_business_version:int,source_event_id:string,source_record_id:string}|null */
    private function parse(mixed $intent, WorkflowOutboxMessagePublished $event): ?array
    {
        if (! is_array($intent)) {
            return null;
        }
        $keys = array_keys($intent);
        sort($keys);
        $expected = ['contract_id', 'project_id', 'recipient_account_id', 'source_business_version', 'source_event_id', 'source_record_id', 'source_type'];
        sort($expected);
        if ($keys !== $expected || ! Str::isUuid($intent['contract_id'] ?? null) || ! Str::isUuid($intent['project_id'] ?? null)
            || ! Str::isUuid($intent['recipient_account_id'] ?? null) || ! Str::isUuid($intent['source_event_id'] ?? null)
            || ! Str::isUuid($intent['source_record_id'] ?? null) || ! is_int($intent['source_business_version'] ?? null)
            || $intent['source_business_version'] < 2 || $intent['source_type'] !== SiteRfiAnswerProjectNotificationResolver::SOURCE_TYPE
            || ! Str::isUuid($event->scopeCompanyId ?? null) || $event->scopeProjectId !== $intent['project_id']
            || $event->aggregateType !== 'site.rfi' || $event->aggregateId !== $intent['source_record_id']
            || $event->eventId === $intent['source_event_id']) {
            return null;
        }

        return [
            'contract_id' => $intent['contract_id'],
            'project_id' => $intent['project_id'],
            'recipient_account_id' => $intent['recipient_account_id'],
            'source_business_version' => $intent['source_business_version'],
            'source_event_id' => $intent['source_event_id'],
            'source_record_id' => $intent['source_record_id'],
        ];
    }

    /** @param array{contract_id:string,project_id:string,recipient_account_id:string,source_business_version:int,source_event_id:string,source_record_id:string} $intent */
    private function sourceEventHasSameScope(WorkflowOutboxMessagePublished $event, array $intent): bool
    {
        $rfi = $this->rfis->rfi($intent['source_record_id']);
        $contract = $rfi === null ? null : $this->contracts->contractForSite($rfi->contract_id);

        return $rfi !== null && $contract !== null && $rfi->contract_id === $intent['contract_id']
            && $rfi->project_id === $intent['project_id'] && $contract->id === $intent['contract_id']
            && $contract->projectId === $intent['project_id'] && (int) $rfi->contract_business_version === $contract->businessVersion
            && DB::table('outbox_messages')
                ->where('event_id', $intent['source_event_id'])
                ->where('event_type', 'workflow.transition.committed')
                ->where('aggregate_type', 'site.rfi')
                ->where('aggregate_id', $intent['source_record_id'])
                ->where('scope_company_id', $event->scopeCompanyId)
                ->where('scope_project_id', $intent['project_id'])
                ->exists();
    }

    private function attempt(WorkflowOutboxMessagePublished $event, ?string $sourceEventId, ?string $recipientAccountId, ?string $contractId, string $outcome, ?string $failureCode): void
    {
        $at = now();
        DB::table('site_project_notification_delivery_attempts')->insert([
            'id' => (string) Str::uuid(),
            'event_id' => $event->eventId,
            'source_event_id' => $sourceEventId,
            'recipient_customer_account_id' => $recipientAccountId,
            'contract_id' => $contractId,
            'attempt_number' => $event->attempt,
            'outcome' => $outcome,
            'failure_code' => $failureCode,
            'recorded_at' => $at,
            'created_at' => $at,
        ]);
    }
}
