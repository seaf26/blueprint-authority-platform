<?php

namespace App\Modules\Contracts\Services;

use App\Models\User;
use App\Modules\Site\Contracts\ApprovedContractFieldDocumentReader;

/** Lists exact historical Shop references that are explicitly not field instructions. */
final readonly class ListScopedFieldDocumentHistory
{
    public function __construct(
        private ReadScopedContract $contracts,
        private ApprovedContractFieldDocumentReader $fieldDocuments,
    ) {}

    /** @return array{data:list<array{discipline:string,shop_revision:array{record_type:string,record_id:string,business_version:int},design_revision:array{record_type:string,record_id:string,business_version:int},design_revision_id:string,file_version_id:string,field_eligible:bool,site_use:string,reason:string}>,programme_status:string}|null */
    public function execute(User $user, string $contractId): ?array
    {
        $contract = $this->contracts->execute($user, $contractId);
        if ($contract === null) {
            return null;
        }

        $documents = array_map(static fn ($document): array => [
            'discipline' => $document->discipline,
            'shop_revision' => [
                'record_type' => 'shop-drawing',
                'record_id' => $document->shopDrawingId,
                'business_version' => $document->shopDrawingBusinessVersion,
            ],
            'design_revision' => [
                'record_type' => 'design.drawing-revision',
                'record_id' => $document->designRevisionId,
                'business_version' => $document->designRevisionBusinessVersion,
            ],
            'design_revision_id' => $document->designRevisionId,
            'file_version_id' => $document->fileVersionId,
            'field_eligible' => false,
            'site_use' => 'not-for-site-use',
            'reason' => $document->reason,
        ], $this->fieldDocuments->notForSiteUseHistoryForContract($contractId, $contract['business_version']));

        return ['data' => $documents, 'programme_status' => $contract['programme_status']];
    }
}
