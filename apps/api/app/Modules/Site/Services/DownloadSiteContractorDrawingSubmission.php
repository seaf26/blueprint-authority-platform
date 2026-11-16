<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Repositories\Contracts\PrivateEvidenceDeliveryRepository;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceStreamCompletion;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteContractorDrawingRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Streams only the exact source pinned to a currently queued Consultant drawing review. */
final readonly class DownloadSiteContractorDrawingSubmission
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private SiteContractorDrawingReviewQueue $reviewQueue,
        private SiteContractSourceReader $contracts,
        private FileVersionRepository $versions,
        private SiteContractorDrawingRepository $drawings,
        private PrivateEvidenceDeliveryRepository $privateFiles,
        private PrivateEvidenceObjectStore $objects,
    ) {}

    /** @return array{status:string,delivery?:SiteContractorDrawingSubmissionDelivery} */
    public function execute(User $user, string $contractId, string $drawingId, string $fileVersionId): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'inaccessible'];
        }

        $queue = $this->reviewQueue->list($user, $contractId);
        if ($queue['status'] !== 'ready') {
            return ['status' => 'inaccessible'];
        }
        $currentAccount = $this->authority->customerAccountFor($user);
        if ($currentAccount === null || $currentAccount->id !== $account->id || $currentAccount->company_id !== $account->company_id) {
            return ['status' => 'inaccessible'];
        }
        $item = null;
        foreach ($queue['items'] as $candidate) {
            if ($candidate['ref']['recordId'] === $drawingId && $candidate['sourceFileVersionId'] === $fileVersionId) {
                $item = $candidate;
                break;
            }
        }
        if ($item === null) {
            return ['status' => 'inaccessible'];
        }

        $contract = $this->contracts->contractForSite($contractId);
        if ($contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null) {
            return ['status' => 'inaccessible'];
        }

        $source = null;
        foreach ($this->drawings->submittedForReviewForContract($contract->id, $contract->businessVersion) as $candidate) {
            if ((string) $candidate->id === $drawingId) {
                $source = $candidate;
                break;
            }
        }
        $evidenceRef = is_string($source->evidence_ref ?? null)
            ? json_decode($source->evidence_ref, true)
            : ($source->evidence_ref ?? null);
        $owner = is_array($evidenceRef) ? ($evidenceRef['owningBusinessVersion'] ?? null) : null;
        if ($source === null || (string) $source->file_version_id !== $fileVersionId
            || $source->project_id !== $contract->projectId || $source->contractor_company_id !== $contract->awardedCompanyId
            || ! is_array($owner) || ($evidenceRef['fileVersionId'] ?? null) !== $fileVersionId
            || ($owner['recordType'] ?? null) !== 'shop-drawing' || ($owner['recordId'] ?? null) !== $drawingId
            || ($owner['businessVersion'] ?? null) !== (int) $source->business_version
            || $this->versions->findOriginalVersionForExactOwnerScope(
                $fileVersionId, $contract->projectId, $contract->awardedCompanyId, $contract->id,
                'shop-drawing', $drawingId, (int) $source->business_version,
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

        $context = [
            'projectId' => $contract->projectId,
            'contractId' => $contract->id,
            'actorId' => $account->id,
            'companyId' => $account->company_id,
            'userId' => $user->id,
        ];
        $deliveryId = (string) Str::uuid();
        $this->audit($context, $drawingId, $fileVersionId, $deliveryId, 'site.drawing.submission.preview.started');

        return ['status' => 'ready', 'delivery' => new SiteContractorDrawingSubmissionDelivery(
            $deliveryId, $drawingId, $fileVersionId, $metadata['filename'], $stream, $context,
        )];
    }

    public function recordCompleted(SiteContractorDrawingSubmissionDelivery $delivery, mixed $bytesSent): void
    {
        if (is_int($bytesSent) && $bytesSent >= 0) {
            $this->audit($delivery->auditContext, $delivery->drawingId, $delivery->fileVersionId, $delivery->deliveryId, 'site.drawing.submission.preview.completed', $bytesSent);
        }
    }

    /** @param array<string,mixed> $context */
    private function audit(array $context, string $drawingId, string $fileVersionId, string $deliveryId, string $action, ?int $bytesSent = null): void
    {
        DB::table('site_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => $action,
            'actor_customer_account_id' => $context['actorId'],
            'company_id' => $context['companyId'],
            'project_id' => $context['projectId'],
            'record_id' => $drawingId,
            'metadata' => json_encode(['fileVersionId' => $fileVersionId, 'deliveryId' => $deliveryId, 'contractId' => $context['contractId'], 'userId' => $context['userId'], 'bytesSent' => $bytesSent], JSON_THROW_ON_ERROR),
            'occurred_at' => now(),
            'created_at' => now(),
        ]);
    }
}
