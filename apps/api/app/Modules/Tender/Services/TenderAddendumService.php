<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Services\ProjectNotifications;
use App\Modules\Projects\Repositories\Contracts\ProjectDocumentRepository;
use App\Modules\Tender\Contracts\IssuedTenderDocumentsReader;
use App\Modules\Tender\Repositories\Contracts\IssuedTenderDocumentsRepository;
use App\Modules\Tender\Repositories\Contracts\TenderAddendumRepository;
use App\Support\Json;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

final readonly class TenderAddendumService
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private IssuedTenderDocumentsRepository $documents,
        private TenderAddendumRepository $addenda,
        private ProjectDocumentRepository $projectDocuments,
        private IssuedTenderDocumentsReader $issuedDocuments,
        private ProjectNotifications $projectNotifications,
    ) {}

    /** @param array{command_id:string,expected_concurrency_version:int,business_version:int,source_clarification_id:string,source_response_version:int,affected_file_version_ids:list<string>,supersedes_number?:int|null} $input
     * @return array<string,mixed>
     */
    public function publish(User $user, string $tenderId, array $input): array
    {
        $input['supersedes_number'] = $input['supersedes_number'] ?? null;
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! OwnerTenderCompanyType::accepts($actor->company->company_types)) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($user, $actor, $tenderId, $input): array {
            $currentActor = $this->authority->customerAccountFor($user);
            if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id
                || ! OwnerTenderCompanyType::accepts($currentActor->company->company_types)) {
                return ['status' => 'denied'];
            }
            $actor = $currentActor;

            $package = $this->addenda->packageForUpdate($tenderId);
            if ($package === null || $package['state'] !== 'published' || $package['owner_company_id'] !== $actor->company_id) {
                return ['status' => 'inaccessible'];
            }
            $roles = $this->authorizedRoles($actor->id, $package['project_id'], $tenderId, 'tender.addendum.publish', ['owner-procurement-manager']);
            if ($roles === []) {
                return ['status' => 'denied'];
            }
            $fingerprint = $this->fingerprint('publish', $tenderId, $actor->id, $input);
            $prior = $this->addenda->addendumByCommandForUpdate($input['command_id']);
            if ($prior !== null) {
                if ($prior['issued_by_customer_account_id'] !== $actor->id || ! hash_equals($prior['command_fingerprint'], $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }

                return $this->publicationReplayIsIntact($prior, $package, $actor->company_id, $actor->id, $tenderId, $input, $roles)
                    ? ['status' => 'replayed', 'record' => $this->addendumRecord($prior)]
                    : ['status' => 'retry-conflict'];
            }
            if ((int) $package['record_version'] !== $input['expected_concurrency_version']
                || (int) $package['business_version'] !== $input['business_version']) {
                return ['status' => 'stale'];
            }
            $deadline = $this->addenda->bidDeadline($tenderId);
            if ($deadline === null || now()->greaterThanOrEqualTo($deadline)) {
                return ['status' => 'window-closed'];
            }
            $predecessor = null;
            if ($input['supersedes_number'] !== null) {
                $predecessor = $this->addenda->addendumForNumberForUpdate($tenderId, (int) $input['supersedes_number']);
                if ($predecessor === null || $this->addenda->addendumIsSuperseded($predecessor['id'])) {
                    return ['status' => 'predecessor-invalid'];
                }
            }
            $clarification = $this->addenda->clarificationForUpdate($input['source_clarification_id'], $tenderId);
            $response = $this->addenda->responseForUpdate($input['source_clarification_id'], $input['source_response_version']);
            if ($clarification === null || $response === null || $clarification['status'] !== 'scope_change_pending'
                || $response['disposition'] !== 'scope_change_pending'
                || (int) $response['response_version'] !== (int) DB::table('tender_clarification_responses')->where('clarification_id', $input['source_clarification_id'])->max('response_version')
                || $this->addenda->responseAlreadyIssued($input['source_clarification_id'], $input['source_response_version'])) {
                return ['status' => 'source-not-publishable'];
            }
            $fileIds = array_values(array_unique($input['affected_file_version_ids']));
            if ($fileIds === [] || count($fileIds) !== count($input['affected_file_version_ids'])) {
                return ['status' => 'documents-invalid'];
            }
            $fileVersions = $this->projectDocuments->currentTenderSourcesForUpdate($package['project_id'], $fileIds);
            $previouslyIssued = array_fill_keys(array_column($this->documents->issuedVersions($tenderId), 'file_version_id'), true);
            foreach ($this->addenda->publishedAddenda($tenderId) as $priorAddendum) {
                foreach ($this->addenda->addendumFileVersions($priorAddendum['id']) as $pin) {
                    $previouslyIssued[$pin['file_version_id']] = true;
                }
            }
            if (count($fileVersions) !== count($fileIds)) {
                return ['status' => 'documents-invalid'];
            }
            foreach ($fileVersions as $fileId => $fileVersion) {
                if (isset($previouslyIssued[$fileId])) {
                    return ['status' => 'documents-invalid'];
                }
            }
            $number = $this->addenda->nextNumberForUpdate($tenderId);
            $audienceCompanyIds = DB::table('tender_registrations')->where('tender_package_id', $tenderId)
                ->where('state', 'registered')->orderBy('company_id')->pluck('company_id')->all();

            $record = $this->addenda->issue([
                'command_id' => $input['command_id'], 'fingerprint' => $fingerprint, 'tender_id' => $tenderId,
                'project_id' => $package['project_id'], 'company_id' => $actor->company_id, 'actor_id' => $actor->id,
                'role_reference' => $roles[0], 'number' => $number, 'package_business_version' => (int) $package['business_version'],
                'clarification_id' => $input['source_clarification_id'], 'response_id' => $response['id'],
                'response_version' => (int) $response['response_version'],
                'supersedes_addendum_id' => $predecessor['id'] ?? null,
                'supersedes_number' => $predecessor === null ? null : (int) $predecessor['number'],
                'audience_company_ids' => $audienceCompanyIds,
            ], array_values($fileVersions));
            $eventId = DB::table('outbox_messages')->where('aggregate_type', 'tender.addendum')
                ->where('aggregate_id', $record['record_id'])->value('event_id');
            if (! is_string($eventId)) {
                throw new \DomainException('Tender addendum publication event is missing.');
            }
            $recipients = DB::table('tender_addendum_recipients as recipient')
                ->join('tender_registrations as registration', function ($join): void {
                    $join->on('registration.tender_package_id', '=', 'recipient.tender_package_id')
                        ->on('registration.project_id', '=', 'recipient.project_id')
                        ->on('registration.company_id', '=', 'recipient.company_id');
                })
                ->where('recipient.addendum_id', $record['record_id'])
                ->where('registration.state', 'registered')
                ->whereNotNull('registration.representative_customer_account_id')
                ->distinct()->pluck('registration.representative_customer_account_id');
            foreach ($recipients as $recipientAccountId) {
                $this->projectNotifications->recordIfCurrent(
                    $eventId, $package['project_id'], (string) $recipientAccountId,
                    TenderAddendumIssueNoticeResolver::SOURCE_TYPE, $record['record_id'], 1,
                );
            }

            return ['status' => 'published', 'record' => $record];
        });
    }

    /** @param array{command_id:string,expected_concurrency_version:int,business_version:int,addendum_version:int} $input
     * @return array<string,mixed>
     */
    public function acknowledge(User $user, string $tenderId, int $number, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! in_array('Contractor', $actor->company->company_types, true)) {
            return ['status' => 'denied'];
        }
        $issued = $this->issuedDocuments->execute($user, $tenderId);
        if ($issued['status'] !== 'ready') {
            return ['status' => 'inaccessible'];
        }

        return DB::transaction(function () use ($actor, $user, $tenderId, $number, $input): array {
            $currentActor = $this->authority->customerAccountFor($user);
            if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id
                || ! in_array('Contractor', $currentActor->company->company_types, true)) {
                return ['status' => 'denied'];
            }
            $actor = $currentActor;

            $package = $this->addenda->packageForUpdate($tenderId);
            $context = $this->documents->contextForCompany($tenderId, $actor->company_id);
            if ($package === null || $context === null || $context['registration_state'] !== 'registered'
                || $context['owner_company_id'] === $actor->company_id) {
                return ['status' => 'inaccessible'];
            }
            if ($this->issuedDocuments->execute($user, $tenderId)['status'] !== 'ready') {
                return ['status' => 'inaccessible'];
            }
            $roles = $this->authorizedRoles($actor->id, $package['project_id'], $tenderId, 'tender.addendum.acknowledge', ['contractor-estimator']);
            if ($roles === []) {
                return ['status' => 'denied'];
            }
            $addendum = $this->addenda->addendumForRecipientNumberForUpdate($tenderId, $number, $actor->company_id);
            if ($addendum === null) {
                return ['status' => 'inaccessible'];
            }
            $fingerprint = $this->fingerprint('acknowledge', $tenderId, $actor->id, $input + ['number' => $number]);
            $prior = $this->addenda->acknowledgementByCommandForUpdate($input['command_id']);
            if ($prior !== null) {
                if ($prior['actor_customer_account_id'] !== $actor->id || ! hash_equals($prior['command_fingerprint'], $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }

                return $this->acknowledgementReplayIsIntact($prior, $package, $addendum, $actor->company_id, $actor->id, $tenderId, $number, $input, $roles)
                    ? ['status' => 'replayed', 'record' => $this->ackRecord($prior)]
                    : ['status' => 'retry-conflict'];
            }
            if ((int) $package['record_version'] !== $input['expected_concurrency_version']
                || (int) $addendum['business_version'] !== $input['addendum_version']
                || (int) $addendum['recipient_package_business_version'] !== $input['business_version']) {
                return ['status' => 'stale'];
            }
            $deadline = $this->addenda->bidDeadline($tenderId);
            if ($deadline === null || now()->greaterThanOrEqualTo($deadline)) {
                return ['status' => 'window-closed'];
            }
            $existingAcknowledgement = $this->addenda->acknowledgementForCompany($addendum['id'], $actor->company_id);
            if ($existingAcknowledgement !== null) {
                $matchesCurrentVersions = $existingAcknowledgement['tender_package_id'] === $tenderId
                    && $existingAcknowledgement['project_id'] === $package['project_id']
                    && (int) $existingAcknowledgement['addendum_version'] === (int) $addendum['business_version']
                    && (int) $existingAcknowledgement['package_business_version'] === (int) $addendum['recipient_package_business_version'];

                return $matchesCurrentVersions ? ['status' => 'already-acknowledged'] : ['status' => 'retry-conflict'];
            }

            return ['status' => 'acknowledged', 'record' => $this->addenda->acknowledge([
                'command_id' => $input['command_id'], 'fingerprint' => $fingerprint, 'tender_id' => $tenderId,
                'project_id' => $package['project_id'], 'company_id' => $actor->company_id, 'actor_id' => $actor->id,
                'role_reference' => $roles[0], 'addendum_id' => $addendum['id'], 'number' => $number,
                'addendum_version' => (int) $addendum['business_version'], 'package_business_version' => (int) $addendum['recipient_package_business_version'],
            ])];
        });
    }

    /** @param list<string> $roles
     * @return list<string>
     */
    private function authorizedRoles(string $accountId, string $projectId, string $tenderId, string $permission, array $roles): array
    {
        return $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $accountId, $permission, ScopedGrantScope::tender($projectId, $tenderId), AppointmentRequirement::None,
            now(), $roles, phase: 'Tender', recordState: 'published',
        ));
    }

    /** @param array<string,mixed> $input */
    private function fingerprint(string $operation, string $tenderId, string $actorId, array $input): string
    {
        return hash('sha256', json_encode(['operation' => $operation, 'tender_id' => $tenderId, 'actor_id' => $actorId, 'input' => $input], JSON_THROW_ON_ERROR));
    }

    /** @param array<string,mixed> $prior
     * @param  array<string,mixed>  $package
     * @param  array<string,mixed>  $input
     * @param  list<string>  $roles
     */
    private function publicationReplayIsIntact(array $prior, array $package, string $companyId, string $actorId, string $tenderId, array $input, array $roles): bool
    {
        $supersedesNumber = $input['supersedes_number'] === null ? null : (int) $input['supersedes_number'];
        if ($prior['tender_package_id'] !== $tenderId || $prior['project_id'] !== $package['project_id']
            || $prior['owner_company_id'] !== $companyId || $prior['issued_by_customer_account_id'] !== $actorId
            || $prior['source_clarification_id'] !== $input['source_clarification_id']
            || (int) $prior['source_response_version'] !== $input['source_response_version']
            || (int) $prior['business_version'] !== 1
            || ($prior['supersedes_number'] === null ? null : (int) $prior['supersedes_number']) !== $supersedesNumber) {
            return false;
        }

        try {
            $sourceResponse = DB::table('tender_clarification_responses')
                ->where('id', $prior['source_response_id'])
                ->where('clarification_id', $prior['source_clarification_id'])
                ->where('response_version', $prior['source_response_version'])
                ->first();
            if ($sourceResponse === null) {
                return false;
            }

            if ($supersedesNumber === null) {
                if ($prior['supersedes_addendum_id'] !== null) {
                    return false;
                }
            } else {
                $superseded = $this->addenda->addendumForNumberForUpdate($tenderId, $supersedesNumber);
                if ($superseded === null || $prior['supersedes_addendum_id'] !== $superseded['id']) {
                    return false;
                }
            }

            $filePins = $this->addenda->addendumFileVersions($prior['id']);
            $fileIds = array_column($filePins, 'file_version_id');
            $requestedFileIds = $input['affected_file_version_ids'];
            if (count(array_filter($fileIds, 'is_string')) !== count($fileIds)
                || count(array_filter($requestedFileIds, 'is_string')) !== count($requestedFileIds)) {
                return false;
            }
            sort($fileIds, SORT_STRING);
            sort($requestedFileIds, SORT_STRING);
            if ($fileIds === [] || count($fileIds) !== count(array_unique($fileIds)) || $fileIds !== $requestedFileIds) {
                return false;
            }

            $recipientRows = DB::table('tender_addendum_recipients')->where('addendum_id', $prior['id'])
                ->orderBy('company_id')->get();
            foreach ($recipientRows as $recipient) {
                if ($recipient->tender_package_id !== $tenderId || $recipient->project_id !== $package['project_id']
                    || ! is_string($recipient->company_id) || ! is_numeric($recipient->package_business_version)
                    || (int) $recipient->package_business_version !== $input['business_version']) {
                    return false;
                }
            }
            $audienceCompanyIds = $recipientRows->pluck('company_id')->all();
            if (count($audienceCompanyIds) !== count(array_unique($audienceCompanyIds))) {
                return false;
            }

            $recordRef = ['record_type' => 'tender.addendum', 'record_id' => $prior['id'], 'business_version' => 1];
            $sourceResponseRef = ['recordType' => 'tender.clarification-response', 'recordId' => $prior['source_response_id'], 'businessVersion' => (int) $prior['source_response_version']];
            $audits = DB::table('tender_package_audits')
                ->where('action', 'tender.addendum.publish')->where('tender_package_id', $tenderId)
                ->where('project_id', $package['project_id'])->where('company_id', $companyId)
                ->where('actor_customer_account_id', $actorId)->get();
            $matchingAudits = $audits->filter(function (object $audit) use ($prior, $recordRef, $sourceResponseRef, $supersedesNumber, $fileIds, $audienceCompanyIds, $companyId, $actorId, $input): bool {
                $metadata = json_decode((string) $audit->metadata, true, flags: JSON_THROW_ON_ERROR);
                if (! is_array($metadata)) {
                    return false;
                }
                $metadataFileIds = $metadata['changed_file_version_ids'] ?? null;
                $metadataAudience = $metadata['audience_company_ids'] ?? null;
                if (! is_array($metadataFileIds) || ! array_is_list($metadataFileIds)
                    || ! is_array($metadataAudience) || ! array_is_list($metadataAudience)
                    || count(array_filter($metadataFileIds, 'is_string')) !== count($metadataFileIds)
                    || count(array_filter($metadataAudience, 'is_string')) !== count($metadataAudience)) {
                    return false;
                }
                sort($metadataFileIds, SORT_STRING);
                sort($metadataAudience, SORT_STRING);

                return ($metadata['command_id'] ?? null) === $input['command_id']
                    && Json::sameValue($metadata['addendum_ref'] ?? null, $recordRef)
                    && ($metadata['number'] ?? null) === (int) $prior['number']
                    && ($metadata['supersedes_number'] ?? null) === $supersedesNumber
                    && ($metadata['source_clarification_id'] ?? null) === $prior['source_clarification_id']
                    && Json::sameValue($metadata['source_response_ref'] ?? null, $sourceResponseRef)
                    && $metadataFileIds === $fileIds && $metadataAudience === $audienceCompanyIds
                    && $audit->tender_package_id === $prior['tender_package_id'] && $audit->project_id === $prior['project_id']
                    && $audit->company_id === $companyId && $audit->actor_customer_account_id === $actorId
                    && $this->sameTimestampAtDatabasePrecision($audit->occurred_at, $prior['issued_at']);
            });
            if ($matchingAudits->count() !== 1) {
                return false;
            }

            $events = DB::table('outbox_messages')
                ->where('aggregate_type', 'tender.addendum')->where('aggregate_id', $prior['id'])->get();
            if ($events->count() !== 1) {
                return false;
            }
            $eventRow = $events->first();
            $event = json_decode((string) $eventRow->payload, true, flags: JSON_THROW_ON_ERROR);
            if (! is_array($event) || ! is_array($event['payload'] ?? null)
                || ! is_array($event['payload']['result'] ?? null)) {
                return false;
            }
            $eventPayload = $event['payload'];
            $eventResult = $eventPayload['result'];

            $evidenceRefs = [];
            foreach ($filePins as $pin) {
                if (! is_string($pin['file_version_id'] ?? null) || ! is_string($pin['source_ref'] ?? null)) {
                    return false;
                }
                $sourceRef = json_decode((string) $pin['source_ref'], true, flags: JSON_THROW_ON_ERROR);
                if (! is_array($sourceRef) || ! is_string($sourceRef['recordType'] ?? null)
                    || ! is_string($sourceRef['recordId'] ?? null) || ! is_int($sourceRef['businessVersion'] ?? null)) {
                    return false;
                }
                $evidenceRefs[] = [
                    'fileVersionId' => $pin['file_version_id'],
                    'sourceRef' => $sourceRef,
                    'scope' => ['projectId' => $package['project_id'], 'tenderId' => $tenderId],
                ];
            }
            usort($evidenceRefs, static fn (array $left, array $right): int => strcmp($left['fileVersionId'], $right['fileVersionId']));
            $eventEvidenceRefs = $eventPayload['evidenceRefs'] ?? null;
            if (! is_array($eventEvidenceRefs) || ! array_is_list($eventEvidenceRefs)) {
                return false;
            }
            foreach ($eventEvidenceRefs as $evidenceRef) {
                if (! is_array($evidenceRef) || ! is_string($evidenceRef['fileVersionId'] ?? null)
                    || ! is_array($evidenceRef['sourceRef'] ?? null)
                    || ! is_string($evidenceRef['sourceRef']['recordType'] ?? null)
                    || ! is_string($evidenceRef['sourceRef']['recordId'] ?? null)
                    || ! is_int($evidenceRef['sourceRef']['businessVersion'] ?? null)
                    || ! is_array($evidenceRef['scope'] ?? null)
                    || ! is_string($evidenceRef['scope']['projectId'] ?? null)
                    || ! is_string($evidenceRef['scope']['tenderId'] ?? null)) {
                    return false;
                }
            }
            usort($eventEvidenceRefs, static fn (array $left, array $right): int => strcmp($left['fileVersionId'], $right['fileVersionId']));

            $changedFileIds = $eventResult['changed_file_version_ids'] ?? null;
            if (! is_array($changedFileIds) || ! array_is_list($changedFileIds)
                || count(array_filter($changedFileIds, 'is_string')) !== count($changedFileIds)) {
                return false;
            }
            sort($changedFileIds, SORT_STRING);

            return $eventRow->event_type === 'workflow.transition.committed'
                && $eventRow->scope_company_id === $companyId
                && $eventRow->scope_project_id === $package['project_id']
                && (int) $eventRow->schema_version === 2
                && ($event['eventId'] ?? null) === $eventRow->event_id
                && ($event['eventType'] ?? null) === 'workflow.transition.committed'
                && Json::sameValue($event['source'] ?? null, $recordRef)
                && Json::sameValue($event['scope'] ?? null, ['projectId' => $package['project_id'], 'companyId' => $companyId, 'tenderId' => $tenderId])
                && ($event['attribution']['actorId'] ?? null) === $actorId
                && ($event['attribution']['organisationId'] ?? null) === $companyId
                && in_array($event['attribution']['roleReference'] ?? null, $roles, true)
                && ($event['causationId'] ?? null) === $input['command_id']
                && ($event['producer']['name'] ?? null) === 'tender'
                && is_string($event['occurredAt'] ?? null)
                && is_string($event['recordedAt'] ?? null)
                && $this->sameTimestampAtDatabasePrecision($event['occurredAt'], $prior['issued_at'])
                && $this->sameTimestampAtDatabasePrecision($event['recordedAt'], $prior['issued_at'])
                && ($eventPayload['kind'] ?? null) === 'workflow-transition'
                && ($eventPayload['transition'] ?? null) === 'tender.addendum.publish'
                && ($eventPayload['audienceCompanyIds'] ?? null) === $audienceCompanyIds
                && Json::sameValue($eventEvidenceRefs, $evidenceRefs)
                && $changedFileIds === $fileIds
                && ($eventResult['record_type'] ?? null) === 'tender.addendum'
                && ($eventResult['record_id'] ?? null) === $prior['id']
                && ($eventResult['business_version'] ?? null) === 1
                && ($eventResult['number'] ?? null) === (int) $prior['number']
                && ($eventResult['package_business_version'] ?? null) === $input['business_version']
                && ($eventResult['supersedes_number'] ?? null) === $supersedesNumber
                && ($eventResult['source_clarification_id'] ?? null) === $prior['source_clarification_id']
                && ($eventResult['source_response_id'] ?? null) === $prior['source_response_id']
                && ($eventResult['source_response_version'] ?? null) === (int) $prior['source_response_version']
                && is_string($eventResult['issued_at'] ?? null)
                && $this->sameTimestampAtDatabasePrecision($eventResult['issued_at'], $prior['issued_at']);
        } catch (\JsonException|\InvalidArgumentException) {
            return false;
        }
    }

    /** @param array<string,mixed> $prior
     * @param  array<string,mixed>  $package
     * @param  array<string,mixed>  $addendum
     * @param  array<string,mixed>  $input
     * @param  list<string>  $roles
     */
    private function acknowledgementReplayIsIntact(array $prior, array $package, array $addendum, string $companyId, string $actorId, string $tenderId, int $number, array $input, array $roles): bool
    {
        if ($prior['addendum_id'] !== $addendum['id'] || $prior['tender_package_id'] !== $tenderId
            || $prior['project_id'] !== $package['project_id'] || $prior['company_id'] !== $companyId
            || $prior['actor_customer_account_id'] !== $actorId || (int) $prior['addendum_version'] !== $input['addendum_version']
            || (int) $prior['package_business_version'] !== $input['business_version']
            || (int) $addendum['number'] !== $number || (int) $addendum['business_version'] !== $input['addendum_version']
            || (int) $addendum['recipient_package_business_version'] !== $input['business_version']) {
            return false;
        }

        try {
            $audits = DB::table('tender_package_audits')
                ->where('action', 'tender.addendum.acknowledge')
                ->where('tender_package_id', $tenderId)
                ->where('project_id', $package['project_id'])
                ->where('company_id', $companyId)
                ->where('actor_customer_account_id', $actorId)
                ->get();
            $matchingAudits = $audits->filter(function (object $audit) use ($prior, $tenderId, $package, $companyId, $actorId, $number, $input): bool {
                $metadata = json_decode((string) $audit->metadata, true, flags: JSON_THROW_ON_ERROR);

                return is_array($metadata)
                    && ($metadata['command_id'] ?? null) === $input['command_id']
                    && $this->canonicalizeJson($metadata['acknowledgement_ref'] ?? null) === $this->canonicalizeJson([
                        'record_type' => 'tender.addendum-ack', 'record_id' => $prior['id'], 'business_version' => 1,
                    ])
                    && ($metadata['addendum_id'] ?? null) === $prior['addendum_id']
                    && ($metadata['addendum_number'] ?? null) === $number
                    && ($metadata['addendum_version'] ?? null) === $input['addendum_version']
                    && ($metadata['package_business_version'] ?? null) === $input['business_version']
                    && $audit->tender_package_id === $tenderId && $audit->project_id === $package['project_id']
                    && $audit->company_id === $companyId && $audit->actor_customer_account_id === $actorId
                    && $this->sameTimestampAtDatabasePrecision($audit->occurred_at, $prior['acknowledged_at']);
            });
            if ($matchingAudits->count() !== 1) {
                return false;
            }

            $events = DB::table('outbox_messages')
                ->where('event_type', 'workflow.transition.committed')
                ->where('aggregate_type', 'tender.addendum-ack')
                ->where('aggregate_id', $prior['id'])
                ->where('scope_company_id', $companyId)
                ->where('scope_project_id', $package['project_id'])
                ->get();
            if ($events->count() !== 1) {
                return false;
            }

            $eventRow = $events->first();
            $event = json_decode((string) $eventRow->payload, true, flags: JSON_THROW_ON_ERROR);
            $expectedRecord = ['record_type' => 'tender.addendum-ack', 'record_id' => $prior['id'], 'business_version' => 1];

            return is_array($event)
                && is_array($event['attribution'] ?? null)
                && is_array($event['producer'] ?? null)
                && is_array($event['payload'] ?? null)
                && is_array($event['payload']['result'] ?? null)
                && (int) $eventRow->schema_version === 2
                && ($event['eventId'] ?? null) === $eventRow->event_id
                && ($event['eventType'] ?? null) === 'workflow.transition.committed'
                && $this->canonicalizeJson($event['source'] ?? null) === $this->canonicalizeJson($expectedRecord)
                && $this->canonicalizeJson($event['scope'] ?? null) === $this->canonicalizeJson([
                    'projectId' => $package['project_id'], 'companyId' => $companyId, 'tenderId' => $tenderId,
                ])
                && ($event['attribution']['actorId'] ?? null) === $actorId
                && ($event['attribution']['organisationId'] ?? null) === $companyId
                && in_array($event['attribution']['roleReference'] ?? null, $roles, true)
                && ($event['causationId'] ?? null) === $input['command_id']
                && is_string($event['occurredAt'] ?? null)
                && is_string($event['recordedAt'] ?? null)
                && $this->sameTimestampAtDatabasePrecision($event['occurredAt'], $prior['acknowledged_at'])
                && $this->sameTimestampAtDatabasePrecision($event['recordedAt'], $prior['acknowledged_at'])
                && ($event['producer']['name'] ?? null) === 'tender'
                && ($event['payload']['kind'] ?? null) === 'workflow-transition'
                && ($event['payload']['transition'] ?? null) === 'tender.addendum.acknowledge'
                && ($event['payload']['audienceCompanyIds'] ?? null) === []
                && ($event['payload']['evidenceRefs'] ?? null) === []
                && ($event['payload']['result']['record_type'] ?? null) === 'tender.addendum-ack'
                && ($event['payload']['result']['record_id'] ?? null) === $prior['id']
                && ($event['payload']['result']['business_version'] ?? null) === 1
                && ($event['payload']['result']['number'] ?? null) === $number
                && is_string($event['payload']['result']['acknowledged_at'] ?? null)
                && $this->sameTimestampAtDatabasePrecision($event['payload']['result']['acknowledged_at'], $prior['acknowledged_at']);
        } catch (\JsonException|\InvalidArgumentException) {
            return false;
        }
    }

    /** @param array<string,mixed> $row
     * @return array<string,mixed>
     */
    private function addendumRecord(array $row): array
    {
        return ['record_type' => 'tender.addendum', 'record_id' => $row['id'], 'business_version' => (int) $row['business_version'],
            'number' => (int) $row['number'], 'supersedes_number' => $row['supersedes_number'] === null ? null : (int) $row['supersedes_number']];
    }

    private function canonicalizeJson(mixed $value): mixed
    {
        if (! is_array($value)) {
            return $value;
        }

        foreach ($value as $key => $child) {
            $value[$key] = $this->canonicalizeJson($child);
        }
        if (! array_is_list($value)) {
            ksort($value);
        }

        return $value;
    }

    /** @param array<string,mixed> $row
     * @return array<string,mixed>
     */
    private function ackRecord(array $row): array
    {
        return ['record_type' => 'tender.addendum-ack', 'record_id' => $row['id'], 'business_version' => 1];
    }

    private function sameTimestampAtDatabasePrecision(string $left, string $right): bool
    {
        return Carbon::parse($left)->getTimestamp() === Carbon::parse($right)->getTimestamp();
    }
}
