<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Repositories\Contracts\PrivateEvidenceDeliveryRepository;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceStreamCompletion;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class DownloadTenderTechnicalBidDocument
{
    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access, private FileVersionRepository $versions, private PrivateEvidenceDeliveryRepository $files, private PrivateEvidenceObjectStore $objects, private ReadIssuedTenderDocuments $issuedDocuments) {}

    /** @return array<string,mixed> */
    public function execute(User $user, string $tenderId, string $bidId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $package = DB::table('tender_packages')->where('id', $tenderId)->where('state', 'published')->first();
        if ($actor === null || $package === null) {
            return ['status' => 'inaccessible'];
        }
        $bid = DB::table('tender_sealed_bids as bid')->join('tender_registrations as registration', 'registration.id', '=', 'bid.registration_id')->leftJoin('tender_bid_revision_heads as head', 'head.base_bid_id', '=', 'bid.id')->leftJoin('tender_bid_revisions as revision', 'revision.id', '=', 'head.current_revision_id')->join('tender_sealed_bid_evidence as evidence', function ($join): void {
            $join->on('evidence.sealed_bid_id', '=', 'bid.id')->where('evidence.envelope', '=', 'technical');
        })->where('bid.id', $bidId)->where('bid.tender_package_id', $tenderId)->where('bid.package_business_version', $package->business_version)->where('registration.state', 'registered')->whereExists(static fn ($q) => $q->selectRaw('1')->from('tender_prequalification_attempts as attempt')->join('tender_prequalification_decisions as decision', 'decision.attempt_id', '=', 'attempt.id')->whereColumn('attempt.registration_id', 'registration.id')->where('attempt.status', 'submitted')->where('decision.decision', 'Pass')->whereNotExists(static fn ($newer) => $newer->selectRaw('1')->from('tender_prequalification_attempts as later')->whereColumn('later.registration_id', 'attempt.registration_id')->whereColumn('later.attempt_number', '>', 'attempt.attempt_number')))->first(['bid.project_id', 'bid.company_id', 'registration.company_id as registration_company_id', 'bid.business_version', 'evidence.file_version_id as original_file_id', 'head.current_revision_id', 'head.current_business_version', 'revision.technical_file_version_id as revision_file_id']);
        if ($bid === null) {
            return ['status' => 'inaccessible'];
        }
        $configuration = DB::table('tender_evaluation_configurations')->where('tender_package_id', $tenderId)->where('package_business_version', $package->business_version)->orderByDesc('business_version')->first();
        $committeeAuthorized = $configuration !== null
            && DB::table('tender_evaluation_committee_members')->where('configuration_id', $configuration->id)->where('customer_account_id', $actor->id)->exists()
            && $this->access->allows(new ScopedAccessRequest($actor->id, 'tender.evaluation.score', ScopedGrantScope::tender($package->project_id, $tenderId), AppointmentRequirement::None, now(), ['owner-technical-evaluator', 'owner-tender-committee-chair', 'owner-tender-committee-member', 'design-project-director'], phase: 'Tender', recordState: 'published'));
        $bidderAuthorized = $bid->company_id === $actor->company_id
            && $bid->registration_company_id === $bid->company_id
            && $package->owner_company_id !== $actor->company_id
            && in_array('Contractor', $actor->company->company_types, true)
            && $this->access->authorizedRoleIds(new ScopedAccessRequest(
                $actor->id,
                'tender.bid.submit',
                ScopedGrantScope::tender($package->project_id, $tenderId),
                AppointmentRequirement::None,
                now(),
                ['contractor-estimator'],
                phase: 'Tender',
                recordState: 'published',
            )) !== []
            && $this->issuedDocuments->execute($user, $tenderId)['status'] === 'ready';
        if (! $committeeAuthorized && ! $bidderAuthorized) {
            return ['status' => 'inaccessible'];
        }
        $fileId = $bid->revision_file_id ?? $bid->original_file_id;
        $isCurrentEvidence = false;
        if ($bid->current_revision_id !== null) {
            $isCurrentEvidence = is_string($bid->revision_file_id)
                && is_numeric($bid->current_business_version)
                && (int) $bid->current_business_version > 1
                && $this->versions->findOriginalVersionForExactTenderOwner(
                    $fileId,
                    $bid->project_id,
                    $bid->company_id,
                    $tenderId,
                    'tender.bid',
                    $bidId,
                    (int) $bid->current_business_version,
                    'sealed-bid-revision-technical',
                ) !== null;
        } else {
            $isCurrentEvidence = ($bid->current_business_version === null || (int) $bid->current_business_version === 1)
                && $this->versions->findOriginalVersionForExactTenderOwner(
                    $fileId,
                    $bid->project_id,
                    $bid->company_id,
                    $tenderId,
                    'tender.bid',
                    $bidId,
                    1,
                    'sealed-bid-technical',
                ) !== null;
        }
        if (! $isCurrentEvidence) {
            return ['status' => 'inaccessible'];
        }
        $metadata = $this->files->findOriginal($fileId, $bid->project_id);
        $stream = $metadata === null ? false : $this->objects->open($metadata['object_version_id'], $metadata['checksum_sha256']);
        $expectedBytes = PrivateEvidenceStreamCompletion::expectedBytes($stream);
        if (! is_resource($stream) || $expectedBytes === null) {
            if (is_resource($stream)) {
                fclose($stream);
            }

            return ['status' => 'unavailable'];
        }
        $context = ['actor' => $actor->id, 'company' => $actor->company_id, 'project' => $bid->project_id, 'bid' => $bidId, 'file' => $fileId, 'delivery' => (string) Str::uuid(), 'user' => $user->id, 'tender' => $tenderId];
        $this->audit($context, 'tender.technical-bid.download.started');

        return ['status' => 'ready', 'delivery' => ['file_version_id' => $fileId, 'filename' => $metadata['filename'], 'stream' => $stream, 'context' => $context]];
    }

    /** @param array{context:array<string, mixed>} $delivery */
    public function completed(array $delivery, int $bytes): void
    {
        $this->audit($delivery['context'], 'tender.technical-bid.download.completed', $bytes);
    }

    /** @param array<string, mixed> $context */
    private function audit(array $context, string $action, ?int $bytes = null): void
    {
        DB::table('tender_package_audits')->insert(['id' => (string) Str::uuid(), 'action' => $action, 'actor_customer_account_id' => $context['actor'], 'company_id' => $context['company'], 'project_id' => $context['project'], 'tender_package_id' => $context['tender'], 'metadata' => json_encode(['bidId' => $context['bid'], 'fileVersionId' => $context['file'], 'deliveryId' => $context['delivery'], 'userId' => $context['user'], 'bytesSent' => $bytes], JSON_THROW_ON_ERROR), 'occurred_at' => now(), 'created_at' => now()]);
    }
}
