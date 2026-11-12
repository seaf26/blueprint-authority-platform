<?php

namespace App\Modules\Projects\Repositories\Contracts;

use App\Modules\ControlledEvidence\Services\FileVersionMetadata;

interface ProjectDocumentRepository
{
    /** @return list<array<string,mixed>> */
    public function listForProject(string $projectId): array;

    /**
     * Resolve one exact immutable document version in its project and record scope.
     *
     * @return array<string, mixed>|null
     */
    public function findExactVersion(string $projectId, string $documentId, int $businessVersion, string $fileVersionId): ?array;

    /** @return array{id:string,project_id:string,owner_company_id:string,document_kind:string,title:string,current_version:int}|null */
    public function findForUpdate(string $documentId, string $projectId): ?array;

    /** @return array{id:string,version:int}|null */
    public function recordUpload(string $documentId, string $projectId, string $companyId, string $kind, string $title, int $expectedVersion, string $accountId, FileVersionMetadata $file): ?array;

    /** @param list<string> $fileVersionIds
     * @return array<string,array{file_version_id:string,kind:string,owning_record_type:string,owning_record_id:string,owning_business_version:int}> keyed by exact FileVersion ID
     */
    public function currentTenderSourcesForUpdate(string $projectId, array $fileVersionIds): array;
}
