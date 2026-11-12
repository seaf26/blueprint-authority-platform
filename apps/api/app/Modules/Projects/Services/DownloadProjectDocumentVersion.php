<?php

namespace App\Modules\Projects\Services;

use App\Models\User;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Projects\DTOs\ProjectDocumentContentDelivery;
use App\Modules\Projects\Repositories\Contracts\ProjectDocumentContentDeliveryRepository;
use App\Modules\Projects\Repositories\Contracts\ProjectDocumentRepository;
use App\Modules\Projects\Repositories\Contracts\ProjectRepository;
use Illuminate\Support\Str;
use Throwable;

final readonly class DownloadProjectDocumentVersion
{
    private const ALLOWED_ROLES = ['owner-procurement-manager'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ProjectRepository $projects,
        private ProjectDocumentRepository $documents,
        private FileVersionRepository $versions,
        private PrivateEvidenceObjectStore $objects,
        private ProjectDocumentContentDeliveryRepository $deliveries,
    ) {}

    /** @return array{status:string,delivery?:ProjectDocumentContentDelivery} */
    public function execute(User $user, string $projectId, string $documentId, int $businessVersion, string $fileVersionId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $project = $account === null ? null : $this->projects->find($projectId);
        if ($account === null || $project === null || $project->owner_company_id !== $account->company_id
            || $this->authority->roleForProjectAction(
                $user, 'tender.publish', $projectId, AppointmentRequirement::None, self::ALLOWED_ROLES, 'Tender',
            ) === null) {
            return ['status' => 'inaccessible'];
        }

        $registered = $this->documents->findExactVersion($projectId, $documentId, $businessVersion, $fileVersionId);
        if ($registered === null || $registered['owner_company_id'] !== $account->company_id) {
            return ['status' => 'inaccessible'];
        }

        $metadata = $this->versions->findOriginalVersionForOwner(
            $fileVersionId, $projectId, $account->company_id, 'project-document', $documentId, $businessVersion,
        );
        if ($metadata === null || $metadata->lifecycle !== 'original' || $metadata->replacesFileVersionId !== null
            || ! $this->hasExactScope($metadata->evidenceRef, $projectId, $account->company_id, $documentId, $businessVersion)) {
            return ['status' => 'inaccessible'];
        }

        $objectVersionId = $metadata->evidenceRef['objectVersionId'] ?? null;
        $checksum = $metadata->evidenceRef['checksumSha256'] ?? null;
        if (! is_string($objectVersionId) || $objectVersionId === '' || ! is_string($checksum) || ! preg_match('/^[a-f0-9]{64}$/', $checksum)) {
            return ['status' => 'unavailable'];
        }

        $stream = $this->objects->open($objectVersionId, $checksum);
        if (! is_resource($stream)) {
            return ['status' => 'unavailable'];
        }
        $stat = fstat($stream);
        $size = is_array($stat) ? $stat['size'] : null;
        if (! is_int($size) || $size < 0) {
            fclose($stream);

            return ['status' => 'unavailable'];
        }

        $deliveryId = (string) Str::uuid();
        $context = [
            'project_id' => $projectId, 'document_id' => $documentId, 'document_business_version' => $businessVersion,
            'actor_user_id' => (int) $user->getAuthIdentifier(), 'actor_customer_account_id' => $account->id,
            'company_id' => $account->company_id,
        ];
        try {
            $this->deliveries->recordStarted($deliveryId, $fileVersionId, $context);
        } catch (Throwable $exception) {
            fclose($stream);
            throw $exception;
        }

        return ['status' => 'ready', 'delivery' => new ProjectDocumentContentDelivery(
            $deliveryId, $fileVersionId, $metadata->filename, $stream, $size, $context,
        )];
    }

    /**
     * @param  array<string, mixed>  $evidenceRef
     */
    private function hasExactScope(array $evidenceRef, string $projectId, string $companyId, string $documentId, int $businessVersion): bool
    {
        $scope = $evidenceRef['scope'] ?? null;
        $owner = $evidenceRef['owningBusinessVersion'] ?? null;

        return is_array($scope) && ($scope['projectId'] ?? null) === $projectId
            && ($scope['companyId'] ?? null) === $companyId
            && ! array_key_exists('contractId', $scope) && ! array_key_exists('tenderId', $scope)
            && is_array($owner) && ($owner['recordType'] ?? null) === 'project-document'
            && ($owner['recordId'] ?? null) === $documentId && ($owner['businessVersion'] ?? null) === $businessVersion;
    }
}
