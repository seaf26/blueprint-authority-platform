<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Repositories\Contracts\PrivateEvidenceDeliveryRepository;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceStreamCompletion;
use App\Modules\Design\Repositories\Contracts\ApprovedDesignRevisionReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteContractorDrawingRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Streams only evidence pinned to a current submitted drawing dispute for an authorized Consultant reviewer. */
final readonly class DownloadSiteContractorDrawingDisputeEvidence
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private ApprovedDesignRevisionReader $designs,
        private SiteContractorDrawingRepository $drawings,
        private SiteContractorDrawingReviewQueue $reviewQueue,
        private FileVersionRepository $versions,
        private PrivateEvidenceDeliveryRepository $privateFiles,
        private PrivateEvidenceObjectStore $objects,
    ) {}

    /** @return array{status:string,delivery?:SiteContractorDrawingDisputeEvidenceDelivery} */
    public function execute(User $user, string $contractId, string $disputeId, string $fileVersionId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null) {
            return ['status' => 'inaccessible'];
        }

        $queue = $this->reviewQueue->list($user, $contract->id);
        $disputeItem = null;
        foreach ($queue['submittedDisputes'] as $item) {
            if ($item['disputeRef']['recordId'] === $disputeId && in_array($fileVersionId, $item['evidenceFileVersionIds'], true)) {
                $disputeItem = $item;
                break;
            }
        }
        $currentAccount = $this->authority->customerAccountFor($user);
        if ($queue['status'] !== 'ready' || $disputeItem === null || $currentAccount === null
            || $currentAccount->id !== $account->id || $currentAccount->company_id !== $account->company_id) {
            return ['status' => 'inaccessible'];
        }

        $source = $this->drawings->submittedDisputeEvidenceSourceForContract(
            $contract->id,
            $contract->businessVersion,
            $disputeId,
            $disputeItem['reviewRef']['recordId'],
        );
        if ($source === null || $source->project_id !== $contract->projectId || $source->contract_id !== $contract->id
            || (int) $source->contract_business_version !== $contract->businessVersion
            || (int) $source->dispute_business_version !== $disputeItem['disputeRef']['businessVersion']
            || $source->submitted_by_company_id !== $contract->awardedCompanyId
            || $source->consultant_company_id !== $account->company_id
            || (int) $source->review_business_version !== $disputeItem['reviewRef']['businessVersion']
            || (int) $source->drawing_business_version !== (int) $source->submitted_business_version + 1
            || ! in_array($source->decision, ['rejected', 'revise-and-resubmit'], true)
            || ! $this->designs->findCurrentApproved($contract->projectId, $source->design_drawing_id, $source->design_revision_id, (int) $source->design_revision_business_version, $source->design_file_version_id)
            || ! $this->access->allows(new ScopedAccessRequest(
                $account->id,
                'site.drawing.review',
                ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::Execution,
                now(),
                ['execution-site-engineer'],
                phase: 'Execution',
                discipline: $source->discipline,
                recordState: $source->decision,
            ))) {
            return ['status' => 'inaccessible'];
        }

        $refs = is_string($source->evidence_refs) ? json_decode($source->evidence_refs, true) : $source->evidence_refs;
        if (! is_array($refs) || ! array_is_list($refs) || count($refs) !== count($disputeItem['evidenceFileVersionIds'])) {
            return ['status' => 'inaccessible'];
        }
        $requestedRef = null;
        foreach ($refs as $ref) {
            if (is_array($ref) && ($ref['fileVersionId'] ?? null) === $fileVersionId) {
                $requestedRef = $ref;
                break;
            }
        }
        if (! is_array($requestedRef)) {
            return ['status' => 'inaccessible'];
        }

        $owner = $requestedRef['owningBusinessVersion'] ?? null;
        if (! is_array($owner) || ($owner['recordType'] ?? null) !== 'shop-drawing'
            || ! is_string($owner['recordId'] ?? null) || ! is_int($owner['businessVersion'] ?? null)) {
            return ['status' => 'inaccessible'];
        }
        $historySource = null;
        foreach ($this->drawings->negativeReviewHistoryForContract($contract->id, $contract->businessVersion, $contract->awardedCompanyId) as $candidate) {
            if ((string) $candidate->file_version_id === $fileVersionId && (string) $candidate->series_id === (string) $source->series_id
                && (string) $candidate->drawing_id === $owner['recordId'] && (int) $candidate->drawing_business_version === $owner['businessVersion']) {
                try {
                    $candidateRef = is_string($candidate->evidence_ref) ? json_decode($candidate->evidence_ref, true, 512, JSON_THROW_ON_ERROR) : $candidate->evidence_ref;
                    if (is_array($candidateRef) && hash_equals($this->canonicalJson($requestedRef), $this->canonicalJson($candidateRef))) {
                        $historySource = $candidate;
                        break;
                    }
                } catch (\JsonException) {
                    return ['status' => 'inaccessible'];
                }
            }
        }
        if ($historySource === null || ! $this->versions->findOriginalVersionForExactOwnerScope(
            $fileVersionId,
            $contract->projectId,
            $contract->awardedCompanyId,
            $contract->id,
            'shop-drawing',
            $owner['recordId'],
            $owner['businessVersion'],
        )) {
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
        $this->audit($context, $disputeId, $fileVersionId, $disputeItem['reviewRef']['recordId'], $deliveryId, 'site.drawing.dispute-evidence.preview.started');

        return ['status' => 'ready', 'delivery' => new SiteContractorDrawingDisputeEvidenceDelivery(
            $deliveryId,
            $disputeId,
            $disputeItem['reviewRef']['recordId'],
            $fileVersionId,
            $metadata['filename'],
            $stream,
            $context,
        )];
    }

    public function recordCompleted(SiteContractorDrawingDisputeEvidenceDelivery $delivery, mixed $bytesSent): void
    {
        if (is_int($bytesSent) && $bytesSent >= 0) {
            $this->audit($delivery->auditContext, $delivery->disputeId, $delivery->fileVersionId, $delivery->reviewId, $delivery->deliveryId, 'site.drawing.dispute-evidence.preview.completed', $bytesSent);
        }
    }

    /** @param array<string,mixed> $context */
    private function audit(array $context, string $disputeId, string $fileVersionId, string $reviewId, string $deliveryId, string $action, ?int $bytesSent = null): void
    {
        DB::table('site_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => $action,
            'actor_customer_account_id' => $context['actorId'],
            'company_id' => $context['companyId'],
            'project_id' => $context['projectId'],
            'record_id' => $disputeId,
            'metadata' => json_encode(['fileVersionId' => $fileVersionId, 'reviewId' => $reviewId, 'deliveryId' => $deliveryId, 'contractId' => $context['contractId'], 'userId' => $context['userId'], 'bytesSent' => $bytesSent], JSON_THROW_ON_ERROR),
            'occurred_at' => now(),
            'created_at' => now(),
        ]);
    }

    /** @param array<string,mixed> $value */
    private function canonicalJson(array $value): string
    {
        $normalize = function (array $item) use (&$normalize): array {
            foreach ($item as &$child) {
                if (is_array($child)) {
                    $child = $normalize($child);
                }
            }
            unset($child);
            if (! array_is_list($item)) {
                ksort($item);
            }

            return $item;
        };

        return json_encode($normalize($value), JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES);
    }
}
