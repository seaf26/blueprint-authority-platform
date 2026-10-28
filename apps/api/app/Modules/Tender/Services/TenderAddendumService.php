<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Projects\Repositories\Contracts\ProjectDocumentRepository;
use App\Modules\Tender\Repositories\Contracts\IssuedTenderDocumentsRepository;
use App\Modules\Tender\Repositories\Contracts\TenderAddendumRepository;
use Illuminate\Support\Facades\DB;

final readonly class TenderAddendumService
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private IssuedTenderDocumentsRepository $documents,
        private TenderAddendumRepository $addenda,
        private ProjectDocumentRepository $projectDocuments,
        private ReadIssuedTenderDocuments $issuedDocuments,
    ) {}

    /** @param array{command_id:string,expected_concurrency_version:int,business_version:int,source_clarification_id:string,source_response_version:int,affected_file_version_ids:list<string>} $input
     * @return array<string,mixed>
     */
    public function publish(User $user, string $tenderId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! in_array('Client', $actor->company->company_types, true)) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($actor, $tenderId, $input): array {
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
                return $prior['issued_by_customer_account_id'] === $actor->id && hash_equals($prior['command_fingerprint'], $fingerprint)
                    ? ['status' => 'replayed', 'record' => $this->addendumRecord($prior)]
                    : ['status' => 'retry-conflict'];
            }
            if ((int) $package['record_version'] !== $input['expected_concurrency_version']
                || (int) $package['business_version'] !== $input['business_version']) {
                return ['status' => 'stale'];
            }
            $configuration = DB::table('tender_prequalification_configurations')->where('tender_package_id', $tenderId)->first(['bid_deadline']);
            if ($configuration === null || $configuration->bid_deadline === null || now()->greaterThanOrEqualTo($configuration->bid_deadline)) {
                return ['status' => 'window-closed'];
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

            return ['status' => 'published', 'record' => $this->addenda->issue([
                'command_id' => $input['command_id'], 'fingerprint' => $fingerprint, 'tender_id' => $tenderId,
                'project_id' => $package['project_id'], 'company_id' => $actor->company_id, 'actor_id' => $actor->id,
                'role_reference' => $roles[0], 'number' => $number, 'package_business_version' => (int) $package['business_version'],
                'clarification_id' => $input['source_clarification_id'], 'response_id' => $response['id'],
                'response_version' => (int) $response['response_version'],
            ], array_values($fileVersions))];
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
            $addendum = $this->addenda->addendumForNumberForUpdate($tenderId, $number);
            if ($addendum === null) {
                return ['status' => 'inaccessible'];
            }
            $fingerprint = $this->fingerprint('acknowledge', $tenderId, $actor->id, $input + ['number' => $number]);
            $prior = $this->addenda->acknowledgementByCommandForUpdate($input['command_id']);
            if ($prior !== null) {
                return $prior['actor_customer_account_id'] === $actor->id && hash_equals($prior['command_fingerprint'], $fingerprint)
                    ? ['status' => 'replayed', 'record' => $this->ackRecord($prior)]
                    : ['status' => 'retry-conflict'];
            }
            if ((int) $package['record_version'] !== $input['expected_concurrency_version']
                || (int) $package['business_version'] !== $input['business_version']
                || (int) $addendum['business_version'] !== $input['addendum_version']) {
                return ['status' => 'stale'];
            }
            $configuration = DB::table('tender_prequalification_configurations')->where('tender_package_id', $tenderId)->first(['bid_deadline']);
            if ($configuration === null || $configuration->bid_deadline === null || now()->greaterThanOrEqualTo($configuration->bid_deadline)) {
                return ['status' => 'window-closed'];
            }
            if ($this->addenda->acknowledgementForCompany($addendum['id'], $actor->company_id) !== null) {
                return ['status' => 'already-acknowledged'];
            }

            return ['status' => 'acknowledged', 'record' => $this->addenda->acknowledge([
                'command_id' => $input['command_id'], 'fingerprint' => $fingerprint, 'tender_id' => $tenderId,
                'project_id' => $package['project_id'], 'company_id' => $actor->company_id, 'actor_id' => $actor->id,
                'role_reference' => $roles[0], 'addendum_id' => $addendum['id'], 'number' => $number,
                'addendum_version' => (int) $addendum['business_version'], 'package_business_version' => (int) $package['business_version'],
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

    /** @param array<string,mixed> $row
     * @return array<string,mixed>
     */
    private function addendumRecord(array $row): array
    {
        return ['record_type' => 'tender.addendum', 'record_id' => $row['id'], 'business_version' => (int) $row['business_version'], 'number' => (int) $row['number']];
    }

    /** @param array<string,mixed> $row
     * @return array<string,mixed>
     */
    private function ackRecord(array $row): array
    {
        return ['record_type' => 'tender.addendum-ack', 'record_id' => $row['id'], 'business_version' => 1];
    }
}
