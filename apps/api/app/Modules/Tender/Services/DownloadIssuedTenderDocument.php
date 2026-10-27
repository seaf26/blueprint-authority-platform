<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\ControlledEvidence\Services\PreparePrivateEvidenceDelivery;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceDelivery;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Repositories\Contracts\IssuedTenderDocumentsRepository;

final readonly class DownloadIssuedTenderDocument
{
    public function __construct(
        private ReadIssuedTenderDocuments $issuedDocuments,
        private CurrentCustomerAuthority $authority,
        private IssuedTenderDocumentsRepository $documents,
        private PreparePrivateEvidenceDelivery $delivery,
    ) {}

    /** @return array{status:string,delivery?:PrivateEvidenceDelivery} */
    public function execute(User $user, string $tenderId, string $fileVersionId): array
    {
        $issued = $this->issuedDocuments->execute($user, $tenderId);
        if ($issued['status'] !== 'ready') {
            return ['status' => $issued['status']];
        }
        $pinned = false;
        foreach ($issued['data']['documents'] as $document) {
            if ($document['file_version_id'] === $fileVersionId) {
                $pinned = true;
                break;
            }
        }
        if (! $pinned) {
            foreach ($issued['data']['addenda'] as $addendum) {
                if (in_array($fileVersionId, $addendum['changed_file_version_ids'], true)) {
                    $pinned = true;
                    break;
                }
            }
        }
        if (! $pinned) {
            return ['status' => 'inaccessible'];
        }

        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'inaccessible'];
        }
        $context = $this->documents->contextForCompany($tenderId, $actor->company_id);
        if ($context === null || $context['package_state'] !== 'published' || $context['registration_state'] !== 'registered'
            || (int) $context['package_business_version'] !== (int) $issued['data']['package_business_version']) {
            return ['status' => 'inaccessible'];
        }

        $delivery = $this->delivery->execute(
            $fileVersionId,
            $context['project_id'],
            $tenderId,
            (int) $context['package_business_version'],
            $user->id,
            $actor->id,
            $actor->company_id,
        );

        return $delivery === null ? ['status' => 'unavailable'] : ['status' => 'ready', 'delivery' => $delivery];
    }
}
