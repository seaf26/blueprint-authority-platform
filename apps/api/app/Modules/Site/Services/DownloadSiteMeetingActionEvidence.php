<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Repositories\Contracts\PrivateEvidenceDeliveryRepository;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceStreamCompletion;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteMeetingMinutesRepository;
use Illuminate\Support\Str;

/** Delivers one exact completed-action FileVersion after the current scoped meeting read succeeds. */
final readonly class DownloadSiteMeetingActionEvidence
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ReadScopedSiteMeetingMinutes $read,
        private SiteContractSourceReader $contracts,
        private SiteMeetingMinutesRepository $minutes,
        private FileVersionRepository $versions,
        private PrivateEvidenceDeliveryRepository $privateFiles,
        private PrivateEvidenceObjectStore $objects,
    ) {}

    /** @return array{status:string,delivery?:SiteMeetingActionEvidenceDelivery} */
    public function execute(User $user, string $contractId, string $minutesId, string $actionId, string $fileVersionId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $read = $this->read->read($user, $minutesId);
        $currentAccount = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $currentAccount === null || $currentAccount->id !== $account->id
            || $currentAccount->company_id !== $account->company_id
            || $read['status'] !== 'ready' || ! $this->available($contract)
            || ($read['data']['contractId'] ?? null) !== $contractId
            || $this->contracts->completedCurrentHandoverForSite($contractId, $contract->businessVersion) === null) {
            return ['status' => 'inaccessible'];
        }

        $action = null;
        foreach ($this->minutes->actionsForMinutes($minutesId) as $candidate) {
            if ($candidate->id === $actionId) {
                $action = $candidate;
                break;
            }
        }
        if ($action === null || $action->meeting_minutes_id !== $minutesId || $action->state !== 'completed'
            || ! in_array($fileVersionId, $action->completion_evidence_file_version_ids, true)
            || $this->versions->findOriginalVersionForExactOwnerScope(
                $fileVersionId,
                $contract->projectId,
                $action->owner_company_id,
                $contract->id,
                'site-meeting-action',
                $action->id,
                (int) $action->business_version,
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
            'meetingMinutesId' => $minutesId,
            'projectId' => $contract->projectId,
            'contractId' => $contract->id,
            'ownerRecordId' => $action->id,
            'businessVersion' => (int) $action->business_version,
            'actorId' => $account->id,
            'companyId' => $account->company_id,
            'userId' => $user->id,
        ];
        $this->audit($context, $fileVersionId, $deliveryId, 'site.meeting.action.evidence.download.started');

        return ['status' => 'ready', 'delivery' => new SiteMeetingActionEvidenceDelivery($deliveryId, $fileVersionId, $metadata['filename'], $stream, $context)];
    }

    public function recordCompleted(SiteMeetingActionEvidenceDelivery $delivery, mixed $bytesSent): void
    {
        if (is_int($bytesSent) && $bytesSent >= 0) {
            $this->audit($delivery->auditContext, $delivery->fileVersionId, $delivery->deliveryId, 'site.meeting.action.evidence.download.completed', $bytesSent);
        }
    }

    private function available(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available';
    }

    /** @param array{meetingMinutesId:string,projectId:string,contractId:string,ownerRecordId:string,businessVersion:int,actorId:string,companyId:string,userId:int} $context */
    private function audit(array $context, string $fileVersionId, string $deliveryId, string $action, ?int $bytesSent = null): void
    {
        $this->minutes->appendAudit([
            'id' => (string) Str::uuid(),
            'action' => $action,
            'actor_customer_account_id' => $context['actorId'],
            'company_id' => $context['companyId'],
            'project_id' => $context['projectId'],
            'record_id' => $context['ownerRecordId'],
            'metadata' => json_encode([
                'fileVersionId' => $fileVersionId,
                'deliveryId' => $deliveryId,
                'meetingMinutesId' => $context['meetingMinutesId'],
                'ownerRecordType' => 'site-meeting-action',
                'ownerRecordId' => $context['ownerRecordId'],
                'businessVersion' => $context['businessVersion'],
                'userId' => $context['userId'],
                'bytesSent' => $bytesSent,
            ], JSON_THROW_ON_ERROR),
            'occurred_at' => now(),
            'created_at' => now(),
        ]);
    }
}
