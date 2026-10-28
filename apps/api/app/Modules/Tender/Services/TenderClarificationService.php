<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Repositories\Contracts\IssuedTenderDocumentsRepository;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class TenderClarificationService
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private IssuedTenderDocumentsRepository $documents,
        private ReadIssuedTenderDocuments $issuedDocuments,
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
        $roles = $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $actor->id,
            'tender.clarification.submit',
            ScopedGrantScope::tender($context['project_id'], $tenderId),
            AppointmentRequirement::None,
            now(),
            ['contractor-estimator'],
            phase: 'Tender',
            recordState: 'published',
        ));
        if ($roles === []) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($actor, $context, $tenderId, $input): array {
            $package = DB::table('tender_packages')->where('id', $tenderId)->lockForUpdate()->first();
            $configuration = DB::table('tender_prequalification_configurations')->where('tender_package_id', $tenderId)->first();
            if ($package === null || $configuration === null || $package->state !== 'published'
                || (int) $package->record_version !== $input['expected_concurrency_version']
                || (int) $package->business_version !== $input['business_version']
                || $configuration->clarification_deadline === null
                || now()->greaterThanOrEqualTo($configuration->clarification_deadline)) {
                return ['status' => 'window-closed'];
            }
            $fingerprint = $this->fingerprint('submit', $tenderId, $actor->id, $input);
            $prior = DB::table('tender_clarifications')->where('command_id', $input['command_id'])->lockForUpdate()->first();
            if ($prior !== null) {
                return $prior->requester_customer_account_id === $actor->id && hash_equals($prior->command_fingerprint, $fingerprint)
                    ? ['status' => 'replayed', 'record' => $this->questionRecord($prior)]
                    : ['status' => 'retry-conflict'];
            }
            $now = now();
            $id = (string) Str::uuid();
            DB::table('tender_clarifications')->insert([
                'id' => $id,
                'tender_package_id' => $tenderId,
                'project_id' => $context['project_id'],
                'requester_company_id' => $actor->company_id,
                'requester_customer_account_id' => $actor->id,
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
            $this->auditAndPublish($id, $tenderId, $context['project_id'], $actor->company_id, $actor->id, 'contractor-estimator', 'tender.clarification.submit', $record, $now);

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

        return DB::transaction(function () use ($actor, $tenderId, $clarificationId, $input): array {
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
            $this->auditAndPublish($clarificationId, $tenderId, $question->project_id, $actor->company_id, $actor->id, $roles[0], 'tender.clarification.answer', $record, $now);

            return ['status' => 'answered', 'record' => $record];
        });
    }

    /** @return array<string,mixed> */
    public function read(User $user, string $tenderId, string $clarificationId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $question = DB::table('tender_clarifications')->where('id', $clarificationId)->where('tender_package_id', $tenderId)->first();
        if ($actor === null || $question === null) {
            return ['status' => 'inaccessible'];
        }
        $isRequester = $question->requester_customer_account_id === $actor->id;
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
    private function questionRecord(object $row): array
    {
        return ['ref' => ['record_type' => 'tender.clarification', 'record_id' => $row->id, 'business_version' => (int) $row->business_version], 'status' => $row->status, 'record_version' => (int) $row->record_version, 'source_file_version_id' => $row->source_file_version_id, 'asked_at' => $row->asked_at];
    }

    /** @return array<string,mixed> */
    private function responseRecord(object $row): array
    {
        return ['ref' => ['record_type' => 'tender.clarification-response', 'record_id' => $row->id, 'business_version' => (int) $row->response_version], 'disposition' => $row->disposition, 'answered_at' => $row->answered_at];
    }

    /** @param array<string,mixed> $record */
    private function auditAndPublish(string $aggregateId, string $tenderId, string $projectId, string $companyId, string $actorId, string $role, string $transition, array $record, Carbon $at): void
    {
        DB::table('tender_package_audits')->insert(['id' => (string) Str::uuid(), 'action' => $transition, 'actor_customer_account_id' => $actorId, 'company_id' => $companyId, 'project_id' => $projectId, 'tender_package_id' => $tenderId, 'metadata' => json_encode(['clarification_ref' => $record['ref'], 'status' => $record['status'] ?? $record['disposition']], JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at]);
        $eventId = (string) Str::uuid();
        $event = ['eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2, 'producer' => ['name' => 'tender', 'version' => '1.0.0'], 'source' => $record['ref'], 'scope' => ['projectId' => $projectId, 'companyId' => $companyId], 'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(), 'attribution' => ['actorId' => $actorId, 'organisationId' => $companyId, 'roleReference' => $role], 'correlationId' => (string) Str::uuid(), 'causationId' => $record['ref']['record_id'], 'payload' => ['kind' => 'workflow-transition', 'transition' => $transition, 'result' => $record, 'evidenceRefs' => []]];
        DB::table('outbox_messages')->insert(['id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => $event['eventType'], 'schema_version' => 2, 'aggregate_type' => 'tender.clarification', 'aggregate_id' => $aggregateId, 'scope_company_id' => $companyId, 'scope_project_id' => $projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at]);
    }
}
