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

final readonly class ReadTenderAddendumWorkspace
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private TenderAddendumRepository $addenda,
        private IssuedTenderDocumentsRepository $issuedDocuments,
        private ProjectDocumentRepository $projectDocuments,
    ) {}

    /** @return array<string,mixed> */
    public function execute(User $user, string $tenderId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! OwnerTenderCompanyType::accepts($actor->company->company_types)) {
            return ['status' => 'denied'];
        }
        $package = $this->addenda->package($tenderId);
        if ($package === null || $package['state'] !== 'published' || $package['owner_company_id'] !== $actor->company_id) {
            return ['status' => 'inaccessible'];
        }
        $roles = $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $actor->id, 'tender.addendum.publish', ScopedGrantScope::tender($package['project_id'], $tenderId), AppointmentRequirement::None,
            now(), ['owner-procurement-manager'], phase: 'Tender', recordState: 'published',
        ));
        if ($roles === []) {
            return ['status' => 'denied'];
        }

        $alreadyIssued = array_fill_keys(array_column($this->issuedDocuments->issuedVersions($tenderId), 'file_version_id'), true);
        foreach ($this->addenda->publishedAddenda($tenderId) as $issuedAddendum) {
            foreach ($this->addenda->addendumFileVersions($issuedAddendum['id']) as $pin) {
                $alreadyIssued[$pin['file_version_id']] = true;
            }
        }
        $documents = array_values(array_map(static fn (array $document): array => [
            'project_document_id' => $document['id'], 'kind' => $document['kind'], 'title' => $document['title'],
            'version' => $document['version'], 'file_version_id' => $document['file_version_id'],
            'filename' => $document['file_version']['filename'], 'media_type' => $document['file_version']['media_type'],
        ], array_filter($this->projectDocuments->listForProject($package['project_id']), fn (array $document): bool => ($document['is_current'] ?? false) === true && in_array($document['kind'] ?? null, ['boq', 'conditions', 'specifications'], true)
            && ! isset($alreadyIssued[$document['file_version_id']]))));
        $pending = array_map(static fn (array $item): array => [
            'clarification_id' => $item['clarification_id'], 'question_text' => $item['question_text'],
            'source_file_version_id' => $item['source_file_version_id'], 'requester_company_id' => $item['requester_company_id'],
            'asked_at' => $item['asked_at'], 'response_version' => (int) $item['response_version'],
            'answer_text' => $item['answer_text'], 'answered_at' => $item['answered_at'],
        ], $this->addenda->pendingScopeChangeClarifications($tenderId));
        $published = array_map(static fn (array $item): array => [
            'number' => (int) $item['number'], 'business_version' => (int) $item['business_version'],
            'issued_at' => $item['issued_at'], 'supersedes_number' => $item['supersedes_number'] === null ? null : (int) $item['supersedes_number'],
        ], $this->addenda->publishedAddenda($tenderId));

        return ['status' => 'ready', 'data' => [
            'tender_id' => $tenderId, 'project_id' => $package['project_id'],
            'package_business_version' => (int) $package['business_version'], 'package_record_version' => (int) $package['record_version'],
            'bid_deadline' => $this->addenda->bidDeadline($tenderId), 'current_documents' => $documents,
            'pending_scope_changes' => $pending, 'published_addenda' => $published,
        ]];
    }
}
