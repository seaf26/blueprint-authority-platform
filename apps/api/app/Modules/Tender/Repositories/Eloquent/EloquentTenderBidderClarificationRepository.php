<?php

namespace App\Modules\Tender\Repositories\Eloquent;

use App\Modules\Tender\Repositories\Contracts\TenderBidderClarificationRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class EloquentTenderBidderClarificationRepository implements TenderBidderClarificationRepository
{
    public function packageForUpdate(string $tenderId): ?array
    {
        $row = DB::table('tender_packages')->where('id', $tenderId)->lockForUpdate()->first();

        return $row === null ? null : (array) $row;
    }

    public function packageForRead(string $tenderId): ?array
    {
        $row = DB::table('tender_packages')->where('id', $tenderId)->first();

        return $row === null ? null : (array) $row;
    }

    public function eligibleBidForUpdate(string $tenderId, string $bidId): ?array
    {
        $row = DB::table('tender_sealed_bids as bid')
            ->join('tender_registrations as registration', 'registration.id', '=', 'bid.registration_id')
            ->leftJoin('tender_bid_revision_heads as head', 'head.base_bid_id', '=', 'bid.id')
            ->join('tender_prequalification_attempts as attempt', 'attempt.registration_id', '=', 'registration.id')
            ->join('tender_prequalification_decisions as decision', 'decision.attempt_id', '=', 'attempt.id')
            ->where('bid.id', $bidId)->where('bid.tender_package_id', $tenderId)->where('registration.state', 'registered')
            ->where('attempt.status', 'submitted')->where('decision.decision', 'Pass')
            ->whereNotExists(static fn ($query) => $query->selectRaw('1')->from('tender_prequalification_attempts as newer')->whereColumn('newer.registration_id', 'attempt.registration_id')->whereColumn('newer.attempt_number', '>', 'attempt.attempt_number'))
            ->lockForUpdate()->first(['bid.id', 'bid.company_id', 'bid.package_business_version', 'bid.registration_id', 'registration.business_version as registration_business_version', 'attempt.package_business_version as attempt_package_business_version', 'attempt.registration_business_version as attempt_registration_business_version', DB::raw('COALESCE(head.current_business_version, bid.business_version) as business_version')]);
        if ($row === null || (int) $row->business_version < 1 || (int) $row->package_business_version !== (int) $row->attempt_package_business_version || (int) $row->registration_business_version !== (int) $row->attempt_registration_business_version) {
            return null;
        }

        return (array) $row;
    }

    public function recipientIsAuthorized(string $bidderCompanyId, string $recipient): bool
    {
        return DB::table('customer_accounts as account')->join('customer_account_login_identities as identity', 'identity.customer_account_id', '=', 'account.id')->join('users', 'users.id', '=', 'identity.user_id')->where('account.company_id', $bidderCompanyId)->where('account.status', 'active')->whereRaw('LOWER(users.email) = ?', [mb_strtolower($recipient)])->exists();
    }

    public function requestByCommandForUpdate(string $commandId): ?array
    {
        $row = DB::table('tender_bidder_clarification_requests')->where('command_id', $commandId)->lockForUpdate()->first();

        return $row === null ? null : (array) $row;
    }

    public function createRequest(array $facts): array
    {
        $at = now();
        $id = (string) Str::uuid();
        DB::table('tender_bidder_clarification_requests')->insert(['id' => $id, 'tender_package_id' => $facts['tender_id'], 'project_id' => $facts['project_id'], 'sealed_bid_id' => $facts['bid_id'], 'bidder_company_id' => $facts['bidder_company_id'], 'bid_business_version' => $facts['bid_version'], 'package_business_version' => $facts['package_business_version'], 'recipient' => $facts['recipient'], 'content' => $facts['content'], 'confirmed_by_customer_account_id' => $facts['actor_id'], 'confirmed_role_reference' => $facts['role_reference'], 'correlation_token' => $facts['correlation_token'], 'response_deadline' => $facts['response_deadline'], 'command_id' => $facts['command_id'], 'command_fingerprint' => $facts['fingerprint'], 'requested_at' => $at, 'created_at' => $at, 'updated_at' => $at]);
        $record = ['request_id' => $id, 'tender_id' => $facts['tender_id'], 'bid_id' => $facts['bid_id'], 'bid_version' => $facts['bid_version'], 'package_version' => $facts['package_business_version'], 'recipient' => $facts['recipient'], 'content' => $facts['content'], 'confirmed_by' => $facts['actor_id'], 'correlation_token' => $facts['correlation_token'], 'response_deadline' => $facts['response_deadline']?->toISOString()];
        $this->auditAndOutbox('tender.bidder-clarification.request', $facts, $record, $at);

        return $record;
    }

    public function requestByIdForUpdate(string $tenderId, string $requestId): ?array
    {
        $row = DB::table('tender_bidder_clarification_requests')
            ->where('tender_package_id', $tenderId)
            ->where('id', $requestId)
            ->lockForUpdate()
            ->first();

        return $row === null ? null : (array) $row;
    }

    public function requestsForBidder(string $tenderId, string $bidderCompanyId): array
    {
        return DB::table('tender_bidder_clarification_requests')
            ->where('tender_package_id', $tenderId)
            ->where('bidder_company_id', $bidderCompanyId)
            ->orderByDesc('requested_at')
            ->get(['id', 'sealed_bid_id', 'bid_business_version', 'package_business_version', 'content', 'response_deadline', 'requested_at'])
            ->map(static function (object $request): array {
                $responses = DB::table('tender_bidder_clarification_responses')
                    ->where('request_id', $request->id)
                    ->orderBy('response_number')
                    ->get(['id', 'response_number', 'response_text', 'submitted_at'])
                    ->map(static fn (object $response): array => [
                        'response_id' => $response->id,
                        'response_number' => (int) $response->response_number,
                        'response_text' => $response->response_text,
                        'submitted_at' => $response->submitted_at,
                    ])->all();

                return [
                    'request_id' => $request->id,
                    'bid_id' => $request->sealed_bid_id,
                    'bid_version' => (int) $request->bid_business_version,
                    'package_version' => (int) $request->package_business_version,
                    'content' => $request->content,
                    'response_deadline' => $request->response_deadline,
                    'requested_at' => $request->requested_at,
                    'responses' => $responses,
                ];
            })->all();
    }

    public function requestsForTenderCommittee(string $tenderId): array
    {
        return DB::table('tender_bidder_clarification_requests')->where('tender_package_id', $tenderId)->orderByDesc('requested_at')->get()
            ->map(function (object $request): array {
                return [
                    'request_id' => $request->id, 'bid_id' => $request->sealed_bid_id,
                    'bid_version' => (int) $request->bid_business_version, 'package_version' => (int) $request->package_business_version,
                    'recipient' => $request->recipient, 'content' => $request->content,
                    'response_deadline' => $request->response_deadline, 'requested_at' => $request->requested_at,
                    'responses' => DB::table('tender_bidder_clarification_responses')->where('request_id', $request->id)->orderBy('response_number')->get(['id', 'response_number', 'response_text', 'submitted_at'])
                        ->map(static fn (object $response): array => ['response_id' => $response->id, 'response_number' => (int) $response->response_number, 'response_text' => $response->response_text, 'submitted_at' => $response->submitted_at])->all(),
                ];
            })->all();
    }

    public function responseByCommandForUpdate(string $tenderId, string $commandId): ?array
    {
        $row = DB::table('tender_bidder_clarification_responses')
            ->where('tender_package_id', $tenderId)
            ->where('command_id', $commandId)
            ->lockForUpdate()
            ->first();

        return $row === null ? null : (array) $row;
    }

    public function nextResponseNumberForUpdate(string $requestId): int
    {
        return (int) DB::table('tender_bidder_clarification_responses')
            ->where('request_id', $requestId)
            ->lockForUpdate()
            ->max('response_number') + 1;
    }

    public function createPortalResponse(array $facts): array
    {
        $at = now();
        $id = (string) Str::uuid();
        DB::table('tender_bidder_clarification_responses')->insert([
            'id' => $id,
            'request_id' => $facts['request']['id'],
            'tender_package_id' => $facts['tender_id'],
            'project_id' => $facts['project_id'],
            'sealed_bid_id' => $facts['request']['sealed_bid_id'],
            'bidder_company_id' => $facts['bidder_company_id'],
            'responder_customer_account_id' => $facts['actor_id'],
            'package_business_version' => $facts['request']['package_business_version'],
            'bid_business_version' => $facts['request']['bid_business_version'],
            'response_number' => $facts['response_number'],
            'response_text' => $facts['response_text'],
            'command_id' => $facts['command_id'],
            'command_fingerprint' => $facts['fingerprint'],
            'submitted_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ]);
        $record = [
            'status' => 'submitted',
            'response_id' => $id,
            'request_id' => $facts['request']['id'],
            'tender_id' => $facts['tender_id'],
            'bid_id' => $facts['request']['sealed_bid_id'],
            'bid_version' => (int) $facts['request']['bid_business_version'],
            'package_version' => (int) $facts['request']['package_business_version'],
            'response_number' => $facts['response_number'],
            'response_text' => $facts['response_text'],
            'submitted_at' => $at->toISOString(),
        ];
        $auditRecord = array_diff_key($record, ['response_text' => true]);
        $this->auditAndOutbox('tender.bidder-clarification.portal-response.submit', [
            'tender_id' => $facts['tender_id'],
            'project_id' => $facts['project_id'],
            'bidder_company_id' => $facts['bidder_company_id'],
            'actor_id' => $facts['actor_id'],
            'role_reference' => $facts['role_reference'],
            'command_id' => $facts['command_id'],
        ], $auditRecord, $at, 'tender.bidder-clarification.response', $id, (int) $facts['response_number']);

        return $record;
    }

    public function replyByProviderMessageForUpdate(string $providerMessageId): ?array
    {
        $row = DB::table('tender_bidder_clarification_email_replies')->where('provider_message_id', $providerMessageId)->lockForUpdate()->first();

        return $row === null ? null : (array) $row;
    }

    public function requestsByCorrelationTokenForUpdate(string $correlationToken): array
    {
        return DB::table('tender_bidder_clarification_requests')->where('correlation_token', $correlationToken)->lockForUpdate()->get()->map(static fn (object $row): array => (array) $row)->all();
    }

    public function associateReply(array $facts): array
    {
        $at = now();
        $id = (string) Str::uuid();
        DB::table('tender_bidder_clarification_email_replies')->insert(['id' => $id, 'provider_message_id' => $facts['provider_message_id'], 'request_id' => $facts['request']['id'], 'sender' => $facts['sender'], 'correlation_token' => $facts['correlation_token'], 'payload' => json_encode($facts['payload'], JSON_THROW_ON_ERROR), 'status' => 'associated', 'received_at' => $at, 'created_at' => $at]);
        $record = ['status' => 'associated', 'tender_id' => $facts['request']['tender_package_id'], 'bid_id' => $facts['request']['sealed_bid_id'], 'request_id' => $facts['request']['id']];
        $this->auditAndOutbox('tender.bidder-clarification.email.associate', ['tender_id' => $facts['request']['tender_package_id'], 'project_id' => $facts['request']['project_id'], 'bidder_company_id' => $facts['request']['bidder_company_id'], 'actor_id' => $facts['request']['confirmed_by_customer_account_id'], 'role_reference' => $facts['request']['confirmed_role_reference'], 'command_id' => $facts['provider_message_id']], $record, $at);

        return $record;
    }

    public function quarantineReply(array $facts): array
    {
        $at = now();
        $replyId = (string) Str::uuid();
        DB::table('tender_bidder_clarification_email_replies')->insert(['id' => $replyId, 'provider_message_id' => $facts['provider_message_id'], 'request_id' => null, 'sender' => $facts['sender'], 'correlation_token' => $facts['correlation_token'], 'payload' => json_encode($facts['payload'], JSON_THROW_ON_ERROR), 'status' => 'quarantined', 'received_at' => $at, 'created_at' => $at]);
        $quarantineId = (string) Str::uuid();
        DB::table('tender_bidder_clarification_quarantines')->insert(['id' => $quarantineId, 'email_reply_id' => $replyId, 'reason' => $facts['reason'], 'quarantined_at' => $at, 'created_at' => $at]);

        $request = $facts['request'] ?? null;
        $metadata = [
            'quarantineId' => $quarantineId,
            'sourceMessageId' => $facts['provider_message_id'],
            'sourceMessageDigest' => hash('sha256', json_encode([
                'provider_message_id' => $facts['provider_message_id'],
                'sender' => $facts['sender'],
                'correlation_token' => $facts['correlation_token'],
                'payload' => $facts['payload'],
            ], JSON_THROW_ON_ERROR)),
            'matchStatus' => match ($facts['reason']) {
                'unknown-correlation' => 'unmatched',
                'ambiguous-correlation' => 'ambiguous',
                default => 'mismatch',
            },
            'reason' => $facts['reason'],
        ];
        $scope = null;
        if ($request !== null) {
            $metadata['tenderId'] = $request['tender_package_id'];
            $metadata['requestId'] = $request['id'];
            $scope = [
                'companyId' => $request['bidder_company_id'],
                'projectId' => $request['project_id'],
                'tenderId' => $request['tender_package_id'],
            ];
        }

        $eventId = (string) Str::uuid();
        $event = [
            'eventId' => $eventId,
            'eventType' => 'tender.bidder-clarification.email.quarantined',
            'schemaVersion' => 1,
            'occurredAt' => $at->toISOString(),
            'aggregate' => ['type' => 'tender.bidder-clarification.quarantine', 'id' => $quarantineId],
            ...($scope === null ? [] : ['scope' => $scope]),
            'payload' => $metadata,
        ];
        DB::table('tender_bidder_clarification_quarantine_audits')->insert([
            'id' => (string) Str::uuid(),
            'event_id' => $eventId,
            'quarantine_id' => $quarantineId,
            'action' => 'tender.bidder-clarification.email.quarantine',
            'metadata' => json_encode($metadata, JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
        ]);
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(),
            'event_id' => $eventId,
            'event_type' => $event['eventType'],
            'schema_version' => 1,
            'aggregate_type' => 'tender.bidder-clarification.quarantine',
            'aggregate_id' => $quarantineId,
            'scope_company_id' => $request['bidder_company_id'] ?? null,
            'scope_project_id' => $request['project_id'] ?? null,
            'payload' => json_encode($event, JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ]);

        return ['status' => 'quarantined', 'reason' => $facts['reason']];
    }

    /**
     * @param  array<string,mixed>  $facts
     * @param  array<string,mixed>  $record
     */
    private function auditAndOutbox(string $transition, array $facts, array $record, mixed $at, string $aggregateType = 'tender.bidder-clarification', ?string $aggregateId = null, int $businessVersion = 1): void
    {
        DB::table('tender_package_audits')->insert(['id' => (string) Str::uuid(), 'action' => $transition, 'actor_customer_account_id' => $facts['actor_id'], 'company_id' => $facts['bidder_company_id'], 'project_id' => $facts['project_id'], 'tender_package_id' => $facts['tender_id'], 'metadata' => json_encode(['record' => $record], JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at]);
        $eventId = (string) Str::uuid();
        $sourceId = $aggregateId ?? $record['request_id'] ?? $record['bid_id'];
        $event = ['eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2, 'producer' => ['name' => 'tender', 'version' => '1.0.0'], 'source' => ['recordType' => $aggregateType, 'recordId' => $sourceId, 'businessVersion' => $businessVersion], 'scope' => ['projectId' => $facts['project_id'], 'companyId' => $facts['bidder_company_id'], 'tenderId' => $facts['tender_id']], 'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(), 'attribution' => ['actorId' => $facts['actor_id'], 'organisationId' => $facts['bidder_company_id'], 'roleReference' => $facts['role_reference']], 'correlationId' => (string) Str::uuid(), 'causationId' => $facts['command_id'], 'payload' => ['kind' => 'workflow-transition', 'transition' => $transition, 'result' => $record]];
        DB::table('outbox_messages')->insert(['id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => $event['eventType'], 'schema_version' => 2, 'aggregate_type' => $aggregateType, 'aggregate_id' => $sourceId, 'scope_company_id' => $facts['bidder_company_id'], 'scope_project_id' => $facts['project_id'], 'payload' => json_encode($event, JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at]);
    }
}
