<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Services\ProjectNotifications;
use App\Modules\Tender\Events\TenderClarificationActivity;
use App\Modules\Tender\Repositories\Contracts\IssuedTenderDocumentsRepository;
use App\Support\Json;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Throwable;

final readonly class TenderClarificationService
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private IssuedTenderDocumentsRepository $documents,
        private ReadIssuedTenderDocuments $issuedDocuments,
        private ProjectNotifications $projectNotifications,
        private ContractorTenderRoles $contractorRoles,
    ) {}

    /** @param array{command_id:string,expected_concurrency_version:int,business_version:int,source_file_version_id:string,question_text:string} $input
     * @return array<string,mixed>
     */
    public function ask(User $user, string $tenderId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! in_array('Contractor', $actor->company->company_types, true)) {
            return ['status' => 'denied'];
        }
        $issued = $this->issuedDocuments->execute($user, $tenderId);
        $context = $this->documents->contextForCompany($tenderId, $actor->company_id);
        if ($issued['status'] !== 'ready' || $context === null || $context['owner_company_id'] === $actor->company_id) {
            return ['status' => 'inaccessible'];
        }
        $source = null;
        foreach ($issued['data']['documents'] as $document) {
            if ($document['file_version_id'] === $input['source_file_version_id']) {
                $source = $document;
                break;
            }
        }
        if ($source === null) {
            return ['status' => 'inaccessible'];
        }
        $roles = $this->contractorRoles->roles($actor->id, $actor->company_id, 'tender.clarification.submit', $context['project_id'], $tenderId);
        if ($roles === []) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($user, $actor, $context, $tenderId, $input): array {
            $currentActor = $this->authority->customerAccountFor($user);
            if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id
                || ! in_array('Contractor', $currentActor->company->company_types, true)) {
                return ['status' => 'denied'];
            }

            $package = DB::table('tender_packages')->where('id', $tenderId)->lockForUpdate()->first();
            $configuration = DB::table('tender_prequalification_configurations')->where('tender_package_id', $tenderId)->first();
            if ($package === null || $configuration === null || $package->state !== 'published'
                || $package->owner_company_id === $currentActor->company_id
                || $package->project_id !== $context['project_id']
                || (int) $package->record_version !== $input['expected_concurrency_version']
                || (int) $package->business_version !== $input['business_version']
                || ($closesAt = TenderQuestionDeadline::current($tenderId)) === null
                || now()->greaterThanOrEqualTo($closesAt)) {
                return ['status' => 'window-closed'];
            }
            $currentIssued = $this->issuedDocuments->execute($user, $tenderId);
            $sourceIsCurrent = $currentIssued['status'] === 'ready'
                && in_array($input['source_file_version_id'], array_column($currentIssued['data']['documents'], 'file_version_id'), true);
            $roles = $this->contractorRoles->roles($currentActor->id, $currentActor->company_id, 'tender.clarification.submit', $package->project_id, $tenderId);
            if (! $sourceIsCurrent || $roles === []) {
                return ['status' => $roles === [] ? 'denied' : 'inaccessible'];
            }
            $fingerprint = $this->fingerprint('submit', $tenderId, $currentActor->id, $input);
            $prior = DB::table('tender_clarifications')->where('command_id', $input['command_id'])->lockForUpdate()->first();
            if ($prior !== null) {
                return $prior->requester_customer_account_id === $currentActor->id && hash_equals($prior->command_fingerprint, $fingerprint)
                    && $this->questionSubmissionReplayIsIntact($prior, $tenderId, $package->project_id, $currentActor->company_id, $currentActor->id, $input, $roles)
                    ? ['status' => 'replayed', 'record' => $this->questionSubmissionReceipt($prior)]
                    : ['status' => 'retry-conflict'];
            }
            $now = now();
            $id = (string) Str::uuid();
            DB::table('tender_clarifications')->insert([
                'id' => $id,
                'tender_package_id' => $tenderId,
                'project_id' => $context['project_id'],
                'requester_company_id' => $currentActor->company_id,
                'requester_customer_account_id' => $currentActor->id,
                'source_file_version_id' => $input['source_file_version_id'],
                'question_text' => $input['question_text'],
                'status' => 'submitted',
                'business_version' => 1,
                'record_version' => 1,
                'command_id' => $input['command_id'],
                'command_fingerprint' => $fingerprint,
                'asked_at' => $now,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
            $record = ['ref' => ['record_type' => 'tender.clarification', 'record_id' => $id, 'business_version' => 1], 'status' => 'submitted', 'record_version' => 1, 'source_file_version_id' => $input['source_file_version_id'], 'asked_at' => $now->toISOString()];
            $this->auditAndPublish($id, $tenderId, $context['project_id'], $currentActor->company_id, $currentActor->id, $roles[0], 'tender.clarification.submit', $record, $now);
            DB::afterCommit(fn () => $this->announce($tenderId, [$currentActor->id, TenderClarificationActivity::ANSWERERS]));

            return ['status' => 'submitted', 'record' => $record];
        });
    }

    /** @param array{command_id:string,expected_concurrency_version:int,business_version:int,question_version:int,status:string,answer_text:string,reason?:string|null} $input
     * @return array<string,mixed>
     */
    public function answer(User $user, string $tenderId, string $clarificationId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! in_array('Consultant', $actor->company->company_types, true)) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($user, $actor, $tenderId, $clarificationId, $input): array {
            $currentActor = $this->authority->customerAccountFor($user);
            if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id
                || ! in_array('Consultant', $currentActor->company->company_types, true)) {
                return ['status' => 'denied'];
            }
            $actor = $currentActor;

            $question = DB::table('tender_clarifications')->where('id', $clarificationId)->where('tender_package_id', $tenderId)->lockForUpdate()->first();
            if ($question === null) {
                return ['status' => 'inaccessible'];
            }
            $roles = $this->access->authorizedRoleIds(new ScopedAccessRequest(
                $actor->id,
                'tender.clarification.answer',
                ScopedGrantScope::tender($question->project_id, $tenderId),
                AppointmentRequirement::Design,
                now(),
                ['design-project-director'],
                phase: 'Tender',
                recordState: 'published',
            ));
            if ($roles === []) {
                return ['status' => 'denied'];
            }
            $fingerprint = $this->fingerprint('answer', $clarificationId, $actor->id, $input);
            $prior = DB::table('tender_clarification_responses')->where('command_id', $input['command_id'])->lockForUpdate()->first();
            if ($prior !== null) {
                return $prior->author_customer_account_id === $actor->id && hash_equals($prior->command_fingerprint, $fingerprint)
                    && $this->clarificationAnswerReplayIsIntact($prior, $question, $tenderId, $actor->company_id, $actor->id, $input, $roles)
                    ? ['status' => 'replayed', 'record' => $this->responseRecord($prior)]
                    : ['status' => 'retry-conflict'];
            }
            if ((int) $question->record_version !== $input['expected_concurrency_version']
                || (int) $question->business_version !== $input['business_version']
                || (int) $question->business_version !== $input['question_version'] || $question->status !== 'submitted') {
                return ['status' => 'stale'];
            }
            $disposition = match ($input['status']) {
                'OutOfScope' => 'out_of_scope',
                'ScopeChangePending' => 'scope_change_pending',
                default => 'answered',
            };
            if ($disposition === 'out_of_scope' && trim($input['reason'] ?? '') === '') {
                return ['status' => 'invalid'];
            }
            $now = now();
            $responseVersion = (int) DB::table('tender_clarification_responses')->where('clarification_id', $clarificationId)->max('response_version') + 1;
            $id = (string) Str::uuid();
            DB::table('tender_clarification_responses')->insert([
                'id' => $id,
                'clarification_id' => $clarificationId,
                'response_version' => $responseVersion,
                'author_customer_account_id' => $actor->id,
                'author_role_reference' => $roles[0],
                'disposition' => $disposition,
                'answer_text' => $input['answer_text'],
                'reason' => $input['reason'] ?? null,
                'command_id' => $input['command_id'],
                'command_fingerprint' => $fingerprint,
                'answered_at' => $now,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
            $status = $disposition;
            DB::table('tender_clarifications')->where('id', $clarificationId)->update(['status' => $status, 'record_version' => (int) $question->record_version + 1, 'business_version' => (int) $question->business_version + 1, 'updated_at' => $now]);
            $record = ['ref' => ['record_type' => 'tender.clarification-response', 'record_id' => $id, 'business_version' => $responseVersion], 'clarification_id' => $clarificationId, 'disposition' => $disposition, 'answered_at' => $now->toISOString()];
            $eventId = $this->auditAndPublish($clarificationId, $tenderId, $question->project_id, $actor->company_id, $actor->id, $roles[0], 'tender.clarification.answer', $record, $now);
            if ($disposition !== 'scope_change_pending') {
                $this->projectNotifications->recordIfCurrent(
                    $eventId,
                    $question->project_id,
                    $question->requester_customer_account_id,
                    TenderClarificationAnswerNoticeResolver::SOURCE_TYPE,
                    $id,
                    $responseVersion,
                );
            }

            DB::afterCommit(fn () => $this->announce($tenderId, [(string) $question->requester_customer_account_id, TenderClarificationActivity::ANSWERERS]));

            return ['status' => 'answered', 'record' => $record];
        });
    }

    /**
     * Tells open documents pages to fetch now. Best effort, like the team chat: if the instant connection is down the
     * question is still saved and the pages still find it on their regular check.
     *
     * @param  list<string>  $audiences
     */
    private function announce(string $tenderId, array $audiences): void
    {
        foreach ($audiences as $audience) {
            try {
                broadcast(new TenderClarificationActivity($tenderId, $audience));
            } catch (Throwable $exception) {
                Log::warning('Tender question instant update not sent.', ['tender_id' => $tenderId, 'error' => $exception->getMessage()]);
            }
        }
    }

    /** @return array<string,mixed> */
    public function read(User $user, string $tenderId, string $clarificationId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $question = DB::table('tender_clarifications')->where('id', $clarificationId)->where('tender_package_id', $tenderId)->first();
        if ($actor === null || $question === null) {
            return ['status' => 'inaccessible'];
        }
        $package = DB::table('tender_packages')->where('id', $tenderId)->first(['id', 'project_id', 'state']);
        $requesterScopeIsCurrent = $package !== null
            && $package->state === 'published'
            && $package->project_id === $question->project_id
            && $question->requester_company_id === $actor->company_id
            && $question->requester_customer_account_id === $actor->id
            && in_array('Contractor', $actor->company->company_types, true)
            && DB::table('tender_registrations')
                ->where('tender_package_id', $tenderId)
                ->where('project_id', $package->project_id)
                ->where('company_id', $actor->company_id)
                ->where('representative_customer_account_id', $actor->id)
                ->where('state', 'registered')
                ->exists()
            && $this->contractorRoles->roles($actor->id, $actor->company_id, 'tender.clarification.submit', $package->project_id, $tenderId) !== [];
        $isRequester = $requesterScopeIsCurrent;
        $isProjectDirector = in_array('Consultant', $actor->company->company_types, true)
            && $this->access->authorizedRoleIds(new ScopedAccessRequest(
                $actor->id,
                'tender.clarification.answer',
                ScopedGrantScope::tender($question->project_id, $tenderId),
                AppointmentRequirement::Design,
                now(),
                ['design-project-director'],
                phase: 'Tender',
                recordState: 'published',
            )) !== [];
        if (! $isRequester && ! $isProjectDirector) {
            return ['status' => 'inaccessible'];
        }
        $response = DB::table('tender_clarification_responses')->where('clarification_id', $clarificationId)->orderByDesc('response_version')->first();
        if ($isRequester && $response?->disposition === 'scope_change_pending'
            && ! DB::table('tender_addenda')
                ->where('tender_package_id', $tenderId)
                ->where('source_clarification_id', $clarificationId)
                ->where('source_response_id', $response->id)
                ->where('source_response_version', $response->response_version)
                ->exists()) {
            $response = null;
        }

        return ['status' => 'ready', 'data' => [
            'id' => $question->id,
            'source_file_version_id' => $question->source_file_version_id,
            'question_text' => $question->question_text,
            'status' => $question->status,
            'business_version' => (int) $question->business_version,
            'record_version' => (int) $question->record_version,
            'asked_at' => $question->asked_at,
            'response' => $response === null ? null : [
                'version' => (int) $response->response_version,
                'status' => $response->disposition,
                'answer_text' => $response->answer_text,
                'reason' => $response->reason,
                'answered_at' => $response->answered_at,
            ],
        ]];
    }

    /** @param array<string,mixed> $input */
    private function fingerprint(string $operation, string $aggregateId, string $actorId, array $input): string
    {
        return hash('sha256', json_encode(['operation' => $operation, 'aggregate_id' => $aggregateId, 'actor_id' => $actorId, 'input' => $input], JSON_THROW_ON_ERROR));
    }

    /** @return array<string,mixed> */
    private function responseRecord(object $row): array
    {
        return ['ref' => ['record_type' => 'tender.clarification-response', 'record_id' => $row->id, 'business_version' => (int) $row->response_version], 'disposition' => $row->disposition, 'answered_at' => Carbon::parse($row->answered_at)->toISOString()];
    }

    /** @param array<string,mixed> $input
     * @param  list<string>  $roles
     */
    private function questionSubmissionReplayIsIntact(object $prior, string $tenderId, string $projectId, string $companyId, string $actorId, array $input, array $roles): bool
    {
        if ($prior->tender_package_id !== $tenderId || $prior->project_id !== $projectId
            || $prior->requester_company_id !== $companyId || $prior->requester_customer_account_id !== $actorId
            || $prior->source_file_version_id !== $input['source_file_version_id']
            || $prior->question_text !== $input['question_text'] || $prior->command_id !== $input['command_id']) {
            return false;
        }

        $ref = ['record_type' => 'tender.clarification', 'record_id' => $prior->id, 'business_version' => 1];
        try {
            $receipt = $this->questionSubmissionReceipt($prior);
            $audits = DB::table('tender_package_audits')->where('action', 'tender.clarification.submit')
                ->where('tender_package_id', $tenderId)->where('project_id', $projectId)
                ->where('company_id', $companyId)->where('actor_customer_account_id', $actorId)->get();
            $matchingAudits = $audits->filter(function (object $audit) use ($ref, $prior, $tenderId, $projectId, $companyId, $actorId): bool {
                $metadata = json_decode((string) $audit->metadata, true, flags: JSON_THROW_ON_ERROR);

                return is_array($metadata) && Json::sameValue($metadata['clarification_ref'] ?? null, $ref)
                    && ($metadata['status'] ?? null) === 'submitted'
                    && $audit->tender_package_id === $tenderId && $audit->project_id === $projectId
                    && $audit->company_id === $companyId && $audit->actor_customer_account_id === $actorId
                    && $this->sameTimestampAtDatabasePrecision($audit->occurred_at, $prior->asked_at);
            });
            if ($matchingAudits->count() !== 1) {
                return false;
            }

            $events = DB::table('outbox_messages')->where('aggregate_type', 'tender.clarification')
                ->where('aggregate_id', $prior->id)->get();
            $matchingEvents = $events->filter(function (object $row) use ($ref, $receipt, $prior, $projectId, $companyId, $actorId, $roles): bool {
                $event = json_decode((string) $row->payload, true, flags: JSON_THROW_ON_ERROR);
                if (! is_array($event) || ! is_array($event['payload'] ?? null)
                    || ! is_array($event['scope'] ?? null) || ! is_array($event['attribution'] ?? null)
                    || ! is_array($event['producer'] ?? null)) {
                    return false;
                }
                $payload = $event['payload'];

                return $row->event_type === 'workflow.transition.committed' && (int) $row->schema_version === 2
                    && $row->scope_company_id === $companyId && $row->scope_project_id === $projectId
                    && ($event['eventId'] ?? null) === $row->event_id
                    && ($event['eventType'] ?? null) === 'workflow.transition.committed'
                    && (int) ($event['schemaVersion'] ?? 0) === 2
                    && Json::sameValue($event['source'] ?? null, $ref)
                    && Json::sameValue($event['scope'], ['projectId' => $projectId, 'companyId' => $companyId])
                    && ($event['attribution']['actorId'] ?? null) === $actorId
                    && ($event['attribution']['organisationId'] ?? null) === $companyId
                    && in_array($event['attribution']['roleReference'] ?? null, $roles, true)
                    && ($event['causationId'] ?? null) === $prior->id
                    && ($event['producer']['name'] ?? null) === 'tender'
                    && ($event['producer']['version'] ?? null) === '1.0.0'
                    && is_string($event['correlationId'] ?? null)
                    && is_string($event['occurredAt'] ?? null) && is_string($event['recordedAt'] ?? null)
                    && $this->sameTimestampAtDatabasePrecision($event['occurredAt'], $prior->asked_at)
                    && $this->sameTimestampAtDatabasePrecision($event['recordedAt'], $prior->asked_at)
                    && $this->sameTimestampAtDatabasePrecision($row->occurred_at, $prior->asked_at)
                    && ($payload['kind'] ?? null) === 'workflow-transition'
                    && ($payload['transition'] ?? null) === 'tender.clarification.submit'
                    && $this->sameRecordAtDatabasePrecision($payload['result'] ?? null, $receipt, 'asked_at') && ($payload['evidenceRefs'] ?? null) === [];
            });

            return $matchingEvents->count() === 1;
        } catch (\JsonException|\InvalidArgumentException) {
            return false;
        }
    }

    /** @param array<string,mixed> $input
     * @param  list<string>  $roles
     */
    private function clarificationAnswerReplayIsIntact(object $prior, object $question, string $tenderId, string $companyId, string $actorId, array $input, array $roles): bool
    {
        $disposition = match ($input['status']) {
            'OutOfScope' => 'out_of_scope',
            'ScopeChangePending' => 'scope_change_pending',
            default => 'answered',
        };
        if ($prior->clarification_id !== $question->id || $prior->author_customer_account_id !== $actorId
            || $prior->command_id !== $input['command_id'] || $prior->disposition !== $disposition
            || $prior->answer_text !== $input['answer_text'] || $prior->reason !== ($input['reason'] ?? null)) {
            return false;
        }

        try {
            $record = [
                'ref' => ['record_type' => 'tender.clarification-response', 'record_id' => $prior->id, 'business_version' => (int) $prior->response_version],
                'clarification_id' => $question->id,
                'disposition' => $disposition,
                'answered_at' => Carbon::parse($prior->answered_at)->toISOString(),
            ];
            $ref = $record['ref'];
            $audits = DB::table('tender_package_audits')->where('action', 'tender.clarification.answer')
                ->where('tender_package_id', $tenderId)->where('project_id', $question->project_id)
                ->where('company_id', $companyId)->where('actor_customer_account_id', $actorId)->get();
            $matchingAudits = $audits->filter(function (object $audit) use ($ref, $disposition, $prior, $tenderId, $question, $companyId, $actorId): bool {
                $metadata = json_decode((string) $audit->metadata, true, flags: JSON_THROW_ON_ERROR);

                return is_array($metadata) && Json::sameValue($metadata['clarification_ref'] ?? null, $ref)
                    && ($metadata['status'] ?? null) === $disposition
                    && $audit->tender_package_id === $tenderId && $audit->project_id === $question->project_id
                    && $audit->company_id === $companyId && $audit->actor_customer_account_id === $actorId
                    && $this->sameTimestampAtDatabasePrecision($audit->occurred_at, $prior->answered_at);
            });
            if ($matchingAudits->count() !== 1) {
                return false;
            }

            $events = DB::table('outbox_messages')->where('aggregate_type', 'tender.clarification')
                ->where('aggregate_id', $question->id)->get();
            $matchingEvents = $events->filter(function (object $row) use ($ref, $record, $prior, $question, $companyId, $actorId, $roles, $disposition): bool {
                $event = json_decode((string) $row->payload, true, flags: JSON_THROW_ON_ERROR);
                if (! is_array($event) || ! is_array($event['payload'] ?? null)
                    || ! is_array($event['scope'] ?? null) || ! is_array($event['attribution'] ?? null)
                    || ! is_array($event['producer'] ?? null)) {
                    return false;
                }
                $payload = $event['payload'];

                return $row->event_type === 'workflow.transition.committed' && (int) $row->schema_version === 2
                    && $row->scope_company_id === $companyId && $row->scope_project_id === $question->project_id
                    && ($event['eventId'] ?? null) === $row->event_id
                    && ($event['eventType'] ?? null) === 'workflow.transition.committed'
                    && (int) ($event['schemaVersion'] ?? 0) === 2
                    && Json::sameValue($event['source'] ?? null, $ref)
                    && Json::sameValue($event['scope'], ['projectId' => $question->project_id, 'companyId' => $companyId])
                    && ($event['attribution']['actorId'] ?? null) === $actorId
                    && ($event['attribution']['organisationId'] ?? null) === $companyId
                    && in_array($event['attribution']['roleReference'] ?? null, $roles, true)
                    && ($event['causationId'] ?? null) === $prior->id
                    && ($event['producer']['name'] ?? null) === 'tender'
                    && ($event['producer']['version'] ?? null) === '1.0.0'
                    && is_string($event['correlationId'] ?? null)
                    && is_string($event['occurredAt'] ?? null) && is_string($event['recordedAt'] ?? null)
                    && $this->sameTimestampAtDatabasePrecision($event['occurredAt'], $prior->answered_at)
                    && $this->sameTimestampAtDatabasePrecision($event['recordedAt'], $prior->answered_at)
                    && $this->sameTimestampAtDatabasePrecision($row->occurred_at, $prior->answered_at)
                    && ($payload['kind'] ?? null) === 'workflow-transition'
                    && ($payload['transition'] ?? null) === 'tender.clarification.answer'
                    && $this->sameRecordAtDatabasePrecision($payload['result'] ?? null, $record, 'answered_at') && $disposition === $record['disposition']
                    && ($payload['evidenceRefs'] ?? null) === [];
            });

            return $matchingEvents->count() === 1;
        } catch (\JsonException|\InvalidArgumentException) {
            return false;
        }
    }

    /** @return array<string,mixed> */
    private function questionSubmissionReceipt(object $row): array
    {
        return ['ref' => ['record_type' => 'tender.clarification', 'record_id' => $row->id, 'business_version' => 1],
            'status' => 'submitted', 'record_version' => 1, 'source_file_version_id' => $row->source_file_version_id,
            'asked_at' => Carbon::parse($row->asked_at)->toISOString()];
    }

    /**
     * The saved event keeps fractions of a second that the timestamp column drops, so the time is compared separately.
     *
     * @param  array<string,mixed>  $record
     */
    private function sameRecordAtDatabasePrecision(mixed $saved, array $record, string $timeField): bool
    {
        return is_array($saved) && is_string($saved[$timeField] ?? null)
            && $this->sameTimestampAtDatabasePrecision($saved[$timeField], $record[$timeField])
            && Json::sameValue([...$saved, $timeField => $record[$timeField]], $record);
    }

    private function sameTimestampAtDatabasePrecision(string $left, string $right): bool
    {
        return Carbon::parse($left)->getTimestamp() === Carbon::parse($right)->getTimestamp();
    }

    /** @param array<string,mixed> $record */
    private function auditAndPublish(string $aggregateId, string $tenderId, string $projectId, string $companyId, string $actorId, string $role, string $transition, array $record, Carbon $at): string
    {
        DB::table('tender_package_audits')->insert(['id' => (string) Str::uuid(), 'action' => $transition, 'actor_customer_account_id' => $actorId, 'company_id' => $companyId, 'project_id' => $projectId, 'tender_package_id' => $tenderId, 'metadata' => json_encode(['clarification_ref' => $record['ref'], 'status' => $record['status'] ?? $record['disposition']], JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at]);
        $eventId = (string) Str::uuid();
        $event = ['eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2, 'producer' => ['name' => 'tender', 'version' => '1.0.0'], 'source' => $record['ref'], 'scope' => ['projectId' => $projectId, 'companyId' => $companyId], 'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(), 'attribution' => ['actorId' => $actorId, 'organisationId' => $companyId, 'roleReference' => $role], 'correlationId' => (string) Str::uuid(), 'causationId' => $record['ref']['record_id'], 'payload' => ['kind' => 'workflow-transition', 'transition' => $transition, 'result' => $record, 'evidenceRefs' => []]];
        DB::table('outbox_messages')->insert(['id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => $event['eventType'], 'schema_version' => 2, 'aggregate_type' => 'tender.clarification', 'aggregate_id' => $aggregateId, 'scope_company_id' => $companyId, 'scope_project_id' => $projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at]);

        return $eventId;
    }
}
