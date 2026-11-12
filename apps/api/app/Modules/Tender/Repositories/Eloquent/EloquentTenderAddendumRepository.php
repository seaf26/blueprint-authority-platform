<?php

namespace App\Modules\Tender\Repositories\Eloquent;

use App\Modules\Tender\Repositories\Contracts\TenderAddendumRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class EloquentTenderAddendumRepository implements TenderAddendumRepository
{
    public function packageForUpdate(string $tenderId): ?array
    {
        $row = DB::table('tender_packages')->where('id', $tenderId)->lockForUpdate()->first();

        return $row === null ? null : (array) $row;
    }

    /** @return array<string,mixed>|null */
    public function package(string $tenderId): ?array
    {
        $row = DB::table('tender_packages')->where('id', $tenderId)->first();

        return $row === null ? null : (array) $row;
    }

    public function bidDeadline(string $tenderId): ?string
    {
        $extended = DB::table('tender_bid_deadline_versions')->where('tender_package_id', $tenderId)->orderByDesc('business_version')->value('deadline_at');
        if (is_string($extended)) {
            return $extended;
        }
        $value = DB::table('tender_prequalification_configurations')->where('tender_package_id', $tenderId)->value('bid_deadline');

        return is_string($value) ? $value : null;
    }

    /** @return list<array<string,mixed>> */
    public function pendingScopeChangeClarifications(string $tenderId): array
    {
        return DB::table('tender_clarifications as clarification')
            ->join('tender_clarification_responses as response', 'response.clarification_id', '=', 'clarification.id')
            ->where('clarification.tender_package_id', $tenderId)
            ->where('clarification.status', 'scope_change_pending')
            ->where('response.disposition', 'scope_change_pending')
            ->whereRaw('response.response_version = (select max(latest.response_version) from tender_clarification_responses as latest where latest.clarification_id = clarification.id)')
            ->whereNotExists(static fn ($query) => $query->selectRaw('1')
                ->from('tender_addenda as issued')
                ->whereColumn('issued.source_clarification_id', 'clarification.id')
                ->whereColumn('issued.source_response_version', 'response.response_version'))
            ->orderBy('clarification.asked_at')
            ->get([
                'clarification.id as clarification_id', 'clarification.question_text', 'clarification.source_file_version_id',
                'clarification.requester_company_id', 'clarification.asked_at', 'response.response_version',
                'response.answer_text', 'response.answered_at',
            ])->map(static fn (object $row): array => (array) $row)->all();
    }

    public function clarificationForUpdate(string $clarificationId, string $tenderId): ?array
    {
        $row = DB::table('tender_clarifications')->where('id', $clarificationId)->where('tender_package_id', $tenderId)->lockForUpdate()->first();

        return $row === null ? null : (array) $row;
    }

    public function responseForUpdate(string $clarificationId, int $responseVersion): ?array
    {
        $row = DB::table('tender_clarification_responses')->where('clarification_id', $clarificationId)->where('response_version', $responseVersion)->lockForUpdate()->first();

        return $row === null ? null : (array) $row;
    }

    public function addendumByCommandForUpdate(string $commandId): ?array
    {
        $row = DB::table('tender_addenda as addendum')
            ->leftJoin('tender_addenda as predecessor', 'predecessor.id', '=', 'addendum.supersedes_addendum_id')
            ->where('addendum.command_id', $commandId)
            ->lockForUpdate()->first(['addendum.*', 'predecessor.number as supersedes_number']);

        return $row === null ? null : (array) $row;
    }

    public function acknowledgementByCommandForUpdate(string $commandId): ?array
    {
        $row = DB::table('tender_addendum_acknowledgements')->where('command_id', $commandId)->lockForUpdate()->first();

        return $row === null ? null : (array) $row;
    }

    public function acknowledgementForCompany(string $addendumId, string $companyId): ?array
    {
        $row = DB::table('tender_addendum_acknowledgements')->where('addendum_id', $addendumId)->where('company_id', $companyId)->first();

        return $row === null ? null : (array) $row;
    }

    public function hasUnacknowledgedRecipientAddenda(string $tenderId, string $companyId): bool
    {
        return $this->unacknowledgedRecipientAddenda($tenderId, $companyId) !== [];
    }

    public function unacknowledgedRecipientAddendumNumbers(string $tenderId, string $companyId): array
    {
        return array_column($this->unacknowledgedRecipientAddenda($tenderId, $companyId), 'number');
    }

    public function unacknowledgedRecipientAddenda(string $tenderId, string $companyId): array
    {
        return DB::table('tender_addendum_recipients as recipient')
            ->join('tender_addenda as addendum', function ($join): void {
                $join->on('addendum.id', '=', 'recipient.addendum_id')
                    ->on('addendum.tender_package_id', '=', 'recipient.tender_package_id')
                    ->on('addendum.project_id', '=', 'recipient.project_id');
            })
            ->where('recipient.tender_package_id', $tenderId)
            ->where('recipient.company_id', $companyId)
            ->whereNotExists(static fn ($query) => $query->selectRaw('1')
                ->from('tender_addendum_acknowledgements as acknowledgement')
                ->whereColumn('acknowledgement.addendum_id', 'addendum.id')
                ->whereColumn('acknowledgement.tender_package_id', 'recipient.tender_package_id')
                ->whereColumn('acknowledgement.project_id', 'recipient.project_id')
                ->whereColumn('acknowledgement.addendum_version', 'addendum.business_version')
                ->whereColumn('acknowledgement.package_business_version', 'recipient.package_business_version')
                ->where('acknowledgement.company_id', $companyId))
            ->distinct()->orderBy('addendum.number')->orderBy('addendum.id')
            ->get(['addendum.id', 'addendum.number'])
            ->map(static fn (object $row): array => ['id' => (string) $row->id, 'number' => (int) $row->number])
            ->all();
    }

    public function responseAlreadyIssued(string $clarificationId, int $responseVersion): bool
    {
        return DB::table('tender_addenda')->where('source_clarification_id', $clarificationId)->where('source_response_version', $responseVersion)->exists();
    }

    public function addendumForNumberForUpdate(string $tenderId, int $number): ?array
    {
        $row = DB::table('tender_addenda')->where('tender_package_id', $tenderId)->where('number', $number)->lockForUpdate()->first();

        return $row === null ? null : (array) $row;
    }

    public function addendumForRecipientNumberForUpdate(string $tenderId, int $number, string $companyId): ?array
    {
        $row = DB::table('tender_addenda as addendum')
            ->join('tender_addendum_recipients as recipient', function ($join) use ($companyId): void {
                $join->on('recipient.addendum_id', '=', 'addendum.id')
                    ->on('recipient.tender_package_id', '=', 'addendum.tender_package_id')
                    ->on('recipient.project_id', '=', 'addendum.project_id')
                    ->where('recipient.company_id', '=', $companyId);
            })
            ->where('addendum.tender_package_id', $tenderId)
            ->where('addendum.number', $number)
            ->whereNotNull('recipient.package_business_version')
            ->where('recipient.package_business_version', '>', 0)
            ->lockForUpdate()->first(['addendum.*', 'recipient.package_business_version as recipient_package_business_version']);

        return $row === null ? null : (array) $row;
    }

    public function addendumIsSuperseded(string $addendumId): bool
    {
        return DB::table('tender_addenda')->where('supersedes_addendum_id', $addendumId)->exists();
    }

    public function nextNumberForUpdate(string $tenderId): int
    {
        return (int) DB::table('tender_addenda')->where('tender_package_id', $tenderId)->lockForUpdate()->max('number') + 1;
    }

    public function issue(array $facts, array $fileVersions): array
    {
        $at = now();
        $id = (string) Str::uuid();
        $eventId = (string) Str::uuid();
        $record = ['record_type' => 'tender.addendum', 'record_id' => $id, 'business_version' => 1];
        DB::table('tender_addenda')->insert([
            'id' => $id, 'tender_package_id' => $facts['tender_id'], 'project_id' => $facts['project_id'],
            'number' => $facts['number'], 'business_version' => 1, 'source_clarification_id' => $facts['clarification_id'],
            'source_response_id' => $facts['response_id'], 'source_response_version' => $facts['response_version'],
            'supersedes_addendum_id' => $facts['supersedes_addendum_id'],
            'issued_by_customer_account_id' => $facts['actor_id'], 'owner_company_id' => $facts['company_id'],
            'command_id' => $facts['command_id'], 'command_fingerprint' => $facts['fingerprint'], 'issued_at' => $at,
            'created_at' => $at, 'updated_at' => $at,
        ]);
        foreach ($fileVersions as $file) {
            DB::table('tender_addendum_file_versions')->insert([
                'id' => (string) Str::uuid(), 'addendum_id' => $id, 'file_version_id' => $file['file_version_id'],
                'document_kind' => $file['kind'], 'source_ref' => json_encode([
                    'recordType' => $file['owning_record_type'], 'recordId' => $file['owning_record_id'],
                    'businessVersion' => (int) $file['owning_business_version'],
                ], JSON_THROW_ON_ERROR), 'created_at' => $at,
            ]);
        }
        foreach (array_values(array_unique($facts['audience_company_ids'] ?? [])) as $companyId) {
            DB::table('tender_addendum_recipients')->insert([
                'id' => (string) Str::uuid(), 'addendum_id' => $id, 'tender_package_id' => $facts['tender_id'],
                'project_id' => $facts['project_id'], 'package_business_version' => $facts['package_business_version'],
                'company_id' => $companyId, 'created_at' => $at,
            ]);
        }
        $result = $record + ['number' => $facts['number'], 'package_business_version' => $facts['package_business_version'],
            'supersedes_number' => $facts['supersedes_number'],
            'source_clarification_id' => $facts['clarification_id'], 'source_response_id' => $facts['response_id'],
            'source_response_version' => $facts['response_version'], 'changed_file_version_ids' => array_column($fileVersions, 'file_version_id'), 'issued_at' => $at->toISOString()];
        DB::table('tender_package_audits')->insert([
            'id' => (string) Str::uuid(), 'action' => 'tender.addendum.publish', 'actor_customer_account_id' => $facts['actor_id'],
            'company_id' => $facts['company_id'], 'project_id' => $facts['project_id'], 'tender_package_id' => $facts['tender_id'],
            'metadata' => json_encode(['command_id' => $facts['command_id'], 'addendum_ref' => $record, 'number' => $facts['number'], 'supersedes_number' => $facts['supersedes_number'], 'source_clarification_id' => $facts['clarification_id'], 'source_response_ref' => ['recordType' => 'tender.clarification-response', 'recordId' => $facts['response_id'], 'businessVersion' => $facts['response_version']], 'changed_file_version_ids' => $result['changed_file_version_ids'], 'audience_company_ids' => $facts['audience_company_ids'] ?? []], JSON_THROW_ON_ERROR),
            'occurred_at' => $at, 'created_at' => $at,
        ]);
        $event = $this->event($eventId, $facts, 'tender.addendum.publish', $record, $result, $fileVersions, $at);
        $this->writeOutbox($eventId, $event, 'tender.addendum', $id, $facts['company_id'], $facts['project_id'], $at);

        return $result;
    }

    public function acknowledge(array $facts): array
    {
        $at = now();
        $id = (string) Str::uuid();
        $eventId = (string) Str::uuid();
        $record = ['record_type' => 'tender.addendum-ack', 'record_id' => $id, 'business_version' => 1];
        DB::table('tender_addendum_acknowledgements')->insert([
            'id' => $id, 'addendum_id' => $facts['addendum_id'], 'tender_package_id' => $facts['tender_id'],
            'project_id' => $facts['project_id'], 'company_id' => $facts['company_id'], 'actor_customer_account_id' => $facts['actor_id'],
            'addendum_version' => $facts['addendum_version'], 'package_business_version' => $facts['package_business_version'],
            'command_id' => $facts['command_id'], 'command_fingerprint' => $facts['fingerprint'], 'acknowledged_at' => $at,
            'created_at' => $at, 'updated_at' => $at,
        ]);
        $result = $record + ['number' => $facts['number'], 'acknowledged_at' => $at->toISOString()];
        DB::table('tender_package_audits')->insert([
            'id' => (string) Str::uuid(), 'action' => 'tender.addendum.acknowledge', 'actor_customer_account_id' => $facts['actor_id'],
            'company_id' => $facts['company_id'], 'project_id' => $facts['project_id'], 'tender_package_id' => $facts['tender_id'],
            'metadata' => json_encode(['command_id' => $facts['command_id'], 'acknowledgement_ref' => $record, 'addendum_id' => $facts['addendum_id'], 'addendum_number' => $facts['number'], 'addendum_version' => $facts['addendum_version'], 'package_business_version' => $facts['package_business_version']], JSON_THROW_ON_ERROR),
            'occurred_at' => $at, 'created_at' => $at,
        ]);
        $event = $this->event($eventId, $facts, 'tender.addendum.acknowledge', $record, $result, [], $at);
        $this->writeOutbox($eventId, $event, 'tender.addendum-ack', $id, $facts['company_id'], $facts['project_id'], $at);

        return $result;
    }

    public function publishedAddenda(string $tenderId): array
    {
        return DB::table('tender_addenda as addendum')
            ->leftJoin('tender_addenda as predecessor', 'predecessor.id', '=', 'addendum.supersedes_addendum_id')
            ->where('addendum.tender_package_id', $tenderId)->orderBy('addendum.number')
            ->get(['addendum.*', 'predecessor.number as supersedes_number'])
            ->map(static fn (object $row): array => (array) $row)->all();
    }

    public function publishedAddendaForCompany(string $tenderId, string $companyId): array
    {
        return DB::table('tender_addenda as addendum')
            ->join('tender_packages as package', function ($join): void {
                $join->on('package.id', '=', 'addendum.tender_package_id')
                    ->on('package.project_id', '=', 'addendum.project_id');
            })
            ->leftJoin('tender_addenda as predecessor', 'predecessor.id', '=', 'addendum.supersedes_addendum_id')
            ->join('tender_addendum_recipients as recipient', function ($join) use ($companyId): void {
                $join->on('recipient.addendum_id', '=', 'addendum.id')
                    ->on('recipient.tender_package_id', '=', 'addendum.tender_package_id')
                    ->on('recipient.project_id', '=', 'addendum.project_id')
                    ->where('recipient.company_id', '=', $companyId);
            })
            ->leftJoin('tender_addendum_acknowledgements as acknowledgement', function ($join) use ($companyId): void {
                $join->on('acknowledgement.addendum_id', '=', 'addendum.id')
                    ->on('acknowledgement.tender_package_id', '=', 'addendum.tender_package_id')
                    ->on('acknowledgement.project_id', '=', 'addendum.project_id')
                    ->on('acknowledgement.addendum_version', '=', 'addendum.business_version')
                    ->on('acknowledgement.package_business_version', '=', 'recipient.package_business_version')
                    ->where('acknowledgement.company_id', '=', $companyId);
            })
            ->where('addendum.tender_package_id', $tenderId)
            ->whereNotNull('recipient.package_business_version')
            ->where('recipient.package_business_version', '>', 0)
            ->orderBy('addendum.number')
            ->get(['addendum.id', 'addendum.number', 'addendum.business_version', 'addendum.issued_at', 'predecessor.number as supersedes_number', 'acknowledgement.id as acknowledgement_id'])
            ->map(function (object $row): array {
                $pins = $this->addendumFileVersions($row->id);

                return ['id' => $row->id, 'number' => (int) $row->number, 'business_version' => (int) $row->business_version,
                    'issued_at' => $row->issued_at, 'acknowledged' => $row->acknowledgement_id !== null,
                    'supersedes_number' => $row->supersedes_number === null ? null : (int) $row->supersedes_number,
                    'changed_file_version_ids' => array_column($pins, 'file_version_id')];
            })->all();
    }

    public function addendumFileVersions(string $addendumId): array
    {
        return DB::table('tender_addendum_file_versions')->where('addendum_id', $addendumId)->orderBy('file_version_id')->get()->map(static fn (object $row): array => (array) $row)->all();
    }

    /** @param array<string,mixed> $facts
     * @param  array<string,mixed>  $record
     * @param  array<string,mixed>  $result
     * @param  list<array<string,mixed>>  $fileVersions
     * @return array<string,mixed>
     */
    private function event(string $eventId, array $facts, string $transition, array $record, array $result, array $fileVersions, mixed $at): array
    {
        return ['eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2,
            'producer' => ['name' => 'tender', 'version' => '1.0.0'], 'source' => $record,
            'scope' => ['projectId' => $facts['project_id'], 'companyId' => $facts['company_id'], 'tenderId' => $facts['tender_id']],
            'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(),
            'attribution' => ['actorId' => $facts['actor_id'], 'organisationId' => $facts['company_id'], 'roleReference' => $facts['role_reference']],
            'correlationId' => (string) Str::uuid(), 'causationId' => $facts['command_id'],
            'payload' => ['kind' => 'workflow-transition', 'transition' => $transition, 'result' => $result, 'audienceCompanyIds' => $facts['audience_company_ids'] ?? [],
                'evidenceRefs' => array_map(static fn (array $file): array => ['fileVersionId' => $file['file_version_id'], 'sourceRef' => ['recordType' => $file['owning_record_type'], 'recordId' => $file['owning_record_id'], 'businessVersion' => (int) $file['owning_business_version']], 'scope' => ['projectId' => $facts['project_id'], 'tenderId' => $facts['tender_id']]], $fileVersions)],
        ];
    }

    /** @param array<string,mixed> $event */
    private function writeOutbox(string $eventId, array $event, string $aggregateType, string $aggregateId, string $companyId, string $projectId, mixed $at): void
    {
        DB::table('outbox_messages')->insert(['id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => $event['eventType'],
            'schema_version' => $event['schemaVersion'], 'aggregate_type' => $aggregateType, 'aggregate_id' => $aggregateId,
            'scope_company_id' => $companyId, 'scope_project_id' => $projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR),
            'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at]);
    }
}
