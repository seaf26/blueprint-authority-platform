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
use App\Modules\Site\Repositories\Contracts\SiteTeamApprovalRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class DownloadSiteTeamMemberCv
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteTeamApprovalRepository $teams,
        private FileVersionRepository $versions,
        private PrivateEvidenceDeliveryRepository $privateFiles,
        private PrivateEvidenceObjectStore $objects,
    ) {}

    /** @return array{status:string,delivery?:SiteTeamCvDelivery} */
    public function execute(User $user, string $contractId, string $changeId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $change = $this->teams->teamChange($changeId);
        $contract = $change === null || $change->contract_id !== $contractId ? null : $this->contracts->contractForSite($contractId);
        $companyTypes = $actor?->company?->company_types;
        if ($actor === null || $contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || ! is_array($companyTypes) || ! in_array('Consultant', $companyTypes, true) || $change->project_id !== $contract->projectId
            || $change->company_id !== $contract->awardedCompanyId || ! $this->access->allows(new ScopedAccessRequest(
                $actor->id, 'site.team.change.review', ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::Execution, now(), ['execution-site-engineer'], phase: 'Execution', recordState: 'Active',
            ))) {
            return ['status' => 'inaccessible'];
        }
        if ($this->teams->siteTeamCvEvidenceRef($change->cv_file_version_id, $contract->projectId, $contract->id, $change->company_id, $change->member_id, (int) $change->team_version, (int) $change->cv_version) === null
            || $this->versions->findOriginalVersionForExactOwnerScope($change->cv_file_version_id, $contract->projectId, $change->company_id, $contract->id, 'site.team-change', $change->member_id, (int) $change->team_version) === null) {
            return ['status' => 'inaccessible'];
        }
        $metadata = $this->privateFiles->findOriginal($change->cv_file_version_id, $contract->projectId);
        $stream = $metadata === null ? false : $this->objects->open($metadata['object_version_id'], $metadata['checksum_sha256']);
        if (! is_resource($stream)) {
            return ['status' => 'unavailable'];
        }
        if (PrivateEvidenceStreamCompletion::expectedBytes($stream) === null) {
            fclose($stream);

            return ['status' => 'unavailable'];
        }
        $deliveryId = (string) Str::uuid();
        $context = ['projectId' => $contract->projectId, 'contractId' => $contract->id, 'actorId' => $actor->id, 'companyId' => $actor->company_id, 'userId' => $user->id];
        $this->audit($context, $changeId, $change->cv_file_version_id, $deliveryId, 'site.team.cv.download.started');

        return ['status' => 'ready', 'delivery' => new SiteTeamCvDelivery($deliveryId, $changeId, $change->cv_file_version_id, $metadata['filename'], $stream, $context)];
    }

    public function recordCompleted(SiteTeamCvDelivery $delivery, mixed $bytesSent): void
    {
        if (is_int($bytesSent) && $bytesSent >= 0) {
            $this->audit($delivery->auditContext, $delivery->changeId, $delivery->fileVersionId, $delivery->deliveryId, 'site.team.cv.download.completed', $bytesSent);
        }
    }

    /** @param array<string,mixed> $context */
    private function audit(array $context, string $changeId, string $fileVersionId, string $deliveryId, string $action, ?int $bytesSent = null): void
    {
        DB::table('site_audits')->insert([
            'id' => (string) Str::uuid(), 'action' => $action, 'actor_customer_account_id' => $context['actorId'],
            'company_id' => $context['companyId'], 'project_id' => $context['projectId'], 'record_id' => $changeId,
            'metadata' => json_encode(['fileVersionId' => $fileVersionId, 'deliveryId' => $deliveryId, 'contractId' => $context['contractId'], 'userId' => $context['userId'], 'bytesSent' => $bytesSent], JSON_THROW_ON_ERROR),
            'occurred_at' => now(), 'created_at' => now(),
        ]);
    }
}
