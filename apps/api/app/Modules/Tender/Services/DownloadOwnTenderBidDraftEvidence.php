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

/** Streams only the current Contractor's exact technical draft or staged CV evidence. */
final readonly class DownloadOwnTenderBidDraftEvidence
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private FileVersionRepository $versions,
        private PrivateEvidenceDeliveryRepository $files,
        private PrivateEvidenceObjectStore $objects,
        private ReadIssuedTenderDocuments $issuedDocuments,
    ) {}

    /** @return array<string,mixed> */
    public function execute(User $user, string $tenderId, string $fileVersionId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $package = DB::table('tender_packages')->where('id', $tenderId)->where('state', 'published')->first();
        if ($actor === null || $package === null || ! in_array('Contractor', $actor->company->company_types, true)
            || $package->owner_company_id === $actor->company_id) {
            return ['status' => 'inaccessible'];
        }

        $authorizedRoles = $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $actor->id,
            'tender.bid.submit',
            ScopedGrantScope::tender($package->project_id, $tenderId),
            AppointmentRequirement::None,
            now(),
            ['contractor-estimator'],
            phase: 'Tender',
            recordState: 'published',
        ));
        if ($authorizedRoles === [] || $this->issuedDocuments->execute($user, $tenderId)['status'] !== 'ready') {
            return ['status' => 'inaccessible'];
        }

        $draft = DB::table('tender_bid_drafts')->where('tender_package_id', $tenderId)
            ->where('company_id', $actor->company_id)->where('package_business_version', $package->business_version)
            ->whereIn('status', ['open', 'submitted'])->first();
        if ($draft === null) {
            return ['status' => 'inaccessible'];
        }

        $isExactTechnical = false;
        $bid = null;
        if ($draft->status === 'open') {
            $technical = DB::table('tender_bid_draft_evidence')->where('draft_id', $draft->id)
                ->where('envelope', 'technical')->value('file_version_id');
            $isExactTechnical = $technical === $fileVersionId
                && $this->versions->findOriginalVersionForExactTenderOwner(
                    $fileVersionId,
                    $package->project_id,
                    $actor->company_id,
                    $tenderId,
                    'tender.bid',
                    $draft->id,
                    1,
                    'sealed-bid-technical',
                ) !== null;
        } else {
            $bid = DB::table('tender_sealed_bids as bid')
                ->leftJoin('tender_bid_revision_heads as head', 'head.base_bid_id', '=', 'bid.id')
                ->leftJoin('tender_bid_revisions as revision', 'revision.id', '=', 'head.current_revision_id')
                ->where('bid.id', $draft->id)->where('bid.tender_package_id', $tenderId)
                ->where('bid.company_id', $actor->company_id)->where('bid.package_business_version', $package->business_version)
                ->first(['bid.id', 'bid.business_version', 'revision.technical_file_version_id as revision_file_id', 'head.current_revision_id', 'head.current_business_version']);
            if ($bid === null) {
                return ['status' => 'inaccessible'];
            }
            $currentTechnical = $bid->revision_file_id;
            if ($bid->current_revision_id !== null) {
                $isExactTechnical = is_string($currentTechnical) && $currentTechnical === $fileVersionId
                    && is_numeric($bid->current_business_version) && (int) $bid->current_business_version > 1
                    && $this->versions->findOriginalVersionForExactTenderOwner(
                        $fileVersionId,
                        $package->project_id,
                        $actor->company_id,
                        $tenderId,
                        'tender.bid',
                        $draft->id,
                        (int) $bid->current_business_version,
                        'sealed-bid-revision-technical',
                    ) !== null;
            } else {
                $currentTechnical = DB::table('tender_bid_draft_evidence')->where('draft_id', $draft->id)
                    ->where('envelope', 'technical')->value('file_version_id');
                $isExactTechnical = $currentTechnical === $fileVersionId
                    && $this->versions->findOriginalVersionForExactTenderOwner(
                        $fileVersionId,
                        $package->project_id,
                        $actor->company_id,
                        $tenderId,
                        'tender.bid',
                        $draft->id,
                        1,
                        'sealed-bid-technical',
                    ) !== null;
            }
        }

        $teamMember = DB::table('tender_bid_draft_team_members')->where('draft_id', $draft->id)
            ->where('cv_file_version_id', $fileVersionId)->first(['id']);
        $isExactCv = $teamMember !== null
            && ($draft->status !== 'submitted' || DB::table('tender_bid_team_members')
                ->where('sealed_bid_id', $draft->id)->where('id', $teamMember->id)
                ->where('cv_file_version_id', $fileVersionId)->exists())
            && $this->versions->findOriginalVersionForExactTenderOwner(
                $fileVersionId,
                $package->project_id,
                $actor->company_id,
                $tenderId,
                'tender.bid-draft',
                $draft->id,
                1,
                'tender-bid-team-cv',
            ) !== null;

        if (! $isExactTechnical && ! $isExactCv) {
            return ['status' => 'inaccessible'];
        }
        $metadata = $this->files->findOriginal($fileVersionId, $package->project_id);
        $stream = $metadata === null ? false : $this->objects->open($metadata['object_version_id'], $metadata['checksum_sha256']);
        $expectedBytes = PrivateEvidenceStreamCompletion::expectedBytes($stream);
        if (! is_resource($stream) || $expectedBytes === null) {
            if (is_resource($stream)) {
                fclose($stream);
            }

            return ['status' => 'unavailable'];
        }
        $context = [
            'actor' => $actor->id,
            'company' => $actor->company_id,
            'project' => $package->project_id,
            'draft' => $draft->id,
            'file' => $fileVersionId,
            'delivery' => (string) Str::uuid(),
            'user' => $user->id,
            'tender' => $tenderId,
        ];
        $this->audit($context, 'tender.own-bid-evidence.download.started');

        return ['status' => 'ready', 'delivery' => ['file_version_id' => $fileVersionId, 'filename' => $metadata['filename'], 'stream' => $stream, 'context' => $context]];
    }

    /** @param array{context:array<string,mixed>} $delivery */
    public function completed(array $delivery, int $bytes): void
    {
        $this->audit($delivery['context'], 'tender.own-bid-evidence.download.completed', $bytes);
    }

    /** @param array<string,mixed> $context */
    private function audit(array $context, string $action, ?int $bytes = null): void
    {
        DB::table('tender_package_audits')->insert([
            'id' => (string) Str::uuid(), 'action' => $action, 'actor_customer_account_id' => $context['actor'],
            'company_id' => $context['company'], 'project_id' => $context['project'], 'tender_package_id' => $context['tender'],
            'metadata' => json_encode(['draftId' => $context['draft'], 'fileVersionId' => $context['file'], 'deliveryId' => $context['delivery'], 'userId' => $context['user'], 'bytesSent' => $bytes], JSON_THROW_ON_ERROR),
            'occurred_at' => now(), 'created_at' => now(),
        ]);
    }
}
