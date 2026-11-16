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
use App\Modules\Site\Repositories\Contracts\SiteContractorDrawingRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Streams the exact submitted drawing version for a current Contractor review or dispute. */
final readonly class DownloadSiteContractorDrawingEvidence
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteContractorDrawingRepository $drawings,
        private FileVersionRepository $versions,
        private PrivateEvidenceDeliveryRepository $privateFiles,
        private PrivateEvidenceObjectStore $objects,
    ) {}

    /** @return array{status:string,delivery?:SiteContractorDrawingEvidenceDelivery} */
    public function execute(User $user, string $contractId, string $reviewId, string $fileVersionId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($actor === null || $contract === null || $actor->company_id !== $contract->awardedCompanyId
            || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null) {
            return ['status' => 'inaccessible'];
        }

        $source = null;
        foreach ($this->drawings->negativeReviewHistoryForContract($contract->id, $contract->businessVersion, $actor->company_id) as $item) {
            if ($item->review_id === $reviewId && (string) $item->file_version_id === $fileVersionId) {
                $source = $item;
                break;
            }
        }
        if ($source === null || ! $this->access->allows(new ScopedAccessRequest(
            $actor->id,
            'site.drawing.submit',
            ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::None,
            now(),
            ['contractor-site-engineer', 'contractor-site-manager'],
            phase: 'Execution',
            discipline: $source->discipline,
            recordState: 'draft',
        ))) {
            return ['status' => 'inaccessible'];
        }

        $evidenceRef = is_string($source->evidence_ref) ? json_decode($source->evidence_ref, true) : $source->evidence_ref;
        $owner = is_array($evidenceRef) ? ($evidenceRef['owningBusinessVersion'] ?? null) : null;
        if (! is_array($owner) || ($evidenceRef['fileVersionId'] ?? null) !== $fileVersionId
            || ($owner['recordType'] ?? null) !== 'shop-drawing' || ($owner['recordId'] ?? null) !== $source->drawing_id
            || ($owner['businessVersion'] ?? null) !== (int) $source->drawing_business_version
            || $this->versions->findOriginalVersionForExactOwnerScope(
                $fileVersionId,
                $contract->projectId,
                $actor->company_id,
                $contract->id,
                'shop-drawing',
                (string) $source->drawing_id,
                (int) $source->drawing_business_version,
            ) === null) {
            return ['status' => 'inaccessible'];
        }

        $metadata = $this->privateFiles->findOriginal($fileVersionId, $contract->projectId);
        $stream = $metadata === null ? false : $this->objects->open($metadata['object_version_id'], $metadata['checksum_sha256']);
        if (! is_resource($stream)) {
            return ['status' => 'unavailable'];
        }
        if (PrivateEvidenceStreamCompletion::expectedBytes($stream) === null) {
            fclose($stream);

            return ['status' => 'unavailable'];
        }

        $deliveryId = (string) Str::uuid();
        $context = [
            'projectId' => $contract->projectId,
            'contractId' => $contract->id,
            'actorId' => $actor->id,
            'companyId' => $actor->company_id,
            'userId' => $user->id,
        ];
        $this->audit($context, $reviewId, $fileVersionId, $deliveryId, 'site.drawing.evidence.preview.started');

        return ['status' => 'ready', 'delivery' => new SiteContractorDrawingEvidenceDelivery(
            $deliveryId, $reviewId, $fileVersionId, $metadata['filename'], $stream, $context,
        )];
    }

    public function recordCompleted(SiteContractorDrawingEvidenceDelivery $delivery, mixed $bytesSent): void
    {
        if (is_int($bytesSent) && $bytesSent >= 0) {
            $this->audit($delivery->auditContext, $delivery->reviewId, $delivery->fileVersionId, $delivery->deliveryId, 'site.drawing.evidence.preview.completed', $bytesSent);
        }
    }

    /** @param array<string,mixed> $context */
    private function audit(array $context, string $reviewId, string $fileVersionId, string $deliveryId, string $action, ?int $bytesSent = null): void
    {
        DB::table('site_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => $action,
            'actor_customer_account_id' => $context['actorId'],
            'company_id' => $context['companyId'],
            'project_id' => $context['projectId'],
            'record_id' => $reviewId,
            'metadata' => json_encode(['fileVersionId' => $fileVersionId, 'deliveryId' => $deliveryId, 'contractId' => $context['contractId'], 'userId' => $context['userId'], 'bytesSent' => $bytesSent], JSON_THROW_ON_ERROR),
            'occurred_at' => now(),
            'created_at' => now(),
        ]);
    }
}
