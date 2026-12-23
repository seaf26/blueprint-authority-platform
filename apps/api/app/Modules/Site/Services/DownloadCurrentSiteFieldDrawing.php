<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Repositories\Contracts\PrivateEvidenceDeliveryRepository;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceStreamCompletion;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Contracts\ApprovedContractFieldDocumentReader;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/** Streams only the exact Contractor Shop file currently approved for Site use. */
final readonly class DownloadCurrentSiteFieldDrawing
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private ApprovedContractFieldDocumentReader $fieldDocuments,
        private FileVersionRepository $versions,
        private PrivateEvidenceDeliveryRepository $privateFiles,
        private PrivateEvidenceObjectStore $objects,
    ) {}

    /** @return array{status:string,delivery?:SiteFieldDrawingDelivery} */
    public function execute(User $user, string $contractId, string $shopDrawingId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($actor === null || $contract === null || $contract->state !== 'Active'
            || $contract->siteActivation !== 'Available') {
            return ['status' => 'inaccessible'];
        }

        $party = in_array($actor->company_id, [$contract->ownerCompanyId, $contract->awardedCompanyId], true);
        $companyTypes = $actor->company?->company_types;
        if ((! $party && (! is_array($companyTypes) || ! in_array('Consultant', $companyTypes, true)))
            || ! $this->access->allows(new ScopedAccessRequest(
                $actor->id,
                'contract.read',
                ScopedGrantScope::contract($contract->projectId, $contract->id),
                $party ? AppointmentRequirement::None : AppointmentRequirement::Execution,
                now(),
                phase: 'Contracts',
                recordState: $contract->state,
            ))) {
            return ['status' => 'inaccessible'];
        }

        $fieldDocument = null;
        foreach ($this->fieldDocuments->currentForContract($contract->id, $contract->businessVersion) as $candidate) {
            if ($candidate->shopDrawingId === $shopDrawingId) {
                $fieldDocument = $candidate;
                break;
            }
        }
        if ($fieldDocument === null) {
            return ['status' => 'inaccessible'];
        }

        // The file is attached when the shop drawing is sent (business version 1); approving it for field moves the
        // drawing to a later version, so the file is looked up under either (owner report 20 Dec 2026).
        $version = null;
        foreach (array_unique([$fieldDocument->shopDrawingBusinessVersion, 1]) as $businessVersion) {
            $version ??= $this->versions->findOriginalVersionForExactOwnerScope(
                $fieldDocument->fileVersionId,
                $contract->projectId,
                $contract->awardedCompanyId,
                $contract->id,
                'shop-drawing',
                $fieldDocument->shopDrawingId,
                $businessVersion,
            );
        }
        if ($version === null) {
            return ['status' => 'inaccessible'];
        }

        $metadata = $this->privateFiles->findOriginal($version->id, $contract->projectId);
        $stream = $metadata === null ? false : $this->objects->open($metadata['object_version_id'], $metadata['checksum_sha256']);
        if (! is_resource($stream)) {
            return ['status' => 'unavailable'];
        }
        if (PrivateEvidenceStreamCompletion::expectedBytes($stream) === null) {
            fclose($stream);

            return ['status' => 'unavailable'];
        }

        $deliveryId = (string) Str::uuid();
        $auditContext = [
            'projectId' => $contract->projectId,
            'contractId' => $contract->id,
            'actorId' => $actor->id,
            'companyId' => $actor->company_id,
            'userId' => $user->id,
        ];
        try {
            $this->audit($auditContext, $fieldDocument->shopDrawingId, $fieldDocument->designRevisionId, $fieldDocument->fileVersionId, $deliveryId, 'site.field-drawing.download.started');
        } catch (Throwable $exception) {
            fclose($stream);
            throw $exception;
        }

        return ['status' => 'ready', 'delivery' => new SiteFieldDrawingDelivery(
            $deliveryId,
            $fieldDocument->shopDrawingId,
            $fieldDocument->designRevisionId,
            $fieldDocument->fileVersionId,
            $metadata['filename'],
            $stream,
            $auditContext,
        )];
    }

    public function recordCompleted(SiteFieldDrawingDelivery $delivery, int $bytesSent): void
    {
        $this->audit($delivery->auditContext, $delivery->shopDrawingId, $delivery->designRevisionId, $delivery->fileVersionId, $delivery->deliveryId, 'site.field-drawing.download.completed', $bytesSent);
    }

    /** @param array<string,mixed> $context */
    private function audit(array $context, string $drawingId, string $revisionId, string $fileVersionId, string $deliveryId, string $action, ?int $bytesSent = null): void
    {
        DB::table('site_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => $action,
            'actor_customer_account_id' => $context['actorId'],
            'company_id' => $context['companyId'],
            'project_id' => $context['projectId'],
            'record_id' => $drawingId,
            'metadata' => json_encode([
                'contractId' => $context['contractId'],
                'designRevisionId' => $revisionId,
                'fileVersionId' => $fileVersionId,
                'deliveryId' => $deliveryId,
                'userId' => $context['userId'],
                'bytesSent' => $bytesSent,
            ], JSON_THROW_ON_ERROR),
            'occurred_at' => now(),
            'created_at' => now(),
        ]);
    }
}
