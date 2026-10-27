<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\ControlledEvidence\Services\PreparePrivateEvidenceDelivery;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceDelivery;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;

final readonly class DownloadTenderPrequalificationEvidence
{
    public function __construct(
        private ReadTenderEvaluationQueue $queue,
        private CurrentCustomerAuthority $authority,
        private PreparePrivateEvidenceDelivery $delivery,
    ) {}

    /** @return array{status:string,delivery?:PrivateEvidenceDelivery} */
    public function execute(User $user, string $tenderId, string $fileVersionId): array
    {
        $queue = $this->queue->execute($user, $tenderId);
        if ($queue['status'] !== 'ready') {
            return ['status' => $queue['status']];
        }

        $pinnedSource = null;
        foreach ($queue['data']['submissions'] as $submission) {
            foreach ($submission['evidence'] as $evidence) {
                if ($evidence['file_version_id'] === $fileVersionId) {
                    $pinnedSource = [
                        'project_id' => $queue['data']['project_id'],
                        'registration_id' => $submission['registration_id'],
                        'registration_business_version' => $submission['registration_business_version'],
                        'company_id' => $submission['company_id'],
                        'package_business_version' => $submission['package_business_version'],
                    ];
                    break 2;
                }
            }
        }
        if ($pinnedSource === null) {
            return ['status' => 'inaccessible'];
        }

        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'inaccessible'];
        }

        $delivery = $this->delivery->execute(
            $fileVersionId,
            $pinnedSource['project_id'],
            $tenderId,
            $pinnedSource['package_business_version'],
            $user->id,
            $actor->id,
            $actor->company_id,
        );

        return $delivery === null ? ['status' => 'unavailable'] : ['status' => 'ready', 'delivery' => $delivery];
    }
}
